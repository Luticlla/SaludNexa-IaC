import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import { log } from "./registro.js";

const DIR_ACTUAL = path.dirname(fileURLToPath(import.meta.url));
export const DIR_MIGRACIONES_DEFECTO = path.resolve(DIR_ACTUAL, "..", "bd", "migraciones");
export const RUTA_SEMILLA_DEFECTO = path.resolve(DIR_ACTUAL, "..", "bd", "semillas", "datos_demo.sql");

const PATRON_MIGRACION = /^\d+_.+\.sql$/;
const ID_BLOQUEO_MIGRACIONES = 72839104;

export function parsearArgumentos(argv) {
  const args = new Set(argv);
  const permitidos = new Set(["--semillas", "--subs"]);
  for (const arg of args) {
    if (!permitidos.has(arg)) {
      throw new Error(`Opción no reconocida: ${arg}`);
    }
  }
  return {
    conSemillas: args.has("--semillas"),
    conSubs: args.has("--subs"),
  };
}

export function ordenarMigraciones(archivos) {
  return archivos
    .filter((nombre) => PATRON_MIGRACION.test(nombre))
    .sort((a, b) => {
      const numA = Number(a.split("_", 1)[0]);
      const numB = Number(b.split("_", 1)[0]);
      return numA - numB || a.localeCompare(b);
    });
}

// Los .sql del repo ya incluyen BEGIN;/COMMIT;. Se limpian para que la migración
// y su registro en migraciones_aplicadas compartan la misma transacción.
export function quitarTransaccionExterna(sql) {
  return sql.replace(/^[ \t]*(?:BEGIN|COMMIT)[ \t]*;[ \t]*(?:\r?\n|$)/gim, "").trim();
}

export async function ejecutarEnTransaccion(cliente, trabajo) {
  await cliente.query("BEGIN");
  try {
    const resultado = await trabajo();
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    await cliente.query("ROLLBACK");
    throw error;
  }
}

export async function asegurarTablaMigraciones(cliente) {
  await cliente.query(`
    CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
      nombre      VARCHAR(255) PRIMARY KEY,
      aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

export async function aplicarMigraciones(cliente, dirMigraciones = DIR_MIGRACIONES_DEFECTO) {
  await asegurarTablaMigraciones(cliente);
  const entradas = await readdir(dirMigraciones);
  const archivos = ordenarMigraciones(entradas);

  const { rows } = await cliente.query("SELECT nombre FROM migraciones_aplicadas");
  const aplicadas = new Set(rows.map((r) => r.nombre));

  let ejecutadas = 0;
  for (const archivo of archivos) {
    if (aplicadas.has(archivo)) {
      log("info", "Migración omitida (ya aplicada)", { archivo });
      continue;
    }

    const contenido = await readFile(path.join(dirMigraciones, archivo), "utf8");
    const sql = quitarTransaccionExterna(contenido);
    log("info", "Aplicando migración", { archivo });

    await ejecutarEnTransaccion(cliente, async () => {
      if (sql) await cliente.query(sql);
      await cliente.query(
        "INSERT INTO migraciones_aplicadas (nombre, aplicada_en) VALUES ($1, now())",
        [archivo],
      );
    });

    log("info", "Migración aplicada", { archivo });
    ejecutadas += 1;
  }

  return { total: archivos.length, ejecutadas };
}

export async function aplicarSemillas(cliente, rutaSemilla = RUTA_SEMILLA_DEFECTO) {
  const nombre = `semilla:${path.basename(rutaSemilla)}`;
  const previa = await cliente.query(
    "SELECT 1 FROM migraciones_aplicadas WHERE nombre = $1",
    [nombre],
  );
  if (previa.rowCount > 0) {
    log("info", "Semillas omitidas (ya aplicadas)", { archivo: nombre });
    return false;
  }

  const contenido = await readFile(rutaSemilla, "utf8");
  const sql = quitarTransaccionExterna(contenido);
  log("info", "Aplicando semillas", { archivo: nombre });

  await ejecutarEnTransaccion(cliente, async () => {
    if (sql) await cliente.query(sql);
    await cliente.query(
      "INSERT INTO migraciones_aplicadas (nombre, aplicada_en) VALUES ($1, now())",
      [nombre],
    );
  });

  log("info", "Semillas aplicadas", { archivo: nombre });
  return true;
}

export function parsearMapaSubs(valorJson) {
  if (!valorJson || !valorJson.trim()) {
    throw new Error("Falta la variable USUARIOS_SUBS para --subs");
  }
  const mapa = JSON.parse(valorJson);
  if (!mapa || typeof mapa !== "object" || Array.isArray(mapa)) {
    throw new Error("USUARIOS_SUBS debe ser un objeto JSON { correo: sub }");
  }
  const entradas = Object.entries(mapa);
  if (entradas.length === 0) {
    throw new Error("USUARIOS_SUBS no contiene usuarios");
  }
  for (const [correo, sub] of entradas) {
    if (!correo || typeof sub !== "string" || sub.length === 0 || sub.length > 64) {
      throw new Error(`Entrada inválida en USUARIOS_SUBS para ${correo}`);
    }
  }
  return mapa;
}

export async function actualizarSubs(cliente, mapaSubs) {
  let actualizados = 0;
  await ejecutarEnTransaccion(cliente, async () => {
    for (const [correo, sub] of Object.entries(mapaSubs)) {
      const res = await cliente.query(
        `UPDATE usuarios
            SET cognito_sub = $1
          WHERE lower(correo) = lower($2)
            AND cognito_sub IS DISTINCT FROM $1`,
        [sub, correo],
      );
      if (res.rowCount > 0) {
        log("info", "cognito_sub actualizado", { correo });
        actualizados += 1;
        continue;
      }
      const existe = await cliente.query(
        "SELECT 1 FROM usuarios WHERE lower(correo) = lower($1)",
        [correo],
      );
      if (existe.rowCount === 0) {
        throw new Error(`No existe usuario en BD para el correo ${correo}`);
      }
      log("info", "cognito_sub ya estaba actualizado", { correo });
    }
  });
  return { total: Object.keys(mapaSubs).length, actualizados };
}

export async function main(argv = process.argv.slice(2)) {
  const { conSemillas, conSubs } = parsearArgumentos(argv);
  const mapaSubs = conSubs ? parsearMapaSubs(process.env.USUARIOS_SUBS) : null;
  const { BD, BD_SSL } = await import("./configuracion.js");
  const cliente = new pg.Client({
    ...BD,
    ssl: BD_SSL,
    connectionTimeoutMillis: 10000,
    application_name: "saludnexa-migrar",
  });

  await cliente.connect();
  try {
    await cliente.query("SELECT pg_advisory_lock($1)", [ID_BLOQUEO_MIGRACIONES]);
    try {
      const resumen = await aplicarMigraciones(cliente);
      log("info", "Resumen de migraciones", resumen);
      if (conSemillas) {
        await aplicarSemillas(cliente);
      }
      if (mapaSubs) {
        const resumenSubs = await actualizarSubs(cliente, mapaSubs);
        log("info", "Resumen de subs actualizados", resumenSubs);
      }
    } finally {
      await cliente.query("SELECT pg_advisory_unlock($1)", [ID_BLOQUEO_MIGRACIONES]);
    }
  } finally {
    await cliente.end();
  }
}

const esEjecucionDirecta =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (esEjecucionDirecta) {
  main().catch((error) => {
    log("error", "Error ejecutando migraciones", { detalle: error.message });
    process.exit(1);
  });
}

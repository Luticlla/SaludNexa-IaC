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

export async function main(argv = process.argv.slice(2)) {
  const { conSemillas } = parsearArgumentos(argv);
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
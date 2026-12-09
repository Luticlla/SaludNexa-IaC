import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  actualizarSubs,
  aplicarMigraciones,
  aplicarSemillas,
  ordenarMigraciones,
  parsearArgumentos,
  parsearMapaSubs,
  quitarTransaccionExterna,
} from "../src/migrar.js";

function crearClienteSimulado({ aplicadasIniciales = [], fallarEnSql } = {}) {
  const consultas = [];
  const aplicadas = new Set(aplicadasIniciales);

  return {
    consultas,
    async query(sql, params = []) {
      const limpia = sql.trim();
      consultas.push({ sql: limpia, params });

      if (fallarEnSql && limpia.includes(fallarEnSql)) {
        throw new Error("fallo simulado");
      }
      if (limpia.startsWith("SELECT nombre FROM migraciones_aplicadas")) {
        return { rows: [...aplicadas].map((nombre) => ({ nombre })) };
      }
      if (limpia.startsWith("SELECT 1 FROM migraciones_aplicadas")) {
        return { rows: [], rowCount: aplicadas.has(params[0]) ? 1 : 0 };
      }
      if (limpia.startsWith("INSERT INTO migraciones_aplicadas")) {
        aplicadas.add(params[0]);
      }
      return { rows: [], rowCount: 0 };
    },
  };
}

test("ordenarMigraciones ordena numéricamente NNN_*.sql e ignora otros archivos", () => {
  const resultado = ordenarMigraciones([
    "010_diez.sql",
    "README.md",
    "002_segunda.sql",
    "001_primera.sql",
    "sin_numero.sql",
  ]);
  assert.deepEqual(resultado, ["001_primera.sql", "002_segunda.sql", "010_diez.sql"]);
});

test("quitarTransaccionExterna elimina BEGIN; y COMMIT; de nivel raíz", () => {
  const entrada = "-- comentario\nBEGIN;\nCREATE TABLE t (id INT);\nCOMMIT;\n";
  assert.equal(quitarTransaccionExterna(entrada), "-- comentario\nCREATE TABLE t (id INT);");
});

test("aplicarMigraciones es idempotente y ejecuta cada pendiente en su transacción", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "saludnexa-mig-"));
  t.after(() => rm(dir, { recursive: true, force: true }));

  await writeFile(path.join(dir, "001_init.sql"), "BEGIN;\nCREATE TABLE a (id INT);\nCOMMIT;");
  await writeFile(path.join(dir, "002_extra.sql"), "CREATE TABLE b (id INT);");

  const cliente = crearClienteSimulado({ aplicadasIniciales: ["001_init.sql"] });
  const primero = await aplicarMigraciones(cliente, dir);
  assert.deepEqual(primero, { total: 2, ejecutadas: 1 });

  const sqls = cliente.consultas.map((c) => c.sql);
  assert.ok(sqls.some((s) => s.includes("CREATE TABLE IF NOT EXISTS migraciones_aplicadas")));
  assert.ok(sqls.includes("BEGIN"));
  assert.ok(sqls.includes("CREATE TABLE b (id INT);"));
  assert.ok(sqls.includes("COMMIT"));
  assert.equal(sqls.some((s) => s.includes("CREATE TABLE a")), false);

  const segundo = await aplicarMigraciones(cliente, dir);
  assert.deepEqual(segundo, { total: 2, ejecutadas: 0 });
});

test("aplicarMigraciones hace ROLLBACK si falla una migración", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "saludnexa-mig-err-"));
  t.after(() => rm(dir, { recursive: true, force: true }));

  await writeFile(path.join(dir, "001_falla.sql"), "CREATE TABLE rota ();");
  const cliente = crearClienteSimulado({ fallarEnSql: "CREATE TABLE rota" });

  await assert.rejects(() => aplicarMigraciones(cliente, dir), /fallo simulado/);
  assert.ok(cliente.consultas.some((c) => c.sql === "ROLLBACK"));
});

test("aplicarSemillas registra la semilla en migraciones_aplicadas y es idempotente", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "saludnexa-sem-"));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const semilla = path.join(dir, "datos_demo.sql");
  await writeFile(semilla, "BEGIN;\nINSERT INTO regiones (nombre) VALUES ('Lima');\nCOMMIT;");
  const cliente = crearClienteSimulado();

  const primera = await aplicarSemillas(cliente, semilla);
  assert.equal(primera, true);
  assert.deepEqual(
    cliente.consultas.map((c) => c.sql),
    [
      "SELECT 1 FROM migraciones_aplicadas WHERE nombre = $1",
      "BEGIN",
      "INSERT INTO regiones (nombre) VALUES ('Lima');",
      "INSERT INTO migraciones_aplicadas (nombre, aplicada_en) VALUES ($1, now())",
      "COMMIT",
    ],
  );

  const segunda = await aplicarSemillas(cliente, semilla);
  assert.equal(segunda, false);
});

test("parsearArgumentos valida flags permitidos", () => {
  assert.deepEqual(parsearArgumentos([]), { conSemillas: false, conSubs: false });
  assert.deepEqual(parsearArgumentos(["--semillas", "--subs"]), { conSemillas: true, conSubs: true });
  assert.throws(() => parsearArgumentos(["--desconocido"]), /Opción no reconocida/);
});

test("parsearMapaSubs valida estructura JSON y longitud de sub", () => {
  assert.throws(() => parsearMapaSubs(""), /Falta la variable USUARIOS_SUBS/);
  assert.throws(() => parsearMapaSubs("[]"), /objeto JSON/);
  assert.throws(() => parsearMapaSubs("{}"), /no contiene usuarios/);
  assert.deepEqual(parsearMapaSubs('{"ana@correo.test":"sub-1"}'), { "ana@correo.test": "sub-1" });
});

test("actualizarSubs actualiza por correo y es idempotente", async () => {
  const consultas = [];
  let subActual = "local-paciente-1";
  const cliente = {
    async query(sql, params = []) {
      const limpia = sql.trim();
      consultas.push({ sql: limpia, params });
      if (limpia.startsWith("UPDATE usuarios")) {
        if (params[1] === "ana@correo.test" && subActual !== params[0]) {
          subActual = params[0];
          return { rowCount: 1 };
        }
        return { rowCount: 0 };
      }
      if (limpia.startsWith("SELECT 1 FROM usuarios")) {
        return { rowCount: params[0] === "ana@correo.test" ? 1 : 0 };
      }
      return { rowCount: 0 };
    },
  };

  const primero = await actualizarSubs(cliente, { "ana@correo.test": "uuid-real-1" });
  assert.deepEqual(primero, { total: 1, actualizados: 1 });

  const segundo = await actualizarSubs(cliente, { "ana@correo.test": "uuid-real-1" });
  assert.deepEqual(segundo, { total: 1, actualizados: 0 });
  assert.ok(consultas.some((c) => c.sql === "COMMIT"));
});
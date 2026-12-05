import pg from "pg";
import { BD, BD_SSL } from "./configuracion.js";
import { log } from "./registro.js";

export const pool = new pg.Pool({
  ...BD,
  // Verifica el certificado de RDS con la CA que la imagen carga en NODE_EXTRA_CA_CERTS.
  ssl: BD_SSL,
  max: 10,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
  statement_timeout: 10000, // una consulta colgada no debe bloquear el pool
  application_name: "saludnexa-api",
});

// Sin este manejador, una conexión ociosa que se cae tumba todo el proceso.
pool.on("error", (err) => log("error", "Error en una conexión inactiva", { detalle: err.message }));

export async function consultar(sql, parametros = []) {
  const resultado = await pool.query(sql, parametros);
  return resultado.rows;
}

export async function consultarUna(sql, parametros = []) {
  const filas = await consultar(sql, parametros);
  return filas[0] ?? null;
}

export async function enTransaccion(trabajo) {
  const cliente = await pool.connect();
  let errorConexion;
  try {
    await cliente.query("BEGIN");
    const resultado = await trabajo(cliente);
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    try {
      await cliente.query("ROLLBACK");
    } catch (errorRollback) {
      errorConexion = errorRollback; // si falló el ROLLBACK, la conexión no se devuelve al pool
    }
    throw error;
  } finally {
    cliente.release(errorConexion);
  }
}

export async function verificarConexion() {
  await pool.query("SELECT 1");
}

export async function cerrarPool() {
  await pool.end();
}

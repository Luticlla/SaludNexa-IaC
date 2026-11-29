import { crearApp } from "./app.js";
import { ENTORNO, MODO_AUTENTICACION, PUERTO } from "./configuracion.js";
import { cerrarPool, verificarConexion } from "./bd.js";
import { log } from "./registro.js";

const ESPERA_MAXIMA_APAGADO_MS = 10000;

async function main() {
  log("info", "Arrancando", { entorno: ENTORNO, autenticacion: MODO_AUTENTICACION });
  await verificarConexion();

  const servidor = crearApp().listen(PUERTO, "0.0.0.0", () => {
    log("info", "Escuchando", { puerto: PUERTO });
  });

  // ECS y Docker envían SIGTERM antes de detener el contenedor: se terminan las peticiones en curso.
  const apagar = (senal) => {
    log("info", "Apagando", { senal });
    servidor.close(async () => {
      await cerrarPool();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), ESPERA_MAXIMA_APAGADO_MS).unref();
  };
  process.once("SIGTERM", apagar);
  process.once("SIGINT", apagar);
}

main().catch((error) => {
  log("error", "No se pudo arrancar", { detalle: error.message });
  process.exit(1);
});

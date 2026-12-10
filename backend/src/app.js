import express from "express";
import swaggerUi from "swagger-ui-express";
import { ENTORNO } from "./configuracion.js";
import { manejarErrores, rutaNoEncontrada } from "./errores.js";
import { openapi } from "./openapi.js";
import { registroDePeticiones } from "./registro.js";
import { rutasCitas } from "./rutas/citas.js";
import { rutasMedicos } from "./rutas/medicos.js";
import { rutasPagos } from "./rutas/pagos.js";
import { rutasSalud } from "./rutas/salud.js";
import { rutasTeleconsulta } from "./rutas/teleconsulta.js";
import { rutasUsuarios } from "./rutas/usuarios.js";
import { rutasWebhook } from "./rutas/webhook.js";

export function crearApp() {
  const app = express();
  app.disable("x-powered-by");

  app.use(registroDePeticiones);
  app.use(express.json({ limit: "10kb" }));

  if (ENTORNO !== "prod") {
    app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi, { swaggerOptions: { persistAuthorization: true } }));
    app.get("/openapi.json", (_req, res) => res.json(openapi));
  }

  app.use(rutasSalud);
  app.use(rutasWebhook);
  app.use(rutasUsuarios);
  app.use(rutasMedicos);
  app.use(rutasCitas);
  app.use(rutasPagos);
  app.use(rutasTeleconsulta);

  app.use(rutaNoEncontrada);
  app.use(manejarErrores);
  return app;
}

import { Router } from "express";
import { verificarConexion } from "../bd.js";
import { ErrorHttp } from "../errores.js";

export const rutasSalud = Router();

rutasSalud.get("/health", (_req, res) => {
  res.json({ estado: "ok" });
});

rutasSalud.get("/health/db", async (_req, res) => {
  try {
    await verificarConexion();
  } catch {
    throw new ErrorHttp(503, "La base de datos no responde");
  }
  res.json({ estado: "ok", base_de_datos: "ok" });
});

import { log } from "./registro.js";

export class ErrorHttp extends Error {
  constructor(estado, mensaje, detalles = undefined) {
    super(mensaje);
    this.estado = estado;
    this.detalles = detalles;
  }
}

export function rutaNoEncontrada(_req, res) {
  res.status(404).json({ error: "Ruta no encontrada" });
}

// Express lo reconoce como manejador de errores por recibir 4 parámetros: no quitar `next`.
export function manejarErrores(err, _req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof ErrorHttp) {
    if (err.estado === 401) res.set("WWW-Authenticate", "Bearer");
    return res.status(err.estado).json({ error: err.message, detalles: err.detalles });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "El cuerpo de la petición no es un JSON válido" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "El cuerpo de la petición es demasiado grande" });
  }
  log("error", "Error no controlado", { detalle: err.message, pila: err.stack });
  res.status(500).json({ error: "Error interno del servidor" });
}

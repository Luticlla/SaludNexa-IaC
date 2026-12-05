export function log(nivel, mensaje, extra = {}) {
  const linea = JSON.stringify({ hora: new Date().toISOString(), nivel, mensaje, ...extra });
  if (nivel === "error") console.error(linea);
  else console.log(linea);
}

export function registroDePeticiones(req, res, next) {
  const inicio = process.hrtime.bigint();
  res.on("finish", () => {
    log("info", "peticion", {
      metodo: req.method,
      ruta: req.originalUrl.split("?")[0],
      estado: res.statusCode,
      ms: Number((process.hrtime.bigint() - inicio) / 1_000_000n),
    });
  });
  next();
}

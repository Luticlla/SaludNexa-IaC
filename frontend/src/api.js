const BASE = "/api";

export class ErrorApi extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

export async function pedir(metodo, ruta, { token, cuerpo } = {}) {
  const respuesta = await fetch(BASE + ruta, {
    method: metodo,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(cuerpo && { "Content-Type": "application/json" }),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

  const datos = await respuesta.json().catch(() => null);

  if (!respuesta.ok) {
    const detalle = datos?.detalles?.map((d) => `${d.campo}: ${d.mensaje}`).join("; ");
    const mensaje = datos?.error ? (detalle ? `${datos.error} (${detalle})` : datos.error) : "Error inesperado";
    throw new ErrorApi(respuesta.status, mensaje);
  }
  return datos;
}

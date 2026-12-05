// Idéntico en backend/src/ticket-chat.js y lambdas/chat/ticket.mjs: la API firma los pases y la Lambda del chat los verifica.
import { createHmac, timingSafeEqual } from "node:crypto";

const b64 = (texto) => Buffer.from(texto).toString("base64url");
const firma = (datos, secreto) => createHmac("sha256", secreto).update(datos).digest("base64url");

export function firmarTicket(datos, secreto, minutos) {
  const contenido = b64(JSON.stringify({ ...datos, exp: Math.floor(Date.now() / 1000) + minutos * 60 }));
  return `${contenido}.${firma(contenido, secreto)}`;
}

export function verificarTicket(ticket, secreto) {
  if (typeof ticket !== "string" || ticket.length > 2000) return null;
  const [contenido, recibida] = ticket.split(".");
  if (!contenido || !recibida) return null;

  const esperada = Buffer.from(firma(contenido, secreto));
  const dada = Buffer.from(recibida);
  if (esperada.length !== dada.length || !timingSafeEqual(esperada, dada)) return null;

  try {
    const datos = JSON.parse(Buffer.from(contenido, "base64url").toString());
    if (typeof datos.exp !== "number" || datos.exp < Date.now() / 1000) return null;
    return datos;
  } catch {
    return null;
  }
}

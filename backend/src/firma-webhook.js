import { createHmac, timingSafeEqual } from "node:crypto";

// Comprueba que el aviso venga de Mercado Pago (cabecera x-signature).
export function firmaValida({ firma, requestId, dataId, secreto }) {
  if (!firma || !secreto) return false;
  const partes = Object.fromEntries(firma.split(",").map((p) => p.split("=").map((s) => s.trim())));
  if (!partes.ts || !partes.v1) return false;

  const manifiesto = [
    dataId && `id:${String(dataId).toLowerCase()};`,
    requestId && `request-id:${requestId};`,
    `ts:${partes.ts};`,
  ]
    .filter(Boolean)
    .join("");

  const esperada = Buffer.from(createHmac("sha256", secreto).update(manifiesto).digest("hex"));
  const recibida = Buffer.from(partes.v1);
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}
js
import { Router } from "express";
import { consultarUna } from "../bd.js";
import { MP_SECRETO_WEBHOOK } from "../configuracion.js";
import { ErrorHttp } from "../errores.js";
import { firmaValida } from "../firma-webhook.js";
import { PasarelaMalConfigurada, PasarelaNoDisponible, obtenerPago } from "../mercadopago.js";
import { log } from "../registro.js";
import { aplicarResultado } from "./pagos.js";

export const rutasWebhook = Router();

// Sin usuario: la autenticidad la da la firma.
rutasWebhook.post("/pagos/webhook", async (req, res) => {
  if (!MP_SECRETO_WEBHOOK) throw new ErrorHttp(503, "El webhook no está configurado");

  const dataId = req.query["data.id"];
  const valida = firmaValida({
    firma: req.get("x-signature"),
    requestId: req.get("x-request-id"),
    dataId,
    secreto: MP_SECRETO_WEBHOOK,
  });
  if (!valida) throw new ErrorHttp(401, "Firma inválida");

  // Solo interesan los avisos de pagos; al resto se responde 200 para que no reintente.
  if (req.query.type !== "payment" || !dataId) return res.sendStatus(200);

  let resultado;
  try {
    resultado = await obtenerPago(dataId);
  } catch (error) {
    if (error instanceof PasarelaNoDisponible || error instanceof PasarelaMalConfigurada) {
      throw new ErrorHttp(504, "No pudimos consultar a la pasarela");
    }
    throw error;
  }
  if (!resultado?.citaId) return res.sendStatus(200);

  const pago = await consultarUna("SELECT id, pasarela_pago_id FROM pagos WHERE cita_id::text = $1", [
    resultado.citaId,
  ]);
  if (!pago) return res.sendStatus(200);

  // Un rechazo de un intento anterior no debe tumbar el intento actual.
  if (resultado.estado !== "approved" && pago.pasarela_pago_id !== resultado.id) return res.sendStatus(200);

  try {
    await aplicarResultado({ pago, citaId: resultado.citaId, resultado });
  } catch (error) {
    // La cita se canceló: ya quedó registrado el reembolso pendiente, reintentar no cambia nada.
    if (!(error instanceof ErrorHttp && error.estado === 409)) throw error;
    log("info", "webhook_cita_cancelada", { cita_id: resultado.citaId });
  }
  res.sendStatus(200);
});
import { randomUUID } from "node:crypto";
import { MODO_PAGOS, MP_LIMITE_MS, MP_TOKEN_ACCESO, MP_URL_API } from "./configuracion.js";

export class PagoRechazado extends Error {}

// No sabemos si se cobró: el pago debe quedar en verificación, nunca como fallido.
export class PasarelaNoDisponible extends Error {}

export class PasarelaMalConfigurada extends Error {}

const MOTIVOS = {
  cc_rejected_insufficient_amount: "La tarjeta no tiene fondos suficientes.",
  cc_rejected_bad_filled_card_number: "Revisa el número de la tarjeta.",
  cc_rejected_bad_filled_date: "Revisa la fecha de vencimiento.",
  cc_rejected_bad_filled_security_code: "Revisa el código de seguridad.",
  cc_rejected_bad_filled_other: "Revisa los datos de la tarjeta.",
  cc_rejected_call_for_authorize: "Debes autorizar este pago con tu banco.",
  cc_rejected_card_disabled: "Tu tarjeta está deshabilitada; llama a tu banco o usa otra.",
  cc_rejected_duplicated_payment: "Ya hiciste un pago por ese valor; usa otra tarjeta.",
  cc_rejected_max_attempts: "Llegaste al límite de intentos; usa otra tarjeta.",
  cc_rejected_high_risk: "El pago fue rechazado por seguridad; usa otro medio de pago.",
};
export const mensajeDeRechazo = (detalle) => MOTIVOS[detalle] ?? "El pago fue rechazado. Prueba con otra tarjeta.";

function normalizar(pago) {
  const estado =
    pago.status === "approved"
      ? "approved"
      : ["rejected", "cancelled", "refunded", "charged_back"].includes(pago.status)
        ? "rejected"
        : "pending";
  return { id: String(pago.id), estado, detalle: pago.status_detail ?? null };
}

export async function cobrar(datos) {
  return MODO_PAGOS === "simulado" ? cobrarSimulado(datos.token, datos.citaId) : cobrarConMercadoPago(datos);
}

export async function consultarPago({ pasarelaPagoId, citaId }) {
  return MODO_PAGOS === "simulado" ? consultarSimulado(citaId) : consultarEnMercadoPago({ pasarelaPagoId, citaId });
}

// shortcut: los pagos simulados en revisión viven en memoria de cada tarea; con varias tareas, verificar puede caer en otra.
const simulados = new Map();

function cobrarSimulado(token, citaId) {
  const id = `sim_pay_${randomUUID().slice(0, 8)}`;
  switch (token) {
    case "sim_aprobado":
      return { id, estado: "approved", detalle: "accredited" };
    case "sim_fondos":
      return { id, estado: "rejected", detalle: "cc_rejected_insufficient_amount" };
    case "sim_pendiente":
      simulados.set(citaId, { id, creado: Date.now() });
      return { id, estado: "pending", detalle: "pending_review_manual" };
    case "sim_caida":
      throw new PasarelaNoDisponible("La pasarela no respondió (simulado)");
    default:
      return { id, estado: "rejected", detalle: "cc_rejected_other_reason" };
  }
}

function consultarSimulado(citaId) {
  const pago = simulados.get(citaId);
  if (!pago) return null;
  const aprobado = Date.now() - pago.creado > 3000;
  return {
    id: pago.id,
    estado: aprobado ? "approved" : "pending",
    detalle: aprobado ? "accredited" : "pending_review_manual",
  };
}

async function llamar(metodo, ruta, { cuerpo, claveIdempotencia } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(`${MP_URL_API}${ruta}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${MP_TOKEN_ACCESO}`,
        "Content-Type": "application/json",
        ...(claveIdempotencia && { "X-Idempotency-Key": claveIdempotencia }),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(MP_LIMITE_MS),
    });
  } catch (error) {
    throw new PasarelaNoDisponible(
      error.name === "TimeoutError" ? "La pasarela tardó demasiado" : "No se pudo contactar a la pasarela",
    );
  }
  const datos = await respuesta.json().catch(() => null);
  if (respuesta.status === 401 || respuesta.status === 403) {
    throw new PasarelaMalConfigurada("La pasarela rechazó nuestras credenciales");
  }
  if (respuesta.status >= 500) throw new PasarelaNoDisponible("La pasarela respondió con un error interno");
  return { ok: respuesta.ok, datos };
}

async function cobrarConMercadoPago({ monto, email, token, metodoPagoId, cuotas, citaId, claveIdempotencia }) {
  const { ok, datos } = await llamar("POST", "/v1/payments", {
    claveIdempotencia,
    cuerpo: {
      transaction_amount: monto, // Mercado Pago recibe soles con decimales, no céntimos
      token,
      installments: cuotas,
      payment_method_id: metodoPagoId,
      payer: { email },
      description: `SaludNexa - cita ${citaId.slice(0, 8)}`,
      external_reference: citaId,
    },
  });
  if (!ok || !datos?.status) {
    throw new PagoRechazado("No pudimos procesar la tarjeta. Revisa los datos e inténtalo de nuevo");
  }
  // Una tarjeta rechazada llega con 201 y status "rejected", no como error HTTP.
  return normalizar(datos);
}

async function consultarEnMercadoPago({ pasarelaPagoId, citaId }) {
  if (pasarelaPagoId) {
    const { ok, datos } = await llamar("GET", `/v1/payments/${encodeURIComponent(pasarelaPagoId)}`);
    return ok && datos?.status ? normalizar(datos) : null;
  }
  const consulta = new URLSearchParams({
    external_reference: citaId,
    sort: "date_created",
    criteria: "desc",
    limit: "5",
  });
  const { ok, datos } = await llamar("GET", `/v1/payments/search?${consulta}`);
  const pagos = ok ? (datos?.results ?? []).map(normalizar) : [];
  return pagos.find((p) => p.estado === "approved") ?? pagos[0] ?? null;
}

  // Para el webhook: el aviso solo trae el id, así que el estado se consulta a Mercado Pago.
export async function obtenerPago(id) {
  const { ok, datos } = await llamar("GET", `/v1/payments/${encodeURIComponent(id)}`);
  return ok && datos?.status ? { ...normalizar(datos), citaId: datos.external_reference } : null;
}


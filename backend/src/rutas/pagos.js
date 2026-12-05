import { Router } from "express";
import { requerirRol } from "../autenticacion.js";
import { consultar, consultarUna, enTransaccion } from "../bd.js";
import { PAGO_ESPERA_MIN } from "../configuracion.js";
import { ErrorHttp } from "../errores.js";
import { idUuid, pagoCrear, validar } from "../esquemas.js";
import { publicarEventoSeguro } from "../eventos.js";
import {
  PagoRechazado,
  PasarelaMalConfigurada,
  PasarelaNoDisponible,
  cobrar,
  consultarPago,
  mensajeDeRechazo,
} from "../mercadopago.js";
import { log } from "../registro.js";

export const rutasPagos = Router();

const MENSAJE_APROBADO = "Pago aprobado. Tu cita está confirmada.";

// Único lugar que cambia el estado de un pago: pagar y verificar se comportan igual y es seguro repetirlo.
async function aplicarResultado({ pago, citaId, resultado }) {
  if (resultado.estado === "approved") {
    const efecto = await enTransaccion(async (cliente) => {
      const actualizado = await cliente.query(
        `UPDATE pagos SET estado = 'pagado', pasarela_pago_id = $1, pasarela_estado = 'approved',
                          pasarela_detalle = $2, actualizado_en = now()
         WHERE id = $3 AND estado <> 'pagado' RETURNING id`,
        [resultado.id, resultado.detalle, pago.id],
      );
      if (actualizado.rowCount === 0) return "ya_aplicado";

      const cita = await cliente.query(
        "UPDATE citas SET estado = 'confirmada' WHERE id = $1 AND estado = 'pendiente' RETURNING id",
        [citaId],
      );
      return cita.rowCount === 1 ? "confirmada" : "cita_no_confirmable";
    });

    if (efecto === "confirmada") {
      await publicarEventoSeguro("cita.confirmada", { cita_id: citaId, pago_id: pago.id });
    } else if (efecto === "cita_no_confirmable") {
      log("error", "reembolso_pendiente", { cita_id: citaId, pasarela_pago_id: resultado.id });
      throw new ErrorHttp(409, "La cita se canceló mientras se procesaba el pago; se devolverá tu dinero");
    }
    return "pagado";
  }

  if (resultado.estado === "rejected") {
    await consultar(
      `UPDATE pagos SET estado = 'fallido', pasarela_pago_id = $1, pasarela_estado = 'rejected',
                        pasarela_detalle = $2, actualizado_en = now()
       WHERE id = $3 AND estado <> 'pagado'`,
      [resultado.id, resultado.detalle, pago.id],
    );
    return "fallido";
  }

  await consultar(
    `UPDATE pagos SET pasarela_pago_id = $1, pasarela_estado = 'pending',
                      pasarela_detalle = $2, actualizado_en = now()
     WHERE id = $3 AND estado = 'pendiente'`,
    [resultado.id, resultado.detalle, pago.id],
  );
  return "pendiente";
}

const marcarFallido = (id) =>
  consultar("UPDATE pagos SET estado = 'fallido', actualizado_en = now() WHERE id = $1", [id]);

rutasPagos.post("/pagos", requerirRol("paciente"), async (req, res) => {
  const datos = validar(pagoCrear, req.body);

  const cita = await consultarUna(
    `SELECT c.id, c.paciente_id, c.estado, md.tarifa::float8 AS tarifa
     FROM citas c JOIN medicos md ON md.usuario_id = c.medico_id
     WHERE c.id = $1`,
    [datos.cita_id],
  );
  if (!cita) throw new ErrorHttp(404, "La cita no existe");
  if (cita.paciente_id !== req.usuario.id) throw new ErrorHttp(403, "Esta cita no es tuya");
  if (cita.estado !== "pendiente") throw new ErrorHttp(409, `No se puede pagar una cita ${cita.estado}`);

  // El intento se anota antes de cobrar y solo reemplaza a uno fallido: con dos pagos simultáneos, pasa uno.
  const intento = await consultarUna(
    `INSERT INTO pagos (cita_id, monto, estado, intentos) VALUES ($1, $2, 'pendiente', 1)
     ON CONFLICT (cita_id) DO UPDATE
       SET estado = 'pendiente', monto = EXCLUDED.monto, intentos = pagos.intentos + 1,
           pasarela_pago_id = NULL, pasarela_estado = NULL, pasarela_detalle = NULL, actualizado_en = now()
       WHERE pagos.estado = 'fallido'
     RETURNING id, intentos`,
    [cita.id, cita.tarifa],
  );
  if (!intento) {
    const previo = await consultarUna("SELECT estado FROM pagos WHERE cita_id = $1", [cita.id]);
    throw new ErrorHttp(
      409,
      previo?.estado === "pagado"
        ? "Esta cita ya está pagada"
        : "Hay un pago en verificación para esta cita; usa «Verificar pago»",
    );
  }

  let resultado;
  try {
    resultado = await cobrar({
      monto: cita.tarifa,
      email: req.usuario.correo,
      token: datos.token,
      metodoPagoId: datos.payment_method_id,
      cuotas: datos.installments,
      citaId: cita.id,
      claveIdempotencia: `${intento.id}-${intento.intentos}`,
    });
  } catch (error) {
    if (error instanceof PasarelaNoDisponible) {
      log("error", "pago_en_verificacion", { pago_id: intento.id, motivo: error.message });
      throw new ErrorHttp(
        504,
        "La pasarela de pagos no respondió. Tu cita sigue pendiente; usa «Verificar pago» antes de reintentar",
      );
    }
    if (error instanceof PasarelaMalConfigurada) {
      await marcarFallido(intento.id);
      log("error", "pasarela_mal_configurada", { pago_id: intento.id });
      throw new ErrorHttp(502, "El servicio de pagos no está disponible por un problema nuestro. Inténtalo más tarde");
    }
    if (error instanceof PagoRechazado) {
      await marcarFallido(intento.id);
      throw new ErrorHttp(402, error.message);
    }
    throw error;
  }

  const estado = await aplicarResultado({ pago: intento, citaId: cita.id, resultado });
  if (estado === "fallido") throw new ErrorHttp(402, mensajeDeRechazo(resultado.detalle));

  res.status(estado === "pagado" ? 201 : 202).json({
    id: intento.id,
    cita_id: cita.id,
    monto: cita.tarifa,
    moneda: "PEN",
    estado,
    pasarela_pago_id: resultado.id,
    mensaje: estado === "pagado" ? MENSAJE_APROBADO : "Tu pago está en revisión. Usa «Verificar pago» en unos minutos.",
  });
});

rutasPagos.post("/pagos/:citaId/verificar", requerirRol("paciente"), async (req, res) => {
  const citaId = validar(idUuid, req.params.citaId);

  const pago = await consultarUna(
    `SELECT p.id, p.estado, p.pasarela_pago_id, p.actualizado_en, c.paciente_id
     FROM pagos p JOIN citas c ON c.id = p.cita_id
     WHERE p.cita_id = $1`,
    [citaId],
  );
  if (!pago) throw new ErrorHttp(404, "Esa cita no tiene pagos");
  if (pago.paciente_id !== req.usuario.id) throw new ErrorHttp(403, "Esta cita no es tuya");
  if (pago.estado !== "pendiente") {
    return res.json({ estado: pago.estado, mensaje: "Este pago ya tiene un resultado definitivo." });
  }

  let resultado;
  try {
    resultado = await consultarPago({ pasarelaPagoId: pago.pasarela_pago_id, citaId });
  } catch (error) {
    if (error instanceof PasarelaNoDisponible || error instanceof PasarelaMalConfigurada) {
      throw new ErrorHttp(504, "No pudimos consultar a la pasarela ahora. Inténtalo en un momento");
    }
    throw error;
  }

  if (!resultado) {
    // La búsqueda de la pasarela puede tardar en mostrar un cobro recién hecho: esperar evita cobrar dos veces.
    const minutos = (Date.now() - new Date(pago.actualizado_en).getTime()) / 60000;
    if (minutos < PAGO_ESPERA_MIN) {
      return res.json({
        estado: "pendiente",
        mensaje: "Todavía no hay registro del pago. Vuelve a verificar en unos minutos.",
      });
    }
    await consultar(
      "UPDATE pagos SET estado = 'fallido', actualizado_en = now() WHERE id = $1 AND estado = 'pendiente'",
      [pago.id],
    );
    return res.json({ estado: "fallido", mensaje: "No encontramos ningún cobro. Puedes intentar pagar de nuevo." });
  }

  const estado = await aplicarResultado({ pago, citaId, resultado });
  res.json({
    estado,
    mensaje:
      estado === "pagado"
        ? MENSAJE_APROBADO
        : estado === "fallido"
          ? mensajeDeRechazo(resultado.detalle)
          : "El pago sigue en revisión.",
  });
});

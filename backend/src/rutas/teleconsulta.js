import { Router } from "express";
import { requerirRol } from "../autenticacion.js";
import { consultar, consultarUna, enTransaccion } from "../bd.js";
import { borrarReunion, crearAsistente, crearReunion, obtenerReunion, reunionExiste } from "../chime.js";
import { CHAT_SECRETO, CHAT_TICKET_MIN, CHAT_URL, SALA_ABRE_MIN, SALA_CIERRA_MIN } from "../configuracion.js";
import { ErrorHttp } from "../errores.js";
import { idUuid, validar } from "../esquemas.js";
import { log } from "../registro.js";
import { firmarTicket } from "../ticket-chat.js";

export const rutasTeleconsulta = Router();

async function citaParaSala(citaId, usuario) {
  const cita = await consultarUna(
    "SELECT id, paciente_id, medico_id, estado, modalidad, inicio, fin FROM citas WHERE id = $1",
    [citaId],
  );
  if (!cita) throw new ErrorHttp(404, "La cita no existe");
  if (![cita.paciente_id, cita.medico_id].includes(usuario.id)) throw new ErrorHttp(403, "Esta cita no es tuya");
  if (cita.modalidad !== "virtual") throw new ErrorHttp(409, "Esta cita es presencial: no tiene videoconsulta");
  if (cita.estado !== "confirmada") {
    throw new ErrorHttp(409, `La sala solo abre para citas confirmadas (esta está ${cita.estado})`);
  }

  const ahora = Date.now();
  const abre = new Date(cita.inicio).getTime() - SALA_ABRE_MIN * 60000;
  const cierra = new Date(cita.fin).getTime() + SALA_CIERRA_MIN * 60000;
  if (ahora < abre) throw new ErrorHttp(409, `La sala abre ${SALA_ABRE_MIN} minutos antes de la cita`);
  if (ahora > cierra) throw new ErrorHttp(409, "La sala de esta cita ya cerró");
  return cita;
}

rutasTeleconsulta.post("/teleconsulta/:citaId/unirse", requerirRol("paciente", "medico"), async (req, res) => {
  const citaId = validar(idUuid, req.params.citaId);
  await citaParaSala(citaId, req.usuario);

  // FOR UPDATE: si paciente y médico entran a la vez, el segundo espera y ambos terminan en la misma sala.
  const reunion = await enTransaccion(async (cliente) => {
    await cliente.query("SELECT id FROM citas WHERE id = $1 FOR UPDATE", [citaId]);
    const fila = (await cliente.query("SELECT chime_meeting_id FROM teleconsultas WHERE cita_id = $1", [citaId]))
      .rows[0];
    if (fila && (await reunionExiste(fila.chime_meeting_id))) return obtenerReunion(fila.chime_meeting_id);

    const nueva = await crearReunion(citaId);
    await cliente.query(
      `INSERT INTO teleconsultas (cita_id, chime_meeting_id) VALUES ($1, $2)
       ON CONFLICT (cita_id) DO UPDATE SET chime_meeting_id = EXCLUDED.chime_meeting_id,
                                           creado_en = now(), finalizado_en = NULL`,
      [citaId, nueva.MeetingId],
    );
    log("info", "sala_creada", { cita_id: citaId });
    return nueva;
  });

  const asistente = await crearAsistente(reunion.MeetingId, req.usuario.id);
  const ticket = firmarTicket(
    { cita: citaId, usuario: req.usuario.id, nombre: req.usuario.nombres, rol: req.usuario.rol },
    CHAT_SECRETO,
    CHAT_TICKET_MIN,
  );

  res.json({ reunion, asistente, chat: { url: CHAT_URL, ticket } });
});

rutasTeleconsulta.post("/teleconsulta/:citaId/finalizar", requerirRol("medico"), async (req, res) => {
  const citaId = validar(idUuid, req.params.citaId);
  const cita = await consultarUna("SELECT medico_id, estado FROM citas WHERE id = $1", [citaId]);
  if (!cita) throw new ErrorHttp(404, "La cita no existe");
  if (cita.medico_id !== req.usuario.id) throw new ErrorHttp(403, "Esta cita no es tuya");
  if (cita.estado !== "confirmada") throw new ErrorHttp(409, `No se puede finalizar una cita ${cita.estado}`);

  const sala = await consultarUna("SELECT chime_meeting_id FROM teleconsultas WHERE cita_id = $1", [citaId]);
  if (sala) await borrarReunion(sala.chime_meeting_id);

  await consultar("UPDATE teleconsultas SET finalizado_en = now() WHERE cita_id = $1", [citaId]);
  await consultar("UPDATE citas SET estado = 'atendida' WHERE id = $1 AND estado = 'confirmada'", [citaId]);
  res.json({ cita_id: citaId, estado: "atendida" });
});

import { consultarUna } from "./bd.js";
import { publicarEvento } from "./eventos.js";
import { anularRecordatorio, programarRecordatorio } from "./recordatorios.js";
import { log } from "./registro.js";

// Las Lambdas reciben todo lo que necesitan en el mensaje: así no consultan la base ni viven en la VPC.
export async function datosParaAvisos(citaId) {
  const fila = await consultarUna(
    `SELECT c.id, c.inicio, c.fin, c.modalidad, c.motivo,
            p.nombres AS paciente_nombres, p.correo AS paciente_correo, p.telefono AS paciente_telefono,
            m.nombres AS medico_nombres, e.nombre AS especialidad
     FROM citas c
     JOIN usuarios p ON p.id = c.paciente_id
     JOIN usuarios m ON m.id = c.medico_id
     JOIN medicos md ON md.usuario_id = c.medico_id
     JOIN especialidades e ON e.id = md.especialidad_id
     WHERE c.id = $1`,
    [citaId],
  );
  if (!fila) return null;
  return {
    cita_id: fila.id,
    inicio: fila.inicio,
    fin: fila.fin,
    modalidad: fila.modalidad,
    motivo: fila.motivo,
    paciente: { nombres: fila.paciente_nombres, correo: fila.paciente_correo, telefono: fila.paciente_telefono },
    medico: { nombres: fila.medico_nombres, especialidad: fila.especialidad },
  };
}

// Los avisos nunca lanzan: el pago o la cancelación ya ocurrieron y no se deshacen por un aviso fallido.
async function intentar(paso, citaId, trabajo) {
  try {
    await trabajo();
  } catch (error) {
    log("error", "aviso_fallido", { paso, cita_id: citaId, detalle: error.message });
  }
}

export async function avisarCitaConfirmada(citaId) {
  const datos = await datosParaAvisos(citaId).catch(() => null);
  if (!datos) return log("error", "aviso_fallido", { paso: "leer_cita", cita_id: citaId });
  await intentar("evento", citaId, () => publicarEvento("cita.confirmada", datos));
  await intentar("recordatorio", citaId, () => programarRecordatorio(datos));
}

export async function avisarCitaCancelada(citaId, canceladaPor) {
  const datos = await datosParaAvisos(citaId).catch(() => null);
  if (!datos) return log("error", "aviso_fallido", { paso: "leer_cita", cita_id: citaId });
  await intentar("evento", citaId, () => publicarEvento("cita.cancelada", { ...datos, cancelada_por: canceladaPor }));
  await intentar("recordatorio", citaId, () => anularRecordatorio(citaId));
}

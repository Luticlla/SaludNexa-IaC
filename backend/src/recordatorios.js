import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  ResourceNotFoundException,
  SchedulerClient,
} from "@aws-sdk/client-scheduler";
import {
  AWS_REGION,
  MODO_RECORDATORIOS,
  RECORDATORIO_HORAS_ANTES,
  SCHEDULER_GRUPO,
  SCHEDULER_ROL_ARN,
  SNS_TEMA_EVENTOS_ARN,
} from "./configuracion.js";
import { armarMensaje } from "./eventos.js";
import { log } from "./registro.js";

const scheduler = MODO_RECORDATORIOS === "scheduler" ? new SchedulerClient({ region: AWS_REGION }) : null;

// Scheduler admite nombres de hasta 64 caracteres; un UUID mide 36.
const nombreHorario = (citaId) => `rec-${citaId}`;

function horaPeruSinZona(fecha) {
  return fecha.toLocaleString("sv-SE", { timeZone: "America/Lima" }).replace(" ", "T");
}

// null si la cita es tan pronto que el recordatorio ya no tiene sentido (menos de 5 minutos de margen).
export function momentoRecordatorio(inicioCita, ahora = new Date()) {
  const momento = new Date(new Date(inicioCita).getTime() - RECORDATORIO_HORAS_ANTES * 3600 * 1000);
  return momento.getTime() - ahora.getTime() > 5 * 60 * 1000 ? momento : null;
}

export async function programarRecordatorio(datosCita) {
  const momento = momentoRecordatorio(datosCita.inicio);
  if (!momento) {
    log("info", "recordatorio_omitido", { cita_id: datosCita.cita_id, motivo: "la cita es muy pronto" });
    return;
  }
  const expresion = `at(${horaPeruSinZona(momento)})`;

  if (MODO_RECORDATORIOS === "log") {
    log("info", "recordatorio_programado", { cita_id: datosCita.cita_id, expresion });
    return;
  }

  await scheduler.send(
    new CreateScheduleCommand({
      Name: nombreHorario(datosCita.cita_id),
      GroupName: SCHEDULER_GRUPO,
      ScheduleExpression: expresion,
      ScheduleExpressionTimezone: "America/Lima",
      FlexibleTimeWindow: { Mode: "OFF" },
      ActionAfterCompletion: "DELETE",
      Target: {
        Arn: SNS_TEMA_EVENTOS_ARN,
        RoleArn: SCHEDULER_ROL_ARN,
        Input: armarMensaje("cita.recordatorio", datosCita),
      },
    }),
  );
}

export async function anularRecordatorio(citaId) {
  if (MODO_RECORDATORIOS === "log") {
    log("info", "recordatorio_anulado", { cita_id: citaId });
    return;
  }
  try {
    await scheduler.send(new DeleteScheduleCommand({ Name: nombreHorario(citaId), GroupName: SCHEDULER_GRUPO }));
  } catch (error) {
    if (!(error instanceof ResourceNotFoundException)) throw error;
  }
}

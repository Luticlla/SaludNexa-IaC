import { randomUUID } from "node:crypto";
import {
  ChimeSDKMeetingsClient,
  CreateAttendeeCommand,
  CreateMeetingCommand,
  DeleteMeetingCommand,
  GetMeetingCommand,
  NotFoundException,
} from "@aws-sdk/client-chime-sdk-meetings";
import { AWS_REGION, CHIME_REGION_MEDIOS, MODO_CHIME } from "./configuracion.js";

// La API de control va en la región del despliegue; el audio y video, en la región de medios
// (São Paulo por defecto: menor latencia para usuarios en Perú).
const chime = MODO_CHIME === "chime" ? new ChimeSDKMeetingsClient({ region: AWS_REGION }) : null;
const simuladas = new Set();

export async function reunionExiste(meetingId) {
  if (MODO_CHIME === "simulado") return simuladas.has(meetingId);
  try {
    await chime.send(new GetMeetingCommand({ MeetingId: meetingId }));
    return true;
  } catch (error) {
    if (error instanceof NotFoundException) return false;
    throw error;
  }
}

export async function crearReunion(citaId) {
  if (MODO_CHIME === "simulado") {
    const id = `sim-${randomUUID()}`;
    simuladas.add(id);
    return { MeetingId: id, ExternalMeetingId: citaId, MediaRegion: CHIME_REGION_MEDIOS, simulada: true };
  }
  const r = await chime.send(
    new CreateMeetingCommand({
      ClientRequestToken: randomUUID(),
      ExternalMeetingId: citaId,
      MediaRegion: CHIME_REGION_MEDIOS,
    }),
  );
  return r.Meeting;
}

export async function obtenerReunion(meetingId) {
  if (MODO_CHIME === "simulado") {
    return { MeetingId: meetingId, MediaRegion: CHIME_REGION_MEDIOS, simulada: true };
  }
  const r = await chime.send(new GetMeetingCommand({ MeetingId: meetingId }));
  return r.Meeting;
}

export async function crearAsistente(meetingId, usuarioId) {
  if (MODO_CHIME === "simulado") {
    return { AttendeeId: `sim-${randomUUID()}`, ExternalUserId: usuarioId, JoinToken: "simulado" };
  }
  const r = await chime.send(new CreateAttendeeCommand({ MeetingId: meetingId, ExternalUserId: usuarioId }));
  return r.Attendee;
}

export async function borrarReunion(meetingId) {
  if (MODO_CHIME === "simulado") {
    simuladas.delete(meetingId);
    return;
  }
  try {
    await chime.send(new DeleteMeetingCommand({ MeetingId: meetingId }));
  } catch (error) {
    if (!(error instanceof NotFoundException)) throw error;
  }
}

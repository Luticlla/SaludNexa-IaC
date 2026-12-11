// Prueba los modos de AWS sin tocar AWS: aws-sdk-client-mock intercepta cada llamada del SDK.
// Necesita la base local con los datos demo.
import assert from "node:assert/strict";
import { test } from "node:test";

// Deben existir antes de importar el código: la configuración se lee al cargar.
Object.assign(process.env, {
  AWS_REGION: "us-east-1",
  MODO_EVENTOS: "sns",
  SNS_TEMA_EVENTOS_ARN: "arn:aws:sns:us-east-1:123456789012:saludnexa-dev-eventos-cita",
  MODO_RECORDATORIOS: "scheduler",
  SCHEDULER_GRUPO: "saludnexa-dev-recordatorios",
  SCHEDULER_ROL_ARN: "arn:aws:iam::123456789012:role/saludnexa-dev-scheduler",
  MODO_CHIME: "chime",
});

const { mockClient } = await import("aws-sdk-client-mock");
const { SNSClient, PublishCommand } = await import("@aws-sdk/client-sns");
const { SchedulerClient, CreateScheduleCommand, DeleteScheduleCommand, ResourceNotFoundException } = await import(
  "@aws-sdk/client-scheduler"
);
const chimeSdk = await import("@aws-sdk/client-chime-sdk-meetings");
const snsMock = mockClient(SNSClient);
const schedMock = mockClient(SchedulerClient);
const chimeMock = mockClient(chimeSdk.ChimeSDKMeetingsClient);

const { pool, consultarUna } = await import("../src/bd.js");
const { avisarCitaConfirmada, avisarCitaCancelada } = await import("../src/avisos.js");
const chime = await import("../src/chime.js");

const cita = await consultarUna("SELECT id, inicio, fin FROM citas ORDER BY creado_en LIMIT 1");

test("cita confirmada → publica en SNS con el formato común y el tipo como atributo", async () => {
  snsMock.reset();
  schedMock.reset();
  snsMock.on(PublishCommand).resolves({ MessageId: "m-1" });
  await avisarCitaConfirmada(cita.id);

  const [llamada] = snsMock.commandCalls(PublishCommand);
  const entrada = llamada.args[0].input;
  assert.equal(entrada.TopicArn, process.env.SNS_TEMA_EVENTOS_ARN);
  assert.equal(entrada.MessageAttributes.tipo.StringValue, "cita.confirmada");
  const msg = JSON.parse(entrada.Message);
  assert.equal(msg.tipo, "cita.confirmada");
  assert.equal(msg.datos.cita_id, cita.id);
  assert.equal(msg.datos.paciente.correo, "ana.torres@correo.test");
  assert.ok(msg.datos.medico.especialidad);
});

test("si la cita es en más de 24 h, crea un recordatorio de una sola vez en Scheduler", async (t) => {
  const en3dias = new Date(Date.now() + 3 * 86400000);
  await consultarUna("UPDATE citas SET inicio = $1, fin = $2 WHERE id = $3", [
    en3dias,
    new Date(en3dias.getTime() + 1800000),
    cita.id,
  ]);
  t.after(() => consultarUna("UPDATE citas SET inicio = $1, fin = $2 WHERE id = $3", [cita.inicio, cita.fin, cita.id]));
  snsMock.reset();
  schedMock.reset();
  await avisarCitaConfirmada(cita.id);

  const [llamada] = schedMock.commandCalls(CreateScheduleCommand);
  const e = llamada.args[0].input;
  assert.equal(e.Name, `rec-${cita.id}`);
  assert.ok(e.Name.length <= 64, "Scheduler permite nombres de hasta 64 caracteres");
  assert.match(e.ScheduleExpression, /^at\(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\)$/);
  assert.equal(e.ScheduleExpressionTimezone, "America/Lima");
  assert.equal(e.ActionAfterCompletion, "DELETE");
  assert.deepEqual(e.FlexibleTimeWindow, { Mode: "OFF" });
  assert.equal(e.Target.Arn, process.env.SNS_TEMA_EVENTOS_ARN);
  assert.equal(e.Target.RoleArn, process.env.SCHEDULER_ROL_ARN);
  assert.equal(JSON.parse(e.Target.Input).tipo, "cita.recordatorio");
  const esperado = new Date(en3dias.getTime() - 86400000)
    .toLocaleString("sv-SE", { timeZone: "America/Lima" })
    .slice(0, 16);
  assert.equal(e.ScheduleExpression.slice(3, 19).replace("T", " "), esperado);
});

test("cita cancelada → evento cita.cancelada y se borra el recordatorio (aunque ya no exista)", async () => {
  snsMock.reset();
  schedMock.reset();
  schedMock.on(DeleteScheduleCommand).rejects(new ResourceNotFoundException({ message: "no existe", $metadata: {} }));
  await avisarCitaCancelada(cita.id, "usuario-x");
  assert.equal(JSON.parse(snsMock.commandCalls(PublishCommand)[0].args[0].input.Message).tipo, "cita.cancelada");
  assert.equal(schedMock.commandCalls(DeleteScheduleCommand)[0].args[0].input.Name, `rec-${cita.id}`);
});

test("si SNS falla, el aviso no lanza error (el pago ya ocurrió)", async () => {
  snsMock.reset();
  schedMock.reset();
  snsMock.on(PublishCommand).rejects(new Error("SNS caído"));
  await assert.doesNotReject(() => avisarCitaConfirmada(cita.id));
});

test("Chime: medios en São Paulo, control en la región del despliegue y el id de la cita como referencia", async () => {
  chimeMock.reset();
  chimeMock.on(chimeSdk.CreateMeetingCommand).resolves({ Meeting: { MeetingId: "mtg-1", MediaRegion: "sa-east-1" } });
  const r = await chime.crearReunion(cita.id);
  const [llamada] = chimeMock.commandCalls(chimeSdk.CreateMeetingCommand);
  const e = llamada.args[0].input;
  assert.equal(e.MediaRegion, "sa-east-1");
  assert.equal(e.ExternalMeetingId, cita.id);
  assert.ok(e.ClientRequestToken.length >= 2 && e.ClientRequestToken.length <= 64);
  assert.equal(r.MeetingId, "mtg-1");
  assert.equal(await llamada.thisValue.config.region(), "us-east-1");
});

test("Chime: una reunión que ya no existe (NotFound) se reporta como inexistente", async () => {
  chimeMock.reset();
  chimeMock.on(chimeSdk.GetMeetingCommand).rejects(new chimeSdk.NotFoundException({ message: "no", $metadata: {} }));
  assert.equal(await chime.reunionExiste("mtg-vieja"), false);
  await assert.doesNotReject(() => chime.borrarReunion("mtg-vieja"));
});

test.after(() => pool.end());

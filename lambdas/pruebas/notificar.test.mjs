import assert from "node:assert/strict";
import { test } from "node:test";

process.env.REMITENTE = "no-responder@saludnexa.test";
process.env.ENVIAR_SMS = "true";
const { mockClient } = await import("aws-sdk-client-mock");
const { SESv2Client, SendEmailCommand } = await import("@aws-sdk/client-sesv2");
const { SNSClient, PublishCommand } = await import("@aws-sdk/client-sns");
const ses = mockClient(SESv2Client);
const sns = mockClient(SNSClient);
const { handler, armarAviso } = await import("../notificar/index.mjs");

const datos = {
  cita_id: "c-1",
  inicio: "2026-11-30T15:00:00.000Z",
  modalidad: "virtual",
  paciente: { nombres: "Ana Lucía Torres Mendoza", correo: "ana.torres@correo.test", telefono: "+51948215307" },
  medico: { nombres: "Luis Alberto Vega Castillo", especialidad: "Cardiología" },
};
const registro = (id, cuerpo) => ({ messageId: id, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) });

test("cita confirmada: envía correo (SES) y SMS (SNS) con la hora de Perú", async () => {
  ses.reset();
  sns.reset();
  const r = await handler({ Records: [registro("m1", { tipo: "cita.confirmada", datos })] });
  assert.deepEqual(r, { batchItemFailures: [] });
  const correo = ses.commandCalls(SendEmailCommand)[0].args[0].input;
  assert.equal(correo.FromEmailAddress, "no-responder@saludnexa.test");
  assert.deepEqual(correo.Destination.ToAddresses, ["ana.torres@correo.test"]);
  assert.match(correo.Content.Simple.Body.Text.Data, /10:00/);
  assert.equal(sns.commandCalls(PublishCommand)[0].args[0].input.PhoneNumber, "+51948215307");
});

test("los tres tipos de aviso tienen asunto propio; un tipo desconocido se ignora", () => {
  const asuntos = ["cita.confirmada", "cita.cancelada", "cita.recordatorio"].map((t) => armarAviso({ tipo: t, datos }).asunto);
  assert.equal(new Set(asuntos).size, 3);
  assert.equal(armarAviso({ tipo: "otra.cosa", datos }), null);
});

test("lote de 3: si solo uno falla, solo ese se reintenta (respuesta parcial)", async () => {
  ses.reset();
  sns.reset();
  ses.on(SendEmailCommand).rejectsOnce(new Error("SES saturado")).resolves({});
  const r = await handler({
    Records: [
      registro("m1", { tipo: "cita.confirmada", datos }),
      registro("m2", { tipo: "cita.recordatorio", datos }),
      registro("m3", { tipo: "cita.cancelada", datos }),
    ],
  });
  assert.deepEqual(r.batchItemFailures, [{ itemIdentifier: "m1" }]);
});

test("un mensaje que no es JSON falla sin tumbar el lote", async () => {
  ses.reset();
  sns.reset();
  const r = await handler({
    Records: [registro("roto", "{esto no es json"), registro("ok", { tipo: "cita.confirmada", datos })],
  });
  assert.deepEqual(r.batchItemFailures, [{ itemIdentifier: "roto" }]);
  assert.equal(ses.commandCalls(SendEmailCommand).length, 1);
});

test("teléfono sin formato internacional: no se envía SMS", async () => {
  ses.reset();
  sns.reset();
  const sinPrefijo = { ...datos, paciente: { ...datos.paciente, telefono: "948215307" } };
  await handler({ Records: [registro("m1", { tipo: "cita.confirmada", datos: sinPrefijo })] });
  assert.equal(sns.commandCalls(PublishCommand).length, 0);
});

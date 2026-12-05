import assert from "node:assert/strict";
import { test } from "node:test";

process.env.TABLA_PRIORIDAD = "saludnexa-dev-prioridad-citas";
const { mockClient } = await import("aws-sdk-client-mock");
const { DynamoDBClient, PutItemCommand } = await import("@aws-sdk/client-dynamodb");
const dynamo = mockClient(DynamoDBClient);
const { calcularPrioridad } = await import("../priorizar/reglas.mjs");
const { handler } = await import("../priorizar/index.mjs");

const mensaje = (citaId, motivo) => ({
  messageId: "m1",
  body: JSON.stringify({ tipo: "cita.confirmada", datos: { cita_id: citaId, inicio: "2026-11-30T15:00:00Z", motivo } }),
});

test("niveles según el motivo (sin importar mayúsculas ni tildes)", () => {
  assert.equal(calcularPrioridad("Mi papá está INCONSCIENTE").nivel, 1);
  assert.equal(calcularPrioridad("Dolor TORÁCICO desde ayer").nivel, 2);
  assert.equal(calcularPrioridad("Dolor de pecho leve").nivel, 2);
  assert.equal(calcularPrioridad("fiebre alta y vómitos").nivel, 3);
  assert.equal(calcularPrioridad("Dolor de garganta y fiebre desde el domingo").nivel, 4);
  assert.equal(calcularPrioridad("Control de rutina").nivel, 5);
  assert.equal(calcularPrioridad(null).nivel, 5);
});

test("gana la regla más urgente cuando hay varias coincidencias", () => {
  assert.equal(calcularPrioridad("tos y dificultad para respirar").nivel, 2);
});

test("guarda en DynamoDB el nivel y las coincidencias, pero no el motivo completo", async () => {
  dynamo.reset();
  const r = await handler({ Records: [mensaje("c-9", "Dolor de pecho y falta de aire al subir escaleras")] });
  assert.deepEqual(r.batchItemFailures, []);
  const item = dynamo.commandCalls(PutItemCommand)[0].args[0].input.Item;
  assert.equal(item.citaId.S, "c-9");
  assert.equal(item.nivel.N, "2");
  assert.deepEqual(item.coincidencias.SS.sort(), ["dolor de pecho", "falta de aire"]);
  assert.ok(!JSON.stringify(item).includes("escaleras"), "el motivo completo no se guarda");
});

test("motivo sin coincidencias: no envía un conjunto vacío (DynamoDB lo rechazaría)", async () => {
  dynamo.reset();
  await handler({ Records: [mensaje("c-1", "Control")] });
  assert.equal(dynamo.commandCalls(PutItemCommand)[0].args[0].input.Item.coincidencias, undefined);
});

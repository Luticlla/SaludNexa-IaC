import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { mockClient } from "aws-sdk-client-mock";
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  PutItemCommand,
  QueryCommand,
} from "@aws-sdk/client-dynamodb";
import { crearAlmacenDynamo } from "../chat/almacen-dynamo.mjs";
import { procesar } from "../chat/logica.mjs";
import { firmarTicket } from "../chat/ticket.mjs";

const SECRETO = "una-clave-secreta-de-prueba-de-al-menos-32-caracteres";
const pase = (cita, usuario, nombre, rol, min = 60) => firmarTicket({ cita, usuario, nombre, rol }, SECRETO, min);

function entorno() {
  const conexiones = new Map();
  const mensajes = [];
  const enviados = [];
  const caidas = new Set();
  const almacen = {
    guardarConexion: async (c) => void conexiones.set(c.connectionId, c),
    borrarConexion: async (id) => void conexiones.delete(id),
    obtenerConexion: async (id) => conexiones.get(id) ?? null,
    conexionesDeCita: async (cita) => [...conexiones.values()].filter((c) => c.citaId === cita),
    guardarMensaje: async (m) => {
      const x = { id: String(mensajes.length + 1), ...m, enviado_en: Date.now() };
      mensajes.push(x);
      return x;
    },
    mensajesDeCita: async (cita, n) => mensajes.filter((m) => m.citaId === cita).slice(-n),
  };
  const emisor = {
    enviar: async (id, datos) => {
      if (caidas.has(id)) return false;
      enviados.push({ id, datos });
      return true;
    },
  };
  const ev = (routeKey, connectionId, extra = {}) => ({ requestContext: { routeKey, connectionId }, ...extra });
  const conectar = (id, ticket) => procesar(ev("$connect", id, { queryStringParameters: { ticket } }), ctx);
  const ctx = { almacen, emisor, secreto: SECRETO };
  return { conexiones, mensajes, enviados, caidas, ctx, ev, conectar };
}

test("$connect: pase válido acepta (200); sin pase, falso o caducado rechaza (401)", async () => {
  const e = entorno();
  assert.equal((await e.conectar("a", pase("cita-1", "u1", "Ana", "paciente"))).statusCode, 200);
  assert.equal(e.conexiones.get("a").citaId, "cita-1");
  const invalidos = [
    undefined,
    "basura",
    pase("cita-1", "u1", "Ana", "paciente", -1),
    firmarTicket({ cita: "x" }, "otra-clave-cualquiera-de-32-caracteres!!", 5),
  ];
  for (const ticket of invalidos) assert.equal((await e.conectar("b", ticket)).statusCode, 401);
});

test("un mensaje se guarda y llega solo a las personas de la misma cita", async () => {
  const e = entorno();
  await e.conectar("paciente", pase("cita-1", "u1", "Ana", "paciente"));
  await e.conectar("medico", pase("cita-1", "u2", "Luis", "medico"));
  await e.conectar("intruso", pase("cita-2", "u3", "Otro", "paciente"));
  await procesar(e.ev("enviar", "paciente", { body: JSON.stringify({ accion: "enviar", texto: "  Hola doctor  " }) }), e.ctx);
  assert.equal(e.mensajes.length, 1);
  assert.equal(e.mensajes[0].texto, "Hola doctor");
  assert.deepEqual(e.enviados.map((x) => x.id).sort(), ["medico", "paciente"]);
});

test("historial: devuelve los mensajes de la cita a quien lo pide", async () => {
  const e = entorno();
  await e.conectar("a", pase("cita-1", "u1", "Ana", "paciente"));
  for (const t of ["uno", "dos"]) {
    await procesar(e.ev("enviar", "a", { body: JSON.stringify({ accion: "enviar", texto: t }) }), e.ctx);
  }
  e.enviados.length = 0;
  await procesar(e.ev("historial", "a", { body: '{"accion":"historial"}' }), e.ctx);
  assert.deepEqual(
    e.enviados[0].datos.mensajes.map((m) => m.texto),
    ["uno", "dos"],
  );
});

test("validaciones: texto vacío, demasiado largo, JSON roto y acción desconocida", async () => {
  const e = entorno();
  await e.conectar("a", pase("cita-1", "u1", "Ana", "paciente"));
  const cuerpos = [
    JSON.stringify({ accion: "enviar", texto: "   " }),
    JSON.stringify({ accion: "enviar", texto: "x".repeat(1001) }),
    "{roto",
    JSON.stringify({ accion: "bailar" }),
  ];
  for (const body of cuerpos) assert.equal((await procesar(e.ev("enviar", "a", { body }), e.ctx)).statusCode, 400);
  assert.equal(e.mensajes.length, 0);
  assert.equal(e.enviados.filter((x) => x.datos.tipo === "error").length, 4);
});

test("una conexión que ya no existe (Gone) se limpia sola al repartir", async () => {
  const e = entorno();
  await e.conectar("a", pase("cita-1", "u1", "u1", "paciente"));
  await e.conectar("b", pase("cita-1", "u2", "u2", "paciente"));
  e.caidas.add("b");
  await procesar(e.ev("enviar", "a", { body: JSON.stringify({ accion: "enviar", texto: "hola" }) }), e.ctx);
  assert.ok(!e.conexiones.has("b"));
});

test("$disconnect borra la conexión; una sesión caducada no puede enviar", async () => {
  const e = entorno();
  await e.conectar("a", pase("cita-1", "u1", "Ana", "paciente"));
  await procesar(e.ev("$disconnect", "a"), e.ctx);
  assert.ok(!e.conexiones.has("a"));
  e.conexiones.set("v", { connectionId: "v", citaId: "cita-1", usuarioId: "u", nombre: "n", rol: "paciente", expira_en: 1 });
  const r = await procesar(e.ev("enviar", "v", { body: JSON.stringify({ accion: "enviar", texto: "hola" }) }), e.ctx);
  assert.equal(r.statusCode, 403);
});

test("DynamoDB: conexionesDeCita usa el índice por_cita; un choque de milisegundo se reintenta", async () => {
  const dynamo = mockClient(DynamoDBClient);
  const almacen = crearAlmacenDynamo(new DynamoDBClient({}), { tablaConexiones: "conx", tablaMensajes: "msjs" });
  dynamo.on(QueryCommand).resolves({ Items: [] });
  await almacen.conexionesDeCita("cita-1");
  const q = dynamo.commandCalls(QueryCommand)[0].args[0].input;
  assert.equal(q.IndexName, "por_cita");
  assert.equal(q.ExpressionAttributeValues[":c"].S, "cita-1");

  dynamo.reset();
  dynamo
    .on(PutItemCommand)
    .rejectsOnce(new ConditionalCheckFailedException({ message: "existe", $metadata: {} }))
    .resolves({});
  const m = await almacen.guardarMensaje({ citaId: "cita-1", autorId: "u1", autor: "Ana", rol: "paciente", texto: "hola" });
  const [p1, p2] = dynamo.commandCalls(PutItemCommand).map((c) => c.args[0].input);
  assert.equal(p1.ConditionExpression, "attribute_not_exists(enviado_en)");
  assert.equal(Number(p2.Item.enviado_en.N), Number(p1.Item.enviado_en.N) + 1);
  assert.equal(m.texto, "hola");
  assert.equal(m.citaId, undefined);
  dynamo.restore();
});

test("el pase del backend y el de la Lambda son el mismo archivo", () => {
  assert.equal(
    readFileSync(new URL("../chat/ticket.mjs", import.meta.url), "utf8"),
    readFileSync(new URL("../../backend/src/ticket-chat.js", import.meta.url), "utf8"),
  );
});

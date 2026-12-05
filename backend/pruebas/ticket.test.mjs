import assert from "node:assert/strict";
import { test } from "node:test";
import { firmarTicket, verificarTicket } from "../src/ticket-chat.js";

const S = "una-clave-secreta-de-prueba-de-al-menos-32-caracteres";
const datos = { cita: "c-1", usuario: "u-1", nombre: "Ana", rol: "paciente" };

test("un pase válido se verifica y devuelve los datos", () => {
  const r = verificarTicket(firmarTicket(datos, S, 5), S);
  assert.equal(r.cita, "c-1");
  assert.equal(r.rol, "paciente");
});

test("cambiar un carácter de los datos invalida la firma", () => {
  const [c, f] = firmarTicket(datos, S, 5).split(".");
  const falso = Buffer.from(JSON.stringify({ ...datos, cita: "otra-cita", exp: 9999999999 })).toString("base64url");
  assert.equal(verificarTicket(`${falso}.${f}`, S), null);
  assert.equal(verificarTicket(`${c}.${f.slice(0, -1)}x`, S), null);
});

test("con otra clave secreta no vale", () => {
  assert.equal(verificarTicket(firmarTicket(datos, S, 5), "otra-clave-distinta-xxxxxxxxxxxxxxxxxx"), null);
});

test("un pase caducado no vale", () => {
  assert.equal(verificarTicket(firmarTicket(datos, S, -1), S), null);
});

test("basura no rompe nada", () => {
  for (const x of [undefined, null, "", "a.b", "....", "x".repeat(5000), 42]) assert.equal(verificarTicket(x, S), null);
});

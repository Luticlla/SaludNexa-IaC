import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { firmaValida } from "../src/firma-webhook.js";

const secreto = "clave-de-prueba";
const datos = { requestId: "abc-123", dataId: "999", secreto };
const v1 = createHmac("sha256", secreto).update("id:999;request-id:abc-123;ts:1700000000;").digest("hex");
const firma = `ts=1700000000,v1=${v1}`;

test("acepta una firma correcta de Mercado Pago", () => {
  assert.equal(firmaValida({ ...datos, firma }), true);
});

test("rechaza si cambia el pago, la clave o falta la firma", () => {
  assert.equal(firmaValida({ ...datos, firma, dataId: "1000" }), false);
  assert.equal(firmaValida({ ...datos, firma, secreto: "otra" }), false);
  assert.equal(firmaValida({ ...datos, firma: undefined }), false);
  assert.equal(firmaValida({ ...datos, firma: "basura" }), false);
});
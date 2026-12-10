// Prueba la validación del JWT de Cognito sin tocar AWS: firma tokens con una clave propia
// y la carga en la caché del verificador en lugar de descargar el JWKS. No necesita la base.
import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";

const GRUPO = "us-east-1_PRUEBA123";
const CLIENTE = "clienteweb1234567890";

// Deben existir antes de importar el código: la configuración se lee al cargar.
Object.assign(process.env, {
  MODO_AUTENTICACION: "cognito",
  COGNITO_USER_POOL_ID: GRUPO,
  COGNITO_CLIENT_ID: CLIENTE,
  BD_CONTRASENA: process.env.BD_CONTRASENA || "sin-base-de-datos",
});

const { identidad, verificadorCognito } = await import("../src/autenticacion.js");

const KID = "clave-de-prueba";
const clave = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otraClave = generateKeyPairSync("rsa", { modulusLength: 2048 });
verificadorCognito.cacheJwks({
  keys: [{ ...clave.publicKey.export({ format: "jwk" }), kid: KID, alg: "RS256", use: "sig" }],
});

const b64 = (objeto) => Buffer.from(JSON.stringify(objeto)).toString("base64url");

function firmarToken(cambios = {}, privada = clave.privateKey) {
  const ahora = Math.floor(Date.now() / 1000);
  const contenido = `${b64({ alg: "RS256", kid: KID })}.${b64({
    sub: "3f1c2a7e-0000-4000-8000-000000000001",
    iss: `https://cognito-idp.us-east-1.amazonaws.com/${GRUPO}`,
    client_id: CLIENTE,
    token_use: "access",
    iat: ahora,
    exp: ahora + 3600,
    ...cambios,
  })}`;
  const firma = createSign("RSA-SHA256").update(contenido).sign(privada, "base64url");
  return `${contenido}.${firma}`;
}

async function probar(token) {
  const req = { get: (cabecera) => (cabecera === "authorization" ? `Bearer ${token}` : undefined) };
  let siguienteLlamado = false;
  await identidad(req, null, () => {
    siguienteLlamado = true;
  });
  return { req, siguienteLlamado };
}

const rechaza401 = (promesa) => assert.rejects(promesa, (e) => e.estado === 401);

test("token válido → deja pasar y guarda el sub de Cognito", async () => {
  const { req, siguienteLlamado } = await probar(firmarToken());
  assert.equal(req.sub, "3f1c2a7e-0000-4000-8000-000000000001");
  assert.ok(siguienteLlamado);
});

test("token vencido → 401", async () => {
  const hace2h = Math.floor(Date.now() / 1000) - 7200;
  await rechaza401(probar(firmarToken({ iat: hace2h, exp: hace2h + 3600 })));
});

test("firma inválida → 401", async () => {
  await rechaza401(probar(firmarToken({}, otraClave.privateKey)));
});

test("token de otro cliente → 401", async () => {
  await rechaza401(probar(firmarToken({ client_id: "otrocliente000000000" })));
});

test("token de otro grupo de usuarios → 401", async () => {
  await rechaza401(probar(firmarToken({ iss: "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_OTRO00000" })));
});

test("id token en lugar de access token → 401", async () => {
  await rechaza401(probar(firmarToken({ token_use: "id" })));
});

test("texto que no es un JWT → 401", async () => {
  await rechaza401(probar("no-es-un-jwt"));
});

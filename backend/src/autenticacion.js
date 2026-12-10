import { CognitoJwtVerifier } from "aws-jwt-verify";
import { FetchError, JwksValidationError } from "aws-jwt-verify/error";
import { COGNITO_CLIENT_ID, COGNITO_USER_POOL_ID, MODO_AUTENTICACION } from "./configuracion.js";
import { consultarUna } from "./bd.js";
import { ErrorHttp } from "./errores.js";
import { log } from "./registro.js";

const LARGO_MAXIMO_COGNITO_SUB = 64;

// Comprueba la firma con las claves públicas (JWKS) del grupo de usuarios, el emisor, el vencimiento,
// que sea un access token y que venga del cliente web. Las claves se descargan una vez y quedan en caché.
export const verificadorCognito =
  MODO_AUTENTICACION === "cognito"
    ? CognitoJwtVerifier.create({
        userPoolId: COGNITO_USER_POOL_ID,
        tokenUse: "access",
        clientId: COGNITO_CLIENT_ID,
      })
    : null;

export async function identidad(req, _res, siguiente) {
  const [esquema, token, ...resto] = (req.get("authorization") ?? "").trim().split(/\s+/);
  if (esquema?.toLowerCase() !== "bearer" || !token || resto.length > 0) {
    throw new ErrorHttp(401, "Falta el token de autenticación");
  }
  if (MODO_AUTENTICACION === "local") {
    if (token.length > LARGO_MAXIMO_COGNITO_SUB) throw new ErrorHttp(401, "Token inválido");
    req.sub = token;
    return siguiente();
  }

  let datos;
  try {
    datos = await verificadorCognito.verify(token);
  } catch (error) {
    // Si no se pudieron descargar las claves de Cognito, el problema es nuestro y no del token.
    if (error instanceof FetchError || error instanceof JwksValidationError) {
      log("error", "No se pudieron obtener las claves públicas de Cognito", { detalle: error.message });
      throw new ErrorHttp(503, "No se pudo verificar el token, intenta de nuevo");
    }
    throw new ErrorHttp(401, "Token inválido o vencido");
  }
  req.sub = datos.sub;
  siguiente();
}

export async function usuarioActual(req, _res, siguiente) {
  const usuario = await consultarUna(
    "SELECT id, nombres, correo, telefono, rol FROM usuarios WHERE cognito_sub = $1",
    [req.sub],
  );
  if (!usuario) {
    throw new ErrorHttp(403, "Todavía no tienes perfil. Crea uno con POST /usuarios");
  }
  req.usuario = usuario;
  siguiente();
}

export const autenticado = [identidad, usuarioActual];

export function requerirRol(...rolesPermitidos) {
  return [
    ...autenticado,
    (req, _res, siguiente) => {
      if (!rolesPermitidos.includes(req.usuario.rol)) {
        throw new ErrorHttp(403, "Tu rol no tiene permiso para esto");
      }
      siguiente();
    },
  ];
}

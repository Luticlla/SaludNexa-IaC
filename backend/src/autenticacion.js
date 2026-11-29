import { MODO_AUTENTICACION } from "./configuracion.js";
import { consultarUna } from "./bd.js";
import { ErrorHttp } from "./errores.js";

const LARGO_MAXIMO_COGNITO_SUB = 64;

export function identidad(req, _res, siguiente) {
  const [esquema, token, ...resto] = (req.get("authorization") ?? "").trim().split(/\s+/);
  if (esquema?.toLowerCase() !== "bearer" || !token || resto.length > 0) {
    throw new ErrorHttp(401, "Falta el token de autenticación");
  }
  if (MODO_AUTENTICACION === "local") {
    if (token.length > LARGO_MAXIMO_COGNITO_SUB) throw new ErrorHttp(401, "Token inválido");
    req.sub = token;
    return siguiente();
  }
  throw new ErrorHttp(501, "Validación de JWT de Cognito pendiente");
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

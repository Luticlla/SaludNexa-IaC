import { AuthenticationDetails, CognitoUser, CognitoUserPool } from "amazon-cognito-identity-js";

const GRUPO_ID = import.meta.env.VITE_COGNITO_USER_POOL_ID;
const CLIENTE_ID = import.meta.env.VITE_COGNITO_CLIENT_ID;

// Sin los ids de Cognito (ENTORNO=local) se entra con los usuarios demo, como antes.
export const USA_COGNITO = Boolean(GRUPO_ID && CLIENTE_ID);

const grupo = USA_COGNITO ? new CognitoUserPool({ UserPoolId: GRUPO_ID, ClientId: CLIENTE_ID }) : null;

const usuarioCognito = (correo) => new CognitoUser({ Username: correo.trim().toLowerCase(), Pool: grupo });

const MENSAJES = {
  NotAuthorizedException: "Correo o contraseña incorrectos",
  UserNotConfirmedException: "Tu correo todavía no está verificado",
  TooManyRequestsException: "Demasiados intentos, espera un momento",
  NetworkError: "No se pudo conectar con Cognito, revisa tu conexión",
  LimitExceededException: "Demasiados intentos, espera unos minutos",
};

// Traduce los códigos de error de Cognito a mensajes para el usuario.
export function mensajeCognito(error) {
  return MENSAJES[error?.code] ?? error?.message ?? "No se pudo conectar con Cognito";
}

// Inicia sesión con SRP (la contraseña nunca viaja) y devuelve el access token.
export function iniciarSesion(correo, clave) {
  const usuario = usuarioCognito(correo);
  const datos = new AuthenticationDetails({ Username: usuario.getUsername(), Password: clave });
  return new Promise((resolver, rechazar) => {
    usuario.authenticateUser(datos, {
      onSuccess: (sesion) => resolver(sesion.getAccessToken().getJwtToken()),
      onFailure: rechazar,
      newPasswordRequired: () => rechazar({ message: "Debes cambiar tu contraseña temporal; pide ayuda al administrador" }),
    });
  });
}

// La librería guarda los tokens en localStorage: al recargar la página se recupera la sesión.
export function tokenGuardado() {
  const usuario = grupo?.getCurrentUser();
  if (!usuario) return Promise.resolve(null);
  return new Promise((resolver) => {
    usuario.getSession((error, sesion) => resolver(error || !sesion?.isValid() ? null : sesion.getAccessToken().getJwtToken()));
  });
}

export function cerrarSesion() {
  grupo?.getCurrentUser()?.signOut();
}

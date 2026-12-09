import { AuthenticationDetails, CognitoUser, CognitoUserAttribute, CognitoUserPool } from "amazon-cognito-identity-js";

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
  UsernameExistsException: "Ya existe una cuenta con ese correo",
  InvalidPasswordException: "La contraseña necesita al menos 10 caracteres, una mayúscula, una minúscula y un número",
  CodeMismatchException: "El código no es correcto",
  ExpiredCodeException: "El código venció, pide uno nuevo",
};

// Cognito responde con callbacks (error, resultado): esto los convierte en promesas.
const promesa = (llamar) =>
  new Promise((resolver, rechazar) => llamar((error, resultado) => (error ? rechazar(error) : resolver(resultado))));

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

// Crea la cuenta en Cognito; Cognito envía un código al correo para verificarlo.
export function registrarse(correo, clave) {
  const email = correo.trim().toLowerCase();
  return promesa((cb) => grupo.signUp(email, clave, [new CognitoUserAttribute({ Name: "email", Value: email })], null, cb));
}

export function confirmarRegistro(correo, codigo) {
  return promesa((cb) => usuarioCognito(correo).confirmRegistration(codigo.trim(), true, cb));
}

export function reenviarCodigo(correo) {
  return promesa((cb) => usuarioCognito(correo).resendConfirmationCode(cb));
}

// Cognito envía un código al correo verificado para elegir una contraseña nueva.
export function olvideClave(correo) {
  return new Promise((resolver, rechazar) => {
    usuarioCognito(correo).forgotPassword({ onSuccess: resolver, onFailure: rechazar });
  });
}

export function cambiarClaveConCodigo(correo, codigo, nuevaClave) {
  return new Promise((resolver, rechazar) => {
    usuarioCognito(correo).confirmPassword(codigo.trim(), nuevaClave, { onSuccess: resolver, onFailure: rechazar });
  });
}

// Pide tokens nuevos con el refresh token, que dura 1 día. Pasado ese día hay que volver a entrar.
export async function renovarToken() {
  const usuario = grupo?.getCurrentUser();
  if (!usuario) throw new Error("No hay sesión de Cognito");
  const sesion = await promesa((cb) => usuario.getSession(cb));
  const nueva = await promesa((cb) => usuario.refreshSession(sesion.getRefreshToken(), cb));
  return nueva.getAccessToken().getJwtToken();
}

// Milisegundos que le quedan al token, leídos de su campo exp (solo para programar la renovación).
export function msParaVencer(token) {
  const datos = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  return datos.exp * 1000 - Date.now();
}

export function cerrarSesion() {
  grupo?.getCurrentUser()?.signOut();
}

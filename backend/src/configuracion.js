import { z } from "zod";

z.config(z.locales.es());

const CHAT_SECRETO_LOCAL = "secreto-local-solo-para-desarrollo";

const esquema = z
  .object({
    ENTORNO: z.enum(["local", "dev", "prod"]).default("local"),
    MODO_AUTENTICACION: z.enum(["local", "cognito"]).default("cognito"),
    COGNITO_USER_POOL_ID: z.string().default(""),
    COGNITO_CLIENT_ID: z.string().default(""),
    PUERTO: z.coerce.number().int().min(1).max(65535).default(8000),
    BD_HOST: z.string().min(1).default("localhost"),
    BD_PUERTO: z.coerce.number().int().min(1).max(65535).default(5432),
    BD_NOMBRE: z.string().min(1).default("saludnexa"),
    BD_USUARIO: z.string().min(1).default("saludnexa"),
    BD_CONTRASENA: z.string({ error: "es obligatoria" }).min(1, "es obligatoria"),
    BD_SSL: z.stringbool().default(false),
    MODO_PAGOS: z.enum(["simulado", "mercadopago"]).default("simulado"),
    MP_TOKEN_ACCESO: z.string().default(""),
    MP_SECRETO_WEBHOOK: z.string().default(""),
    MP_CREDENCIALES: z.enum(["prueba", "produccion"]).optional(),
    MP_URL_API: z.url().default("https://api.mercadopago.com"),
    MP_LIMITE_MS: z.coerce.number().int().min(500).max(30000).default(5000),
    PAGO_ESPERA_MIN: z.coerce.number().int().min(1).max(1440).default(10),
    AWS_REGION: z.string().min(1).default("us-east-1"),
    MODO_EVENTOS: z.enum(["log", "sns"]).default("log"),
    SNS_TEMA_EVENTOS_ARN: z.string().default(""),
    MODO_RECORDATORIOS: z.enum(["log", "scheduler"]).default("log"),
    SCHEDULER_GRUPO: z.string().default(""),
    SCHEDULER_ROL_ARN: z.string().default(""),
    RECORDATORIO_HORAS_ANTES: z.coerce.number().int().min(1).max(168).default(24),
    MODO_CHIME: z.enum(["simulado", "chime"]).default("simulado"),
    CHIME_REGION_MEDIOS: z.string().min(1).default("sa-east-1"),
    SALA_ABRE_MIN: z.coerce.number().int().min(0).max(120).default(15),
    SALA_CIERRA_MIN: z.coerce.number().int().min(0).max(240).default(60),
    CHAT_URL: z.string().regex(/^wss?:\/\//, "debe empezar con ws:// o wss://").default("ws://localhost:8081"),
    CHAT_SECRETO: z.string().default(CHAT_SECRETO_LOCAL),
    CHAT_TICKET_MIN: z.coerce.number().int().min(1).max(720).default(120),
  })
  // Con el modo local el token es el propio cognito_sub: fuera de la PC cualquiera podría suplantar a otro.
  .refine((c) => c.MODO_AUTENTICACION !== "local" || c.ENTORNO === "local", {
    message: "MODO_AUTENTICACION=local solo se permite con ENTORNO=local",
    path: ["MODO_AUTENTICACION"],
  })
  // Sin estos ids no se puede comprobar de qué grupo de usuarios y de qué cliente viene el token.
  .refine((c) => c.MODO_AUTENTICACION !== "cognito" || (c.COGNITO_USER_POOL_ID && c.COGNITO_CLIENT_ID), {
    message: "MODO_AUTENTICACION=cognito necesita COGNITO_USER_POOL_ID y COGNITO_CLIENT_ID",
    path: ["MODO_AUTENTICACION"],
  })
  .refine((c) => c.MODO_PAGOS !== "simulado" || c.ENTORNO !== "prod", {
    message: "MODO_PAGOS=simulado está prohibido con ENTORNO=prod",
    path: ["MODO_PAGOS"],
  })
  .refine((c) => c.MODO_PAGOS !== "mercadopago" || c.MP_TOKEN_ACCESO, {
    message: "es obligatorio con MODO_PAGOS=mercadopago",
    path: ["MP_TOKEN_ACCESO"],
  })
  // El prefijo del token no distingue prueba de producción (APP_USR- sirve para ambas): se declara a mano.
  .refine(
    (c) =>
      c.MODO_PAGOS !== "mercadopago" ||
      c.MP_CREDENCIALES === (c.ENTORNO === "prod" ? "produccion" : "prueba"),
    {
      message: "usa MP_CREDENCIALES=produccion solo con ENTORNO=prod y prueba en los demás entornos",
      path: ["MP_CREDENCIALES"],
    },
  )
  .refine((c) => !(c.MP_TOKEN_ACCESO.startsWith("TEST-") && c.MP_CREDENCIALES === "produccion"), {
    message: "un token TEST- es de prueba, no de producción",
    path: ["MP_CREDENCIALES"],
  })
  .refine((c) => c.MODO_EVENTOS !== "sns" || c.SNS_TEMA_EVENTOS_ARN, {
    message: "es obligatorio con MODO_EVENTOS=sns",
    path: ["SNS_TEMA_EVENTOS_ARN"],
  })
  .refine(
    (c) => c.MODO_RECORDATORIOS !== "scheduler" || (c.SCHEDULER_GRUPO && c.SCHEDULER_ROL_ARN && c.SNS_TEMA_EVENTOS_ARN),
    {
      message: "MODO_RECORDATORIOS=scheduler necesita SCHEDULER_GRUPO, SCHEDULER_ROL_ARN y SNS_TEMA_EVENTOS_ARN",
      path: ["MODO_RECORDATORIOS"],
    },
  )
  .refine((c) => c.MODO_CHIME !== "simulado" || c.ENTORNO !== "prod", {
    message: "MODO_CHIME=simulado está prohibido con ENTORNO=prod",
    path: ["MODO_CHIME"],
  })
  // Con la clave local cualquiera podría firmar pases del chat.
  .refine((c) => c.CHAT_SECRETO !== CHAT_SECRETO_LOCAL || c.ENTORNO !== "prod", {
    message: "en ENTORNO=prod debe venir de Secrets Manager",
    path: ["CHAT_SECRETO"],
  })
  .refine((c) => c.CHAT_SECRETO === CHAT_SECRETO_LOCAL || c.CHAT_SECRETO.length >= 32, {
    message: "usa al menos 32 caracteres aleatorios",
    path: ["CHAT_SECRETO"],
  });

const resultado = esquema.safeParse(process.env);
if (!resultado.success) {
  const errores = resultado.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  throw new Error(`Configuración inválida:\n- ${errores.join("\n- ")}`);
}
const c = resultado.data;

export const ENTORNO = c.ENTORNO;
export const MODO_AUTENTICACION = c.MODO_AUTENTICACION;
export const COGNITO_USER_POOL_ID = c.COGNITO_USER_POOL_ID;
export const COGNITO_CLIENT_ID = c.COGNITO_CLIENT_ID;
export const PUERTO = c.PUERTO;

export const BD = {
  host: c.BD_HOST,
  port: c.BD_PUERTO,
  database: c.BD_NOMBRE,
  user: c.BD_USUARIO,
  password: c.BD_CONTRASENA,
};
export const BD_SSL = c.BD_SSL;

export const MODO_PAGOS = c.MODO_PAGOS;
export const MP_TOKEN_ACCESO = c.MP_TOKEN_ACCESO;
export const MP_SECRETO_WEBHOOK = c.MP_SECRETO_WEBHOOK;
export const MP_URL_API = c.MP_URL_API;
export const MP_LIMITE_MS = c.MP_LIMITE_MS;
export const PAGO_ESPERA_MIN = c.PAGO_ESPERA_MIN;

export const AWS_REGION = c.AWS_REGION;
export const MODO_EVENTOS = c.MODO_EVENTOS;
export const SNS_TEMA_EVENTOS_ARN = c.SNS_TEMA_EVENTOS_ARN;
export const MODO_RECORDATORIOS = c.MODO_RECORDATORIOS;
export const SCHEDULER_GRUPO = c.SCHEDULER_GRUPO;
export const SCHEDULER_ROL_ARN = c.SCHEDULER_ROL_ARN;
export const RECORDATORIO_HORAS_ANTES = c.RECORDATORIO_HORAS_ANTES;
export const MODO_CHIME = c.MODO_CHIME;
export const CHIME_REGION_MEDIOS = c.CHIME_REGION_MEDIOS;
export const SALA_ABRE_MIN = c.SALA_ABRE_MIN;
export const SALA_CIERRA_MIN = c.SALA_CIERRA_MIN;
export const CHAT_URL = c.CHAT_URL;
export const CHAT_SECRETO = c.CHAT_SECRETO;
export const CHAT_TICKET_MIN = c.CHAT_TICKET_MIN;

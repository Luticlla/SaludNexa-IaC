import { z } from "zod";

z.config(z.locales.es());

const esquema = z
  .object({
    ENTORNO: z.enum(["local", "dev", "prod"]).default("local"),
    MODO_AUTENTICACION: z.enum(["local", "cognito"]).default("cognito"),
    PUERTO: z.coerce.number().int().min(1).max(65535).default(8000),
    BD_HOST: z.string().min(1).default("localhost"),
    BD_PUERTO: z.coerce.number().int().min(1).max(65535).default(5432),
    BD_NOMBRE: z.string().min(1).default("saludnexa"),
    BD_USUARIO: z.string().min(1).default("saludnexa"),
    BD_CONTRASENA: z.string({ error: "es obligatoria" }).min(1, "es obligatoria"),
    BD_SSL: z.stringbool().default(false),
    MODO_PAGOS: z.enum(["simulado", "mercadopago"]).default("simulado"),
    MP_TOKEN_ACCESO: z.string().default(""),
    MP_CREDENCIALES: z.enum(["prueba", "produccion"]).optional(),
    MP_URL_API: z.url().default("https://api.mercadopago.com"),
    MP_LIMITE_MS: z.coerce.number().int().min(500).max(30000).default(5000),
    PAGO_ESPERA_MIN: z.coerce.number().int().min(1).max(1440).default(10),
  })
  // Con el modo local el token es el propio cognito_sub: fuera de la PC cualquiera podría suplantar a otro.
  .refine((c) => c.MODO_AUTENTICACION !== "local" || c.ENTORNO === "local", {
    message: "MODO_AUTENTICACION=local solo se permite con ENTORNO=local",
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
  });

const resultado = esquema.safeParse(process.env);
if (!resultado.success) {
  const errores = resultado.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  throw new Error(`Configuración inválida:\n- ${errores.join("\n- ")}`);
}
const c = resultado.data;

export const ENTORNO = c.ENTORNO;
export const MODO_AUTENTICACION = c.MODO_AUTENTICACION;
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
export const MP_URL_API = c.MP_URL_API;
export const MP_LIMITE_MS = c.MP_LIMITE_MS;
export const PAGO_ESPERA_MIN = c.PAGO_ESPERA_MIN;

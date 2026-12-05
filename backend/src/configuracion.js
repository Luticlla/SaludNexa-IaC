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
  })
  // Con el modo local el token es el propio cognito_sub: fuera de la PC cualquiera podría suplantar a otro.
  .refine((c) => c.MODO_AUTENTICACION !== "local" || c.ENTORNO === "local", {
    message: "MODO_AUTENTICACION=local solo se permite con ENTORNO=local",
    path: ["MODO_AUTENTICACION"],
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

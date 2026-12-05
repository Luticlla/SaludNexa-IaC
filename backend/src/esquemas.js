import { z } from "zod";
import { ErrorHttp } from "./errores.js";

z.config(z.locales.es());

export function validar(esquema, datos) {
  const resultado = esquema.safeParse(datos);
  if (!resultado.success) {
    const detalles = resultado.error.issues.map((i) => ({
      campo: i.path.join("."),
      mensaje: i.message,
    }));
    throw new ErrorHttp(422, "Los datos enviados no son válidos", detalles);
  }
  return resultado.data;
}

// Perú está en UTC-5 todo el año: no tiene horario de verano.
const ZONA_PERU = "-05:00";
const FORMATO_FECHA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;

function fechaValida(texto) {
  const [a, m, d] = texto.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

export function aFechaPeru(texto) {
  const tieneZona = /(Z|[+-]\d{2}:\d{2})$/.test(texto);
  const fecha = new Date(tieneZona ? texto : texto + ZONA_PERU);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

export function rangoDelDiaPeru(fechaTexto) {
  const inicio = new Date(`${fechaTexto}T00:00:00${ZONA_PERU}`);
  const fin = new Date(inicio.getTime() + 24 * 60 * 60 * 1000);
  return { inicio, fin };
}

export const idUuid = z.guid("El identificador no es válido");

const fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD")
  .refine(fechaValida, "Esa fecha no existe en el calendario");

export const consultaFecha = z.object({ fecha });
export const consultaFechaOpcional = z.object({ fecha: fecha.optional() });

export const usuarioCrear = z.object({
  nombres: z.string().trim().min(2).max(120),
  correo: z.string().trim().toLowerCase().max(120).pipe(z.email("Correo inválido")),
  telefono: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{7,14}$/, "Usa el formato internacional, por ejemplo +51987654321")
    .nullish(),
});

export const busquedaMedicos = z.object({
  especialidad_id: z.coerce.number().int().positive().optional(),
  region_id: z.coerce.number().int().positive().optional(),
  limite: z.coerce.number().int().min(1).max(100).default(20),
  desde: z.coerce.number().int().min(0).default(0),
});

export const citaCrear = z.object({
  medico_id: z.guid("El medico_id no es válido"),
  inicio: z
    .string()
    .regex(FORMATO_FECHA_HORA, "Usa el formato 2026-11-25T10:00:00-05:00")
    .refine((t) => fechaValida(t.slice(0, 10)) && aFechaPeru(t) !== null, "Fecha u hora inexistente"),
  duracion_min: z.number().int().min(10).max(120).default(30),
  motivo: z.string().trim().max(500).nullish(),
  modalidad: z.enum(["virtual", "presencial"]).default("virtual"),
});

// Sin monto a propósito: lo pone el servidor desde la tarifa, para que nadie pague S/ 1 por una consulta.
export const pagoCrear = z.object({
  cita_id: z.guid("El cita_id no es válido"),
  token: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, "El token de pago no es válido"),
  payment_method_id: z.string().regex(/^[a-z0-9_]{2,30}$/, "El método de pago no es válido"),
  installments: z.number().int().min(1).max(12).default(1),
});

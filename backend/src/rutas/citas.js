import { Router } from "express";
import { requerirRol } from "../autenticacion.js";
import { consultar, consultarUna } from "../bd.js";
import { ErrorHttp } from "../errores.js";
import { publicarEventoSeguro } from "../eventos.js";
import { log } from "../registro.js";
import { aFechaPeru, citaCrear, consultaFechaOpcional, idUuid, rangoDelDiaPeru, validar } from "../esquemas.js";

export const rutasCitas = Router();

const HORARIO_OCUPADO = new Set(["23505", "23P01"]);

const SELECT_CITA = `
  SELECT c.id, c.paciente_id, p.nombres AS paciente_nombre,
         c.medico_id, m.nombres AS medico_nombre,
         c.inicio, c.fin, c.motivo, c.modalidad, c.estado,
         md.tarifa::float8 AS tarifa, pg.estado AS pago_estado
  FROM citas c
  JOIN usuarios p ON p.id = c.paciente_id
  JOIN usuarios m ON m.id = c.medico_id
  JOIN medicos md ON md.usuario_id = c.medico_id
  LEFT JOIN pagos pg ON pg.cita_id = c.id`;

async function buscarCita(id) {
  const cita = await consultarUna(`${SELECT_CITA} WHERE c.id = $1`, [id]);
  if (!cita) throw new ErrorHttp(404, "La cita no existe");
  return cita;
}

// El cambio de estado va en un solo UPDATE condicionado para que dos peticiones simultáneas no se pisen.
async function cambiarEstado(id, usuario, { desde, hacia, columnasDueno, accion }) {
  const dueno = columnasDueno.map((c) => `${c} = $2`).join(" OR ");
  const cambiada = await consultarUna(
    `UPDATE citas SET estado = $3 WHERE id = $1 AND (${dueno}) AND estado = ANY($4) RETURNING id`,
    [id, usuario.id, hacia, desde],
  );
  if (cambiada) return buscarCita(id);

  const cita = await buscarCita(id);
  if (!columnasDueno.some((c) => cita[c] === usuario.id)) throw new ErrorHttp(403, "Esta cita no es tuya");
  throw new ErrorHttp(409, `No se puede ${accion} una cita ${cita.estado}`);
}

rutasCitas.post("/citas", requerirRol("paciente"), async (req, res) => {
  const datos = validar(citaCrear, req.body);
  const inicio = aFechaPeru(datos.inicio);
  if (inicio <= new Date()) {
    throw new ErrorHttp(422, "La cita debe ser en el futuro");
  }
  const fin = new Date(inicio.getTime() + datos.duracion_min * 60 * 1000);

  const medico = await consultarUna("SELECT 1 FROM medicos WHERE usuario_id = $1", [datos.medico_id]);
  if (!medico) throw new ErrorHttp(404, "El médico no existe");

  let nueva;
  try {
    nueva = await consultarUna(
      `INSERT INTO citas (paciente_id, medico_id, inicio, fin, motivo, modalidad)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [req.usuario.id, datos.medico_id, inicio, fin, datos.motivo ?? null, datos.modalidad],
    );
  } catch (error) {
    if (HORARIO_OCUPADO.has(error.code)) throw new ErrorHttp(409, "Ese horario ya no está disponible");
    throw error;
  }
  res.status(201).json(await buscarCita(nueva.id));
});

rutasCitas.get("/citas", requerirRol("paciente", "medico"), async (req, res) => {
  const { fecha } = validar(consultaFechaOpcional, req.query);
  const columna = req.usuario.rol === "paciente" ? "c.paciente_id" : "c.medico_id";
  const { inicio, fin } = fecha ? rangoDelDiaPeru(fecha) : { inicio: null, fin: null };
  res.json(
    await consultar(
      `${SELECT_CITA}
       WHERE ${columna} = $1
         AND ($2::timestamptz IS NULL OR c.inicio >= $2)
         AND ($3::timestamptz IS NULL OR c.inicio < $3)
       ORDER BY c.inicio`,
      [req.usuario.id, inicio, fin],
    ),
  );
});

// No hay ruta para confirmar: una cita solo se confirma cuando se aprueba su pago (rutas/pagos.js).
rutasCitas.post("/citas/:id/cancelar", requerirRol("paciente", "medico"), async (req, res) => {
  const id = validar(idUuid, req.params.id);
  const cita = await cambiarEstado(id, req.usuario, {
    desde: ["pendiente", "confirmada"],
    hacia: "cancelada",
    columnasDueno: ["paciente_id", "medico_id"],
    accion: "cancelar",
  });
  if (cita.pago_estado === "pagado") log("error", "reembolso_pendiente", { cita_id: id });
  await publicarEventoSeguro("cita.cancelada", { cita_id: id, cancelada_por: req.usuario.id });
  res.json(cita);
});

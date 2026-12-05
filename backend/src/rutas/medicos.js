import { Router } from "express";
import { autenticado } from "../autenticacion.js";
import { consultar } from "../bd.js";
import { busquedaMedicos, consultaFecha, idUuid, rangoDelDiaPeru, validar } from "../esquemas.js";

export const rutasMedicos = Router();

rutasMedicos.get("/especialidades", autenticado, async (_req, res) => {
  res.json(await consultar("SELECT id, nombre FROM especialidades ORDER BY nombre"));
});

rutasMedicos.get("/regiones", autenticado, async (_req, res) => {
  res.json(await consultar("SELECT id, nombre FROM regiones ORDER BY nombre"));
});

rutasMedicos.get("/medicos", autenticado, async (req, res) => {
  const filtros = validar(busquedaMedicos, req.query);
  res.json(
    await consultar(
      `SELECT m.usuario_id, u.nombres, m.cmp, e.nombre AS especialidad,
              r.nombre AS region, m.tarifa::float8 AS tarifa
       FROM medicos m
       JOIN usuarios u       ON u.id = m.usuario_id
       JOIN especialidades e ON e.id = m.especialidad_id
       JOIN regiones r       ON r.id = m.region_id
       WHERE ($1::int IS NULL OR m.especialidad_id = $1)
         AND ($2::int IS NULL OR m.region_id = $2)
       ORDER BY u.nombres
       LIMIT $3 OFFSET $4`,
      [filtros.especialidad_id ?? null, filtros.region_id ?? null, filtros.limite, filtros.desde],
    ),
  );
});

rutasMedicos.get("/medicos/:id/ocupados", autenticado, async (req, res) => {
  const medicoId = validar(idUuid, req.params.id);
  const { fecha } = validar(consultaFecha, req.query);
  const { inicio, fin } = rangoDelDiaPeru(fecha);
  res.json(
    await consultar(
      `SELECT inicio, fin FROM citas
       WHERE medico_id = $1 AND estado <> 'cancelada'
         AND tstzrange(inicio, fin) && tstzrange($2, $3)
       ORDER BY inicio`,
      [medicoId, inicio, fin],
    ),
  );
});

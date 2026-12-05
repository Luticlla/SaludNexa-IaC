import { Router } from "express";
import { autenticado, identidad } from "../autenticacion.js";
import { consultarUna } from "../bd.js";
import { ErrorHttp } from "../errores.js";
import { usuarioCrear, validar } from "../esquemas.js";

export const rutasUsuarios = Router();

// El rol no se elige: por esta ruta solo se registran pacientes.
rutasUsuarios.post("/usuarios", identidad, async (req, res) => {
  const datos = validar(usuarioCrear, req.body);
  try {
    const usuario = await consultarUna(
      `INSERT INTO usuarios (cognito_sub, nombres, correo, telefono, rol)
       VALUES ($1, $2, $3, $4, 'paciente')
       RETURNING id, nombres, correo, telefono, rol`,
      [req.sub, datos.nombres, datos.correo, datos.telefono ?? null],
    );
    res.status(201).json(usuario);
  } catch (error) {
    if (error.code === "23505") {
      throw new ErrorHttp(409, "Ya existe un perfil con ese usuario o correo");
    }
    throw error;
  }
});

rutasUsuarios.get("/usuarios/yo", autenticado, (req, res) => {
  res.json(req.usuario);
});

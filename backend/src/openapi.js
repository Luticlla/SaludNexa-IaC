const seguridad = [{ bearerAuth: [] }];

const respuestaError = (descripcion) => ({
  description: descripcion,
  content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
});

const errores = {
  401: respuestaError("No se sabe quién eres (falta el token)"),
  403: respuestaError("No tienes permiso (sin perfil, o rol no permitido)"),
  404: respuestaError("No existe lo que pides"),
  409: respuestaError("Choca con algo que ya existe o con el estado actual"),
  422: respuestaError("Los datos enviados no son válidos"),
};

const json = (esquema) => ({ "application/json": { schema: esquema } });
const lista = (ref) => ({ type: "array", items: { $ref: `#/components/schemas/${ref}` } });

const idEnRuta = {
  name: "id",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};
const fechaConsulta = (obligatoria) => ({
  name: "fecha",
  in: "query",
  required: obligatoria,
  description: "Día en formato AAAA-MM-DD (hora de Perú)",
  schema: { type: "string", example: "2026-11-25" },
});

export const openapi = {
  openapi: "3.0.3",
  info: {
    title: "SaludNexa Perú · API",
    version: "0.1.0",
    description:
      "Servicios de citas, usuarios, médicos y pagos. Pulsa **Authorize** y escribe `local-paciente-1` para probar en modo local.",
  },
  servers: [{ url: "/" }],
  tags: [
    { name: "Salud del servicio" },
    { name: "Usuarios" },
    { name: "Médicos y catálogos" },
    { name: "Citas" },
    { name: "Pagos" },
    { name: "Teleconsulta" },
  ],
  paths: {
    "/health": {
      get: {
        tags: ["Salud del servicio"],
        summary: "¿Estás vivo? (lo usa el ALB)",
        responses: { 200: { description: "OK", content: json({ type: "object", example: { estado: "ok" } }) } },
      },
    },
    "/health/db": {
      get: {
        tags: ["Salud del servicio"],
        summary: "¿La base de datos responde?",
        responses: {
          200: { description: "OK", content: json({ type: "object", example: { estado: "ok", base_de_datos: "ok" } }) },
          503: respuestaError("La base de datos no responde"),
        },
      },
    },
    "/usuarios": {
      post: {
        tags: ["Usuarios"],
        summary: "Crea tu perfil de paciente",
        security: seguridad,
        requestBody: { required: true, content: json({ $ref: "#/components/schemas/UsuarioCrear" }) },
        responses: {
          201: { description: "Perfil creado", content: json({ $ref: "#/components/schemas/Usuario" }) },
          401: errores[401],
          409: errores[409],
          422: errores[422],
        },
      },
    },
    "/usuarios/yo": {
      get: {
        tags: ["Usuarios"],
        summary: "Devuelve tu perfil",
        security: seguridad,
        responses: {
          200: { description: "Tu perfil", content: json({ $ref: "#/components/schemas/Usuario" }) },
          401: errores[401],
          403: errores[403],
        },
      },
    },
    "/especialidades": {
      get: {
        tags: ["Médicos y catálogos"],
        summary: "Lista de especialidades",
        security: seguridad,
        responses: { 200: { description: "OK", content: json(lista("Catalogo")) }, 401: errores[401], 403: errores[403] },
      },
    },
    "/regiones": {
      get: {
        tags: ["Médicos y catálogos"],
        summary: "Lista de regiones",
        security: seguridad,
        responses: { 200: { description: "OK", content: json(lista("Catalogo")) }, 401: errores[401], 403: errores[403] },
      },
    },
    "/medicos": {
      get: {
        tags: ["Médicos y catálogos"],
        summary: "Busca médicos por especialidad y región",
        security: seguridad,
        parameters: [
          { name: "especialidad_id", in: "query", schema: { type: "integer" } },
          { name: "region_id", in: "query", schema: { type: "integer" } },
          { name: "limite", in: "query", schema: { type: "integer", default: 20, minimum: 1, maximum: 100 } },
          { name: "desde", in: "query", schema: { type: "integer", default: 0, minimum: 0 } },
        ],
        responses: {
          200: { description: "OK", content: json(lista("Medico")) },
          401: errores[401],
          403: errores[403],
          422: errores[422],
        },
      },
    },
    "/medicos/{id}/ocupados": {
      get: {
        tags: ["Médicos y catálogos"],
        summary: "Horarios ya tomados de un médico en un día",
        security: seguridad,
        parameters: [idEnRuta, fechaConsulta(true)],
        responses: {
          200: { description: "OK", content: json(lista("HorarioOcupado")) },
          401: errores[401],
          403: errores[403],
          422: errores[422],
        },
      },
    },
    "/citas": {
      post: {
        tags: ["Citas"],
        summary: "Reserva una cita (solo pacientes)",
        security: seguridad,
        requestBody: { required: true, content: json({ $ref: "#/components/schemas/CitaCrear" }) },
        responses: {
          201: { description: "Cita reservada (pendiente)", content: json({ $ref: "#/components/schemas/Cita" }) },
          401: errores[401],
          403: errores[403],
          404: errores[404],
          409: errores[409],
          422: errores[422],
        },
      },
      get: {
        tags: ["Citas"],
        summary: "Mis citas (paciente) o mi agenda (médico)",
        security: seguridad,
        parameters: [fechaConsulta(false)],
        responses: {
          200: { description: "OK", content: json(lista("Cita")) },
          401: errores[401],
          403: errores[403],
          422: errores[422],
        },
      },
    },
    "/citas/{id}/cancelar": {
      post: {
        tags: ["Citas"],
        summary: "Cancela una cita (el paciente o el médico de esa cita)",
        security: seguridad,
        parameters: [idEnRuta],
        responses: {
          200: { description: "Cita cancelada", content: json({ $ref: "#/components/schemas/Cita" }) },
          401: errores[401],
          403: errores[403],
          404: errores[404],
          409: errores[409],
          422: errores[422],
        },
      },
    },
    "/pagos": {
      post: {
        tags: ["Pagos"],
        summary: "Paga una cita con un token de Mercado Pago (solo el paciente dueño)",
        description:
          "El monto no se envía: lo calcula el servidor. En modo simulado usa el token sim_aprobado (aprobado), sim_fondos (rechazado), sim_pendiente (en revisión) o sim_caida (la pasarela no responde).",
        security: seguridad,
        requestBody: { required: true, content: json({ $ref: "#/components/schemas/PagoCrear" }) },
        responses: {
          201: { description: "Pago aprobado; la cita queda confirmada", content: json({ $ref: "#/components/schemas/Pago" }) },
          202: { description: "Pago en revisión; verifícalo más tarde", content: json({ $ref: "#/components/schemas/Pago" }) },
          401: errores[401],
          402: respuestaError("La pasarela rechazó el pago"),
          403: errores[403],
          404: errores[404],
          409: errores[409],
          422: errores[422],
          502: respuestaError("Problema de configuración de la pasarela (nuestro)"),
          504: respuestaError("La pasarela no respondió; el pago queda en verificación"),
        },
      },
    },
    "/pagos/{citaId}/verificar": {
      post: {
        tags: ["Pagos"],
        summary: "Consulta a la pasarela cómo quedó un pago que quedó en duda",
        security: seguridad,
        parameters: [{ name: "citaId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: {
          200: {
            description: "Estado actual del pago",
            content: json({
              type: "object",
              properties: {
                estado: { type: "string", enum: ["pendiente", "pagado", "fallido", "reembolsado"] },
                mensaje: { type: "string" },
              },
            }),
          },
          401: errores[401],
          403: errores[403],
          404: errores[404],
          422: errores[422],
          504: respuestaError("No se pudo consultar a la pasarela"),
        },
      },
    },
    "/teleconsulta/{citaId}/unirse": {
      post: {
        tags: ["Teleconsulta"],
        summary: "Entra a la sala de una cita virtual confirmada (paciente o médico de la cita)",
        description:
          "Devuelve la reunión de Chime, el pase de asistente y el pase firmado del chat. La sala abre 15 minutos antes y cierra 60 minutos después de la cita.",
        security: seguridad,
        parameters: [{ name: "citaId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: {
          200: {
            description: "Datos para entrar a la sala",
            content: json({
              type: "object",
              properties: {
                reunion: { type: "object", description: "Objeto Meeting de Chime" },
                asistente: { type: "object", description: "Objeto Attendee de Chime" },
                chat: { type: "object", properties: { url: { type: "string" }, ticket: { type: "string" } } },
              },
            }),
          },
          401: errores[401],
          403: errores[403],
          404: errores[404],
          409: respuestaError("La cita no es virtual, no está confirmada o la sala no está abierta"),
          422: errores[422],
        },
      },
    },
    "/teleconsulta/{citaId}/finalizar": {
      post: {
        tags: ["Teleconsulta"],
        summary: "Cierra la sala y marca la cita como atendida (solo el médico de la cita)",
        security: seguridad,
        parameters: [{ name: "citaId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        responses: {
          200: {
            description: "Cita atendida",
            content: json({
              type: "object",
              properties: { cita_id: { type: "string" }, estado: { type: "string", example: "atendida" } },
            }),
          },
          401: errores[401],
          403: errores[403],
          404: errores[404],
          409: errores[409],
          422: errores[422],
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        description: "En modo local escribe un cognito_sub de prueba, por ejemplo: local-paciente-1",
      },
    },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: { type: "string" },
          detalles: { type: "array", items: { type: "object" } },
        },
      },
      UsuarioCrear: {
        type: "object",
        required: ["nombres", "correo"],
        properties: {
          nombres: { type: "string", minLength: 2, maxLength: 120, example: "Carlos Ruiz" },
          correo: { type: "string", maxLength: 120, format: "email", example: "carlos.ruiz@correo.test" },
          telefono: { type: "string", pattern: "^\\+[1-9]\\d{7,14}$", nullable: true, example: "+51987654321" },
        },
      },
      Usuario: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          nombres: { type: "string" },
          correo: { type: "string" },
          telefono: { type: "string", nullable: true },
          rol: { type: "string", enum: ["paciente", "medico", "gerencia"] },
        },
      },
      Catalogo: {
        type: "object",
        properties: { id: { type: "integer" }, nombre: { type: "string" } },
      },
      Medico: {
        type: "object",
        properties: {
          usuario_id: { type: "string", format: "uuid" },
          nombres: { type: "string" },
          cmp: { type: "string" },
          especialidad: { type: "string" },
          region: { type: "string" },
          tarifa: { type: "number", description: "Soles", example: 120 },
        },
      },
      HorarioOcupado: {
        type: "object",
        properties: {
          inicio: { type: "string", format: "date-time" },
          fin: { type: "string", format: "date-time" },
        },
      },
      CitaCrear: {
        type: "object",
        required: ["medico_id", "inicio"],
        properties: {
          medico_id: { type: "string", format: "uuid" },
          inicio: { type: "string", example: "2026-11-25T10:00:00-05:00" },
          duracion_min: { type: "integer", minimum: 10, maximum: 120, default: 30 },
          motivo: { type: "string", maxLength: 500, nullable: true, example: "Control" },
          modalidad: { type: "string", enum: ["virtual", "presencial"], default: "virtual" },
        },
      },
      Cita: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          paciente_id: { type: "string", format: "uuid" },
          paciente_nombre: { type: "string" },
          medico_id: { type: "string", format: "uuid" },
          medico_nombre: { type: "string" },
          inicio: { type: "string", format: "date-time" },
          fin: { type: "string", format: "date-time" },
          motivo: { type: "string", nullable: true },
          modalidad: { type: "string", enum: ["virtual", "presencial"] },
          estado: { type: "string", enum: ["pendiente", "confirmada", "cancelada", "atendida"] },
          tarifa: { type: "number", example: 120 },
          pago_estado: {
            type: "string",
            nullable: true,
            enum: ["pendiente", "pagado", "fallido", "reembolsado"],
            description: "null si todavía no se intentó pagar",
          },
        },
      },
      PagoCrear: {
        type: "object",
        required: ["cita_id", "token", "payment_method_id"],
        properties: {
          cita_id: { type: "string", format: "uuid" },
          token: { type: "string", example: "sim_aprobado" },
          payment_method_id: { type: "string", example: "visa" },
          installments: { type: "integer", minimum: 1, maximum: 12, default: 1 },
        },
      },
      Pago: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          cita_id: { type: "string", format: "uuid" },
          monto: { type: "number", example: 120 },
          moneda: { type: "string", example: "PEN" },
          estado: { type: "string", enum: ["pagado", "pendiente"] },
          pasarela_pago_id: { type: "string", example: "1234567890" },
          mensaje: { type: "string" },
        },
      },
    },
  },
};

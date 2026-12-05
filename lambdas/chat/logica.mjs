// Lógica del chat sin AWS: la misma corre en la Lambda (DynamoDB y API Gateway) y en el servidor local (memoria).
import { verificarTicket } from "./ticket.mjs";

export const MAX_CARACTERES = 1000;

export async function procesar(evento, { almacen, emisor, secreto }) {
  const { routeKey, connectionId } = evento.requestContext;

  if (routeKey === "$connect") {
    const datos = verificarTicket(evento.queryStringParameters?.ticket, secreto);
    if (!datos) return { statusCode: 401, body: "Pase inválido o caducado" };
    await almacen.guardarConexion({
      connectionId,
      citaId: datos.cita,
      usuarioId: datos.usuario,
      nombre: datos.nombre,
      rol: datos.rol,
      expira_en: datos.exp,
    });
    return { statusCode: 200 };
  }

  if (routeKey === "$disconnect") {
    await almacen.borrarConexion(connectionId);
    return { statusCode: 200 };
  }

  const responder = (datos) => emisor.enviar(connectionId, datos);
  const conexion = await almacen.obtenerConexion(connectionId);
  if (!conexion) return { statusCode: 403 };
  if (conexion.expira_en < Date.now() / 1000) {
    await responder({ tipo: "error", error: "Tu sesión de chat caducó: vuelve a entrar a la consulta" });
    return { statusCode: 403 };
  }

  let cuerpo;
  try {
    cuerpo = JSON.parse(evento.body ?? "{}");
  } catch {
    await responder({ tipo: "error", error: "El mensaje no es un JSON válido" });
    return { statusCode: 400 };
  }

  if (cuerpo.accion === "historial") {
    await responder({ tipo: "historial", mensajes: await almacen.mensajesDeCita(conexion.citaId, 50) });
    return { statusCode: 200 };
  }

  if (cuerpo.accion === "enviar") {
    const texto = typeof cuerpo.texto === "string" ? cuerpo.texto.trim() : "";
    if (!texto || texto.length > MAX_CARACTERES) {
      await responder({ tipo: "error", error: `El mensaje debe tener entre 1 y ${MAX_CARACTERES} caracteres` });
      return { statusCode: 400 };
    }

    // Se guarda antes de repartir: si falla el envío, el mensaje no se pierde.
    const mensaje = await almacen.guardarMensaje({
      citaId: conexion.citaId,
      autorId: conexion.usuarioId,
      autor: conexion.nombre,
      rol: conexion.rol,
      texto,
    });

    for (const otra of await almacen.conexionesDeCita(conexion.citaId)) {
      const entregado = await emisor.enviar(otra.connectionId, { tipo: "mensaje", mensaje });
      if (!entregado) await almacen.borrarConexion(otra.connectionId);
    }
    return { statusCode: 200 };
  }

  await responder({ tipo: "error", error: "Acción desconocida: usa 'enviar' o 'historial'" });
  return { statusCode: 400 };
}

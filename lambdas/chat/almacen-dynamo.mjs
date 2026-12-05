import { randomUUID } from "node:crypto";
import {
  ConditionalCheckFailedException,
  DeleteItemCommand,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
} from "@aws-sdk/client-dynamodb";

const aConexion = (i) => ({
  connectionId: i.connectionId.S,
  citaId: i.citaId.S,
  usuarioId: i.usuarioId.S,
  nombre: i.nombre.S,
  rol: i.rol.S,
  expira_en: Number(i.expira_en.N),
});
const aMensaje = (i) => ({
  id: i.mensajeId.S,
  autorId: i.autorId.S,
  autor: i.autor.S,
  rol: i.rol.S,
  texto: i.texto.S,
  enviado_en: Number(i.enviado_en.N),
});

export function crearAlmacenDynamo(dynamo, { tablaConexiones, tablaMensajes }) {
  return {
    async guardarConexion(c) {
      await dynamo.send(
        new PutItemCommand({
          TableName: tablaConexiones,
          Item: {
            connectionId: { S: c.connectionId },
            citaId: { S: c.citaId },
            usuarioId: { S: c.usuarioId },
            nombre: { S: c.nombre },
            rol: { S: c.rol },
            expira_en: { N: String(c.expira_en) },
          },
        }),
      );
    },

    async borrarConexion(connectionId) {
      await dynamo.send(
        new DeleteItemCommand({ TableName: tablaConexiones, Key: { connectionId: { S: connectionId } } }),
      );
    },

    async obtenerConexion(connectionId) {
      const r = await dynamo.send(
        new GetItemCommand({ TableName: tablaConexiones, Key: { connectionId: { S: connectionId } } }),
      );
      return r.Item ? aConexion(r.Item) : null;
    },

    async conexionesDeCita(citaId) {
      const r = await dynamo.send(
        new QueryCommand({
          TableName: tablaConexiones,
          IndexName: "por_cita",
          KeyConditionExpression: "citaId = :c",
          ExpressionAttributeValues: { ":c": { S: citaId } },
        }),
      );
      return (r.Items ?? []).map(aConexion);
    },

    // La clave es (citaId, enviado_en): si dos mensajes caen en el mismo milisegundo, se reintenta con +1 ms.
    async guardarMensaje(m) {
      const mensaje = { id: randomUUID(), ...m, enviado_en: Date.now() };
      for (let intento = 0; intento < 5; intento++) {
        try {
          await dynamo.send(
            new PutItemCommand({
              TableName: tablaMensajes,
              Item: {
                citaId: { S: m.citaId },
                enviado_en: { N: String(mensaje.enviado_en) },
                mensajeId: { S: mensaje.id },
                autorId: { S: m.autorId },
                autor: { S: m.autor },
                rol: { S: m.rol },
                texto: { S: m.texto },
              },
              ConditionExpression: "attribute_not_exists(enviado_en)",
            }),
          );
          const { citaId, ...publico } = mensaje;
          return publico;
        } catch (error) {
          if (!(error instanceof ConditionalCheckFailedException)) throw error;
          mensaje.enviado_en += 1;
        }
      }
      throw new Error("No se pudo guardar el mensaje (demasiados choques de hora)");
    },

    async mensajesDeCita(citaId, limite) {
      const r = await dynamo.send(
        new QueryCommand({
          TableName: tablaMensajes,
          KeyConditionExpression: "citaId = :c",
          ExpressionAttributeValues: { ":c": { S: citaId } },
          ScanIndexForward: false,
          Limit: limite,
        }),
      );
      return (r.Items ?? []).map(aMensaje).reverse();
    },
  };
}

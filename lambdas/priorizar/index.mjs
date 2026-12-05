import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { calcularPrioridad } from "./reglas.mjs";

const dynamo = new DynamoDBClient({});
const TABLA = process.env.TABLA_PRIORIDAD;
const log = (nivel, mensaje, extra = {}) => console.log(JSON.stringify({ nivel, mensaje, ...extra }));

// Guarda el nivel y las palabras que coincidieron, no el motivo: es un dato clínico.
export async function handler(event) {
  const fallidos = [];
  for (const registro of event.Records) {
    try {
      const { tipo, datos } = JSON.parse(registro.body);
      if (tipo !== "cita.confirmada") continue;

      const p = calcularPrioridad(datos.motivo);
      await dynamo.send(
        new PutItemCommand({
          TableName: TABLA,
          Item: {
            citaId: { S: datos.cita_id },
            nivel: { N: String(p.nivel) },
            etiqueta: { S: p.etiqueta },
            inicio: { S: new Date(datos.inicio).toISOString() },
            calculado_en: { S: new Date().toISOString() },
            // DynamoDB rechaza conjuntos (SS) vacíos.
            ...(p.coincidencias.length > 0 && { coincidencias: { SS: p.coincidencias } }),
          },
        }),
      );
      log("info", "prioridad_guardada", { cita_id: datos.cita_id, nivel: p.nivel });
    } catch (error) {
      log("error", "prioridad_fallida", { messageId: registro.messageId, detalle: error.message });
      fallidos.push({ itemIdentifier: registro.messageId });
    }
  }
  return { batchItemFailures: fallidos };
}

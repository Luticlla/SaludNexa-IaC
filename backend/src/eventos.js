import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { AWS_REGION, MODO_EVENTOS, SNS_TEMA_EVENTOS_ARN } from "./configuracion.js";
import { log } from "./registro.js";

const sns = MODO_EVENTOS === "sns" ? new SNSClient({ region: AWS_REGION }) : null;

// Formato común de todos los eventos: las suscripciones de SNS filtran por "tipo" en el cuerpo.
export function armarMensaje(tipo, datos) {
  return JSON.stringify({ tipo, ocurrido_en: new Date().toISOString(), datos });
}

export async function publicarEvento(tipo, datos) {
  if (MODO_EVENTOS === "log") {
    log("info", "evento", { tipo, cita_id: datos.cita_id });
    return;
  }

  await sns.send(
    new PublishCommand({
      TopicArn: SNS_TEMA_EVENTOS_ARN,
      Message: armarMensaje(tipo, datos),
      MessageAttributes: { tipo: { DataType: "String", StringValue: tipo } },
    }),
  );
}

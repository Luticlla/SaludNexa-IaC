import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";

const ses = new SESv2Client({});
const sns = new SNSClient({});

const REMITENTE = process.env.REMITENTE ?? "";
const ENVIAR_SMS = process.env.ENVIAR_SMS === "true";

// Sin datos personales en los logs: ni correos, ni teléfonos, ni motivos.
const log = (nivel, mensaje, extra = {}) => console.log(JSON.stringify({ nivel, mensaje, ...extra }));

const fechaPeru = (iso) =>
  new Date(iso).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "full", timeStyle: "short" });

export function armarAviso({ tipo, datos }) {
  const cuando = fechaPeru(datos.inicio);
  const con = `${datos.medico.nombres} (${datos.medico.especialidad})`;
  const modo = datos.modalidad === "virtual" ? "videoconsulta" : "consulta presencial";
  switch (tipo) {
    case "cita.confirmada":
      return {
        asunto: "Tu cita en SaludNexa está confirmada",
        texto: `Hola ${datos.paciente.nombres}:\n\nTu ${modo} con ${con} quedó confirmada para el ${cuando}.\n\nSaludNexa Perú`,
        sms: `SaludNexa: cita confirmada con ${datos.medico.nombres} el ${cuando}.`,
      };
    case "cita.cancelada":
      return {
        asunto: "Tu cita en SaludNexa fue cancelada",
        texto: `Hola ${datos.paciente.nombres}:\n\nTu ${modo} con ${con} del ${cuando} fue cancelada.\n\nSaludNexa Perú`,
        sms: `SaludNexa: tu cita del ${cuando} fue cancelada.`,
      };
    case "cita.recordatorio":
      return {
        asunto: "Recordatorio: tu cita en SaludNexa es mañana",
        texto: `Hola ${datos.paciente.nombres}:\n\nTe recordamos tu ${modo} con ${con} el ${cuando}.\n\nSaludNexa Perú`,
        sms: `SaludNexa: recuerda tu cita con ${datos.medico.nombres} el ${cuando}.`,
      };
    default:
      return null;
  }
}

async function procesar(evento) {
  const aviso = armarAviso(evento);
  if (!aviso) {
    // Reintentar un tipo desconocido no lo arreglaría: se ignora en vez de fallar.
    log("info", "tipo_ignorado", { tipo: evento.tipo });
    return;
  }
  const { paciente } = evento.datos;

  if (REMITENTE) {
    await ses.send(
      new SendEmailCommand({
        FromEmailAddress: REMITENTE,
        Destination: { ToAddresses: [paciente.correo] },
        Content: {
          Simple: {
            Subject: { Data: aviso.asunto, Charset: "UTF-8" },
            Body: { Text: { Data: aviso.texto, Charset: "UTF-8" } },
          },
        },
      }),
    );
  } else {
    log("info", "correo_desactivado");
  }

  if (ENVIAR_SMS && /^\+\d{8,15}$/.test(paciente.telefono ?? "")) {
    await sns.send(new PublishCommand({ PhoneNumber: paciente.telefono, Message: aviso.sms }));
  }
  log("info", "aviso_enviado", { tipo: evento.tipo, cita_id: evento.datos.cita_id });
}

// Respuesta parcial por lote: solo los mensajes fallidos vuelven a la cola (y a la DLQ tras los reintentos).
export async function handler(event) {
  const fallidos = [];
  for (const registro of event.Records) {
    try {
      await procesar(JSON.parse(registro.body));
    } catch (error) {
      log("error", "aviso_fallido", { messageId: registro.messageId, detalle: error.message });
      fallidos.push({ itemIdentifier: registro.messageId });
    }
  }
  return { batchItemFailures: fallidos };
}

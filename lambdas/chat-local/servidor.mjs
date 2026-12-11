// Imita API Gateway WebSocket y DynamoDB en la PC con la misma lógica de la Lambda; todo vive en memoria.
// GET /_cortar corta todas las conexiones para probar que la página se reconecta sola.
import { randomUUID } from "node:crypto";
import http from "node:http";
import { WebSocketServer } from "ws";
import { procesar } from "../chat/logica.mjs";

const PUERTO = Number(process.env.PUERTO_CHAT ?? 8081);
// Debe coincidir con el CHAT_SECRETO de la API local.
const SECRETO = process.env.CHAT_SECRETO ?? "secreto-local-solo-para-desarrollo";

const conexiones = new Map();
const mensajes = new Map();
const almacen = {
  guardarConexion: async (c) => void conexiones.set(c.connectionId, c),
  borrarConexion: async (id) => void conexiones.delete(id),
  obtenerConexion: async (id) => conexiones.get(id) ?? null,
  conexionesDeCita: async (citaId) => [...conexiones.values()].filter((c) => c.citaId === citaId),
  guardarMensaje: async ({ citaId, ...m }) => {
    const mensaje = { id: randomUUID(), ...m, enviado_en: Date.now() };
    mensajes.set(citaId, [...(mensajes.get(citaId) ?? []), mensaje]);
    return mensaje;
  },
  mensajesDeCita: async (citaId, limite) => (mensajes.get(citaId) ?? []).slice(-limite),
};

const sockets = new Map();
const emisor = {
  async enviar(connectionId, datos) {
    const s = sockets.get(connectionId);
    if (!s || s.readyState !== s.OPEN) return false;
    s.send(JSON.stringify(datos));
    return true;
  },
};
const ctx = { almacen, emisor, secreto: SECRETO };
const evento = (routeKey, connectionId, extra = {}) => ({ requestContext: { routeKey, connectionId }, ...extra });

const servidor = http.createServer((req, res) => {
  if (req.url === "/_cortar") {
    for (const s of sockets.values()) s.terminate();
    res.end("conexiones cortadas\n");
    return;
  }
  res.writeHead(404).end();
});

const wss = new WebSocketServer({ noServer: true });
servidor.on("upgrade", async (req, socket, head) => {
  const connectionId = randomUUID();
  const ticket = new URL(req.url, "http://x").searchParams.get("ticket");
  const r = await procesar(evento("$connect", connectionId, { queryStringParameters: { ticket } }), ctx);
  if (r.statusCode !== 200) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    sockets.set(connectionId, ws);
    ws.on("message", (datos) =>
      procesar(evento("mensaje", connectionId, { body: datos.toString() }), ctx).catch((e) => console.error(e)),
    );
    ws.on("close", () => {
      sockets.delete(connectionId);
      procesar(evento("$disconnect", connectionId), ctx);
    });
  });
});

servidor.listen(PUERTO, "127.0.0.1", () => console.log(`Chat local escuchando en ws://localhost:${PUERTO}`));

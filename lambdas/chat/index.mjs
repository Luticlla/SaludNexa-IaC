import {
  ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { crearAlmacenDynamo } from "./almacen-dynamo.mjs";
import { procesar } from "./logica.mjs";

const almacen = crearAlmacenDynamo(new DynamoDBClient({}), {
  tablaConexiones: process.env.TABLA_CONEXIONES,
  tablaMensajes: process.env.TABLA_MENSAJES,
});

// Se lee una vez por contenedor de la Lambda y queda en memoria.
const secretos = new SecretsManagerClient({});
let secretoPromesa;
function obtenerSecreto() {
  secretoPromesa ??= secretos
    .send(new GetSecretValueCommand({ SecretId: process.env.CHAT_SECRETO_ARN }))
    .then((r) => r.SecretString);
  return secretoPromesa;
}

const clientes = new Map();
function crearEmisor(evento) {
  const { domainName, stage } = evento.requestContext;
  const endpoint = `https://${domainName}/${stage}`;
  if (!clientes.has(endpoint)) clientes.set(endpoint, new ApiGatewayManagementApiClient({ endpoint }));
  const api = clientes.get(endpoint);
  return {
    async enviar(connectionId, datos) {
      try {
        await api.send(
          new PostToConnectionCommand({ ConnectionId: connectionId, Data: Buffer.from(JSON.stringify(datos)) }),
        );
        return true;
      } catch (error) {
        if (error instanceof GoneException) return false;
        throw error;
      }
    },
  };
}

export async function handler(evento) {
  return procesar(evento, { almacen, emisor: crearEmisor(evento), secreto: await obtenerSecreto() });
}

import { log } from "./registro.js";

export async function publicarEventoSeguro(tipo, datos) {
  log("info", "evento", { tipo, datos });
}

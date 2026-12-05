const ZONA = "America/Lima";

export function hoyPeru() {
  return new Date().toLocaleDateString("en-CA", { timeZone: ZONA });
}

export function inicioISO(fecha, hora) {
  return `${fecha}T${hora}:00-05:00`;
}

export function horariosDelDia() {
  const horas = [];
  for (let h = 9; h < 18; h++) {
    for (const m of [0, 30]) {
      horas.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }
  return horas;
}

export function formatear(iso) {
  return new Date(iso).toLocaleString("es-PE", { timeZone: ZONA, dateStyle: "medium", timeStyle: "short" });
}

export function chocaCon(inicioTexto, minutos, ocupados) {
  const inicio = new Date(inicioTexto).getTime();
  const fin = inicio + minutos * 60 * 1000;
  return ocupados.some((o) => inicio < new Date(o.fin).getTime() && fin > new Date(o.inicio).getTime());
}

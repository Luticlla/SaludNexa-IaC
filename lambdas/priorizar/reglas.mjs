// Orientación para ordenar la agenda, inspirada en el triaje ESI: no es un diagnóstico ni un triaje clínico.
// Gana la primera regla que coincide (de la más urgente a la menos urgente).
export const REGLAS = [
  { nivel: 1, etiqueta: "Resucitación", palabras: ["no respira", "inconsciente", "paro cardiaco", "convulsion"] },
  {
    nivel: 2,
    etiqueta: "Emergencia",
    palabras: [
      "dolor de pecho",
      "dolor toracico",
      "falta de aire",
      "dificultad para respirar",
      "sangrado abundante",
      "desmayo",
    ],
  },
  { nivel: 3, etiqueta: "Urgente", palabras: ["fiebre alta", "vomitos", "dolor intenso", "fractura", "deshidratacion"] },
  { nivel: 4, etiqueta: "Menos urgente", palabras: ["fiebre", "tos", "dolor", "mareo", "herida", "diarrea"] },
];
export const SIN_COINCIDENCIA = { nivel: 5, etiqueta: "No urgente" };

export const normalizar = (texto) =>
  (texto ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

export function calcularPrioridad(motivo) {
  const texto = normalizar(motivo);
  for (const regla of REGLAS) {
    const encontradas = regla.palabras.filter((p) => texto.includes(p));
    if (encontradas.length > 0) return { nivel: regla.nivel, etiqueta: regla.etiqueta, coincidencias: encontradas };
  }
  return { ...SIN_COINCIDENCIA, coincidencias: [] };
}

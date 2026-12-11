import { useState } from "react";

const ESCENARIOS = [
  { id: "sim_aprobado", titulo: "Pago aprobado", detalle: "Como una Visa de prueba con titular APRO" },
  { id: "sim_fondos", titulo: "Rechazado por fondos insuficientes", detalle: "Como titular FUND" },
  { id: "sim_pendiente", titulo: "Pago en revisión", detalle: "Como titular CONT: se resuelve después" },
  { id: "sim_caida", titulo: "La pasarela no responde", detalle: "Simula una caída o un tiempo de espera agotado" },
];

export default function PagoSimulado({ onToken }) {
  const [escenario, setEscenario] = useState(ESCENARIOS[0].id);
  const [enviando, setEnviando] = useState(false);

  async function pagar() {
    setEnviando(true);
    try {
      await onToken({ token: escenario, payment_method_id: "visa", installments: 1 });
    } catch {
      // El error ya se muestra en la ventana de pago.
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div>
      <p className="suave">
        Modo simulado: no se ingresa ninguna tarjeta. Elige qué debe responder la pasarela.
      </p>
      <fieldset className="escenarios">
        <legend>Escenario</legend>
        {ESCENARIOS.map((e) => (
          <label key={e.id} className="opcion">
            <input type="radio" name="escenario" checked={escenario === e.id} onChange={() => setEscenario(e.id)} />
            <span>
              <strong>{e.titulo}</strong>
              <small>{e.detalle}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <button className="boton" disabled={enviando} onClick={pagar}>
        {enviando ? "Procesando..." : "Pagar"}
      </button>
    </div>
  );
}

import { lazy, Suspense, useState } from "react";
import { ErrorApi, pedir } from "../api.js";
import { useSesion } from "../sesion.jsx";
import PagoSimulado from "./PagoSimulado.jsx";

const MODO = import.meta.env.VITE_MODO_PAGOS ?? "simulado";

const PagoMercadoPago = lazy(() => import("./PagoMercadoPago.jsx"));

export default function Pago({ cita, onCerrar, onListo }) {
  const { token, usuario } = useSesion();
  const [error, setError] = useState("");

  async function enviarPago({ token: tokenPago, payment_method_id, installments = 1 }) {
    setError("");
    try {
      const r = await pedir("POST", "/pagos", {
        token,
        cuerpo: { cita_id: cita.id, token: tokenPago, payment_method_id, installments },
      });
      onListo(r.mensaje);
    } catch (e) {
      if (e instanceof ErrorApi && [409, 502, 504].includes(e.estado)) {
        onListo(e.message);
      } else {
        setError(e.message);
        throw e;
      }
    }
  }

  return (
    <div className="fondo-modal" role="dialog" aria-modal="true" aria-label="Pagar cita">
      <div className="modal">
        <h2>Pagar cita</h2>
        <p className="precio">S/ {cita.tarifa.toFixed(2)}</p>

        {error && <p className="error" role="alert">{error}</p>}

        {MODO === "mercadopago" ? (
          <Suspense fallback={<p className="suave">Cargando formulario de pago...</p>}>
            <PagoMercadoPago monto={cita.tarifa} email={usuario.correo} onToken={enviarPago} />
          </Suspense>
        ) : (
          <PagoSimulado onToken={enviarPago} />
        )}

        <div className="acciones">
          <button className="boton secundario" onClick={onCerrar}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

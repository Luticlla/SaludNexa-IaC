import { useEffect, useState } from "react";
import { pedir } from "../api.js";
import { formatear } from "../fechas.js";
import { useSesion } from "../sesion.jsx";
import Pago from "./Pago.jsx";

const ETIQUETA_PAGO = {
  pagado: "Pagado",
  pendiente: "Pago en revisión",
  fallido: "Pago fallido",
  reembolsado: "Reembolsado",
};

export default function MisCitas({ aviso, onAviso, onEntrar }) {
  const { token, usuario } = useSesion();
  const esMedico = usuario.rol === "medico";
  const [citas, setCitas] = useState([]);
  const [fecha, setFecha] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [pagando, setPagando] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vigente = true;
    pedir("GET", `/citas${fecha ? `?fecha=${fecha}` : ""}`, { token })
      .then((datos) => vigente && setCitas(datos))
      .catch((e) => vigente && setError(e.message))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [token, fecha, version]);

  const recargar = () => setVersion((v) => v + 1);

  async function cancelar(cita) {
    setError("");
    try {
      await pedir("POST", `/citas/${cita.id}/cancelar`, { token });
      onAviso("La cita fue cancelada.");
      recargar();
    } catch (e) {
      setError(e.message);
    }
  }

  async function verificarPago(cita) {
    setError("");
    try {
      const r = await pedir("POST", `/pagos/${cita.id}/verificar`, { token });
      onAviso(r.mensaje);
      recargar();
    } catch (e) {
      setError(e.message);
    }
  }

  const puedePagar = (c) => !esMedico && c.estado === "pendiente" && (c.pago_estado === null || c.pago_estado === "fallido");
  const puedeVerificar = (c) => !esMedico && c.estado === "pendiente" && c.pago_estado === "pendiente";
  const puedeCancelar = (c) => ["pendiente", "confirmada"].includes(c.estado);
  // Si la sala aún no abre, la API responde con un mensaje claro.
  const puedeEntrar = (c) => c.estado === "confirmada" && c.modalidad === "virtual";

  return (
    <section>
      <h2>{esMedico ? "Mi agenda" : "Mis citas"}</h2>
      {aviso && <p className="aviso" role="status">{aviso}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="filtros">
        <label>
          Filtrar por día
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
        {fecha && <button className="boton secundario" onClick={() => setFecha("")}>Ver todas</button>}
      </div>

      {cargando ? (
        <p className="suave">Cargando...</p>
      ) : citas.length === 0 ? (
        <p className="suave">No hay citas.</p>
      ) : (
        <ul className="cuadricula">
          {citas.map((c) => (
            <li key={c.id} className="tarjeta" data-estado={c.estado}>
              <h3>{formatear(c.inicio)}</h3>
              <p>{esMedico ? `Paciente: ${c.paciente_nombre}` : `Con ${c.medico_nombre}`}</p>
              <p className="suave">{c.modalidad === "virtual" ? "Videoconsulta" : "Presencial"}{c.motivo ? ` · ${c.motivo}` : ""}</p>
              <p>
                <span className={`insignia ${c.estado}`}>{c.estado}</span>
                {c.pago_estado && <span className={`insignia pago-${c.pago_estado}`}>{ETIQUETA_PAGO[c.pago_estado]}</span>}
              </p>
              <div className="acciones">
                {puedeEntrar(c) && (
                  <button className="boton" onClick={() => onEntrar(c)}>
                    Entrar a la consulta
                  </button>
                )}
                {puedePagar(c) && <button className="boton" onClick={() => setPagando(c)}>Pagar S/ {c.tarifa.toFixed(2)}</button>}
                {puedeVerificar(c) && <button className="boton secundario" onClick={() => verificarPago(c)}>Verificar pago</button>}
                {puedeCancelar(c) && <button className="boton peligro" onClick={() => cancelar(c)}>Cancelar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {pagando && (
        <Pago
          cita={pagando}
          onCerrar={() => setPagando(null)}
          onListo={(mensaje) => {
            setPagando(null);
            onAviso(mensaje);
            recargar();
          }}
        />
      )}
    </section>
  );
}

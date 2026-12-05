import { useEffect, useState } from "react";
import { pedir } from "../api.js";
import { useSesion } from "../sesion.jsx";
import Reservar from "./Reservar.jsx";

export default function Medicos({ onReservada }) {
  const { token } = useSesion();
  const [especialidades, setEspecialidades] = useState([]);
  const [regiones, setRegiones] = useState([]);
  const [filtros, setFiltros] = useState({ especialidad_id: "", region_id: "" });
  const [medicos, setMedicos] = useState([]);
  const [elegido, setElegido] = useState(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    Promise.all([pedir("GET", "/especialidades", { token }), pedir("GET", "/regiones", { token })])
      .then(([e, r]) => {
        setEspecialidades(e);
        setRegiones(r);
      })
      .catch((e) => setError(e.message));
  }, [token]);

  useEffect(() => {
    const consulta = new URLSearchParams();
    if (filtros.especialidad_id) consulta.set("especialidad_id", filtros.especialidad_id);
    if (filtros.region_id) consulta.set("region_id", filtros.region_id);

    let vigente = true;
    setCargando(true);
    pedir("GET", `/medicos?${consulta}`, { token })
      .then((datos) => vigente && setMedicos(datos))
      .catch((e) => vigente && setError(e.message))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [token, filtros]);

  const cambiar = (campo) => (e) => setFiltros({ ...filtros, [campo]: e.target.value });

  return (
    <section>
      <h2>Buscar médicos</h2>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="filtros">
        <label>
          Especialidad
          <select value={filtros.especialidad_id} onChange={cambiar("especialidad_id")}>
            <option value="">Todas</option>
            {especialidades.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre}</option>
            ))}
          </select>
        </label>
        <label>
          Región
          <select value={filtros.region_id} onChange={cambiar("region_id")}>
            <option value="">Todas</option>
            {regiones.map((r) => (
              <option key={r.id} value={r.id}>{r.nombre}</option>
            ))}
          </select>
        </label>
      </div>

      {cargando ? (
        <p className="suave">Buscando...</p>
      ) : medicos.length === 0 ? (
        <p className="suave">No hay médicos con esos filtros.</p>
      ) : (
        <ul className="cuadricula">
          {medicos.map((m) => (
            <li key={m.usuario_id} className="tarjeta">
              <h3>{m.nombres}</h3>
              <p>{m.especialidad} · {m.region}</p>
              <p className="suave">CMP {m.cmp}</p>
              <p className="precio">S/ {m.tarifa.toFixed(2)}</p>
              <button className="boton" onClick={() => setElegido(m)}>Reservar cita</button>
            </li>
          ))}
        </ul>
      )}

      {elegido && (
        <Reservar
          medico={elegido}
          onCerrar={() => setElegido(null)}
          onListo={(cita) => {
            setElegido(null);
            onReservada(cita);
          }}
        />
      )}
    </section>
  );
}

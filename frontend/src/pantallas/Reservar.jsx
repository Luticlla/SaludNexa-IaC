import { useEffect, useState } from "react";
import { pedir } from "../api.js";
import { chocaCon, hoyPeru, horariosDelDia, inicioISO } from "../fechas.js";
import { useSesion } from "../sesion.jsx";

const DURACION_MIN = 30;

export default function Reservar({ medico, onCerrar, onListo }) {
  const { token } = useSesion();
  const [fecha, setFecha] = useState(hoyPeru());
  const [ocupados, setOcupados] = useState([]);
  const [hora, setHora] = useState("");
  const [motivo, setMotivo] = useState("");
  const [modalidad, setModalidad] = useState("virtual");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    setHora("");
    let vigente = true;
    pedir("GET", `/medicos/${medico.usuario_id}/ocupados?fecha=${fecha}`, { token })
      .then((datos) => vigente && setOcupados(datos))
      .catch((e) => vigente && setError(e.message));
    return () => {
      vigente = false;
    };
  }, [token, medico.usuario_id, fecha]);

  function disponible(horaTexto) {
    const inicio = inicioISO(fecha, horaTexto);
    return new Date(inicio) > new Date() && !chocaCon(inicio, DURACION_MIN, ocupados);
  }

  async function reservar() {
    setError("");
    setEnviando(true);
    try {
      const cita = await pedir("POST", "/citas", {
        token,
        cuerpo: {
          medico_id: medico.usuario_id,
          inicio: inicioISO(fecha, hora),
          duracion_min: DURACION_MIN,
          motivo: motivo || null,
          modalidad,
        },
      });
      onListo(cita);
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="fondo-modal" role="dialog" aria-modal="true" aria-label="Reservar cita">
      <div className="modal">
        <h2>Reservar con {medico.nombres}</h2>
        <p className="suave">{medico.especialidad} · {medico.region} · S/ {medico.tarifa.toFixed(2)}</p>

        {error && <p className="error" role="alert">{error}</p>}

        <label>
          Día
          <input type="date" min={hoyPeru()} value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        </label>

        <p className="etiqueta">Horario (hora de Perú)</p>
        <div className="horarios">
          {horariosDelDia().map((h) => (
            <button
              key={h}
              type="button"
              className={`hora ${hora === h ? "elegida" : ""}`}
              disabled={!disponible(h)}
              onClick={() => setHora(h)}
            >
              {h}
            </button>
          ))}
        </div>

        <label>
          Modalidad
          <select value={modalidad} onChange={(e) => setModalidad(e.target.value)}>
            <option value="virtual">Videoconsulta</option>
            <option value="presencial">Presencial</option>
          </select>
        </label>

        <label>
          Motivo de la consulta
          <textarea rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>

        <div className="acciones">
          <button className="boton secundario" onClick={onCerrar}>Cancelar</button>
          <button className="boton" disabled={!hora || enviando} onClick={reservar}>
            {enviando ? "Reservando..." : "Reservar"}
          </button>
        </div>
      </div>
    </div>
  );
}

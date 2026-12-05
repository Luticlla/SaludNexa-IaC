import { lazy, Suspense, useEffect, useState } from "react";
import { pedir } from "../api.js";
import { formatear } from "../fechas.js";
import { useSesion } from "../sesion.jsx";
import Chat from "./Chat.jsx";

// La librería de Chime es grande: solo se descarga si la reunión es real.
const VideoChime = lazy(() => import("./VideoChime.jsx"));

export default function Sala({ cita, onSalir }) {
  const { token, usuario } = useSesion();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let vigente = true;
    pedir("POST", `/teleconsulta/${cita.id}/unirse`, { token })
      .then((d) => vigente && setDatos(d))
      .catch((e) => vigente && setError(e.message));
    return () => {
      vigente = false;
    };
  }, [token, cita.id]);

  async function finalizar() {
    try {
      await pedir("POST", `/teleconsulta/${cita.id}/finalizar`, { token });
      onSalir("Consulta finalizada. La cita quedó como atendida.");
    } catch (e) {
      setError(e.message);
    }
  }

  const otro = usuario.rol === "medico" ? cita.paciente_nombre : cita.medico_nombre;

  return (
    <section className="sala">
      <header className="sala-cabecera">
        <div>
          <h2>Consulta con {otro}</h2>
          <p className="suave">{formatear(cita.inicio)}</p>
        </div>
        <div className="acciones">
          {usuario.rol === "medico" && datos && (
            <button className="boton peligro" onClick={finalizar}>
              Finalizar consulta
            </button>
          )}
          <button className="boton secundario" onClick={() => onSalir("")}>
            Salir de la sala
          </button>
        </div>
      </header>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!datos && !error && <p className="suave">Entrando a la sala...</p>}

      {datos && (
        <div className="sala-cuerpo">
          {datos.reunion.simulada ? (
            <div className="video video-simulado">
              <p>Videollamada simulada</p>
              <small>La videollamada real usa Amazon Chime y funciona cuando la API corre en AWS.</small>
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="video">
                  <p className="video-estado">Cargando videollamada...</p>
                </div>
              }
            >
              <VideoChime reunion={datos.reunion} asistente={datos.asistente} />
            </Suspense>
          )}
          <Chat url={datos.chat.url} ticket={datos.chat.ticket} miId={usuario.id} />
        </div>
      )}
    </section>
  );
}

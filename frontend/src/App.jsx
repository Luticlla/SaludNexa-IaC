import { useState } from "react";
import { useSesion } from "./sesion.jsx";
import Login from "./pantallas/Login.jsx";
import Medicos from "./pantallas/Medicos.jsx";
import MisCitas from "./pantallas/MisCitas.jsx";
import Sala from "./pantallas/Sala.jsx";

export default function App() {
  const { usuario, cargando, salir } = useSesion();
  const [vista, setVista] = useState("medicos");
  const [aviso, setAviso] = useState("");
  const [sala, setSala] = useState(null);

  if (cargando) return <p className="centrado suave">Cargando...</p>;
  if (!usuario) return <Login />;

  const esPaciente = usuario.rol === "paciente";
  const vistaActual = esPaciente ? vista : "citas";

  return (
    <div className="aplicacion">
      <header className="cabecera">
        <strong>SaludNexa Perú</strong>
        <nav>
          {esPaciente && (
            <button className={vistaActual === "medicos" ? "activa" : ""} onClick={() => setVista("medicos")}>
              Buscar médicos
            </button>
          )}
          {usuario.rol !== "gerencia" && (
            <button className={vistaActual === "citas" ? "activa" : ""} onClick={() => setVista("citas")}>
              {esPaciente ? "Mis citas" : "Mi agenda"}
            </button>
          )}
        </nav>
        <div className="usuario">
          <span>{usuario.nombres} · {usuario.rol}</span>
          <button className="boton secundario" onClick={salir}>Salir</button>
        </div>
      </header>

      <main className="contenido">
        {usuario.rol === "gerencia" && (
          <p className="suave">El panel de reportes gerenciales se construye más adelante (Día 6).</p>
        )}
        {!sala && esPaciente && vistaActual === "medicos" && (
          <Medicos
            onReservada={() => {
              setAviso("Cita reservada. Para confirmarla, págala.");
              setVista("citas");
            }}
          />
        )}
        {sala && (
          <Sala
            cita={sala}
            onSalir={(mensaje) => {
              setSala(null);
              setAviso(mensaje);
            }}
          />
        )}
        {!sala && usuario.rol !== "gerencia" && vistaActual === "citas" && (
          <MisCitas aviso={aviso} onAviso={setAviso} onEntrar={setSala} />
        )}
      </main>
    </div>
  );
}

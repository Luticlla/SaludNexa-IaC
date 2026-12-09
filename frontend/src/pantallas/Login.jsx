import { useState } from "react";
import { USA_COGNITO } from "../cognito.js";
import { useSesion } from "../sesion.jsx";
import LoginCognito from "./LoginCognito.jsx";

// Solo para ENTORNO=local: el "token" es el cognito_sub de las semillas. En AWS se entra con Cognito.
const USUARIOS_PRUEBA = [
  { token: "local-paciente-1", nombre: "Ana Lucía Torres Mendoza", rol: "Paciente" },
  { token: "local-paciente-2", nombre: "José Manuel Rodríguez Paredes", rol: "Paciente" },
  { token: "local-paciente-3", nombre: "María Fernanda Sánchez Cruz", rol: "Paciente" },
  { token: "local-paciente-4", nombre: "Pedro Alvarado Linares", rol: "Paciente" },
  { token: "local-medico-1", titulo: "Dr.", nombre: "Luis Alberto Vega Castillo", rol: "Médico · Cardiología" },
  { token: "local-medico-2", titulo: "Dra.", nombre: "Rosa Elena Quispe Huamán", rol: "Médica · Pediatría" },
  { token: "local-medico-3", titulo: "Dr.", nombre: "Jorge Chávez Ramírez", rol: "Médico · Medicina General" },
  { token: "local-medico-4", titulo: "Dra.", nombre: "Carmen Zapata Ruiz", rol: "Médica · Dermatología" },
  { token: "local-gerencia-1", nombre: "Marco Antonio Díaz Salazar", rol: "Gerencia" },
];

export default function Login() {
  return USA_COGNITO ? <LoginCognito /> : <LoginLocal />;
}

function LoginLocal() {
  const { entrar, registrar } = useSesion();
  const [error, setError] = useState("");
  const [form, setForm] = useState({ token: "", nombres: "", correo: "", telefono: "" });

  async function iniciar(token) {
    setError("");
    try {
      await entrar(token);
    } catch (e) {
      setError(e.message);
    }
  }

  async function crearCuenta(evento) {
    evento.preventDefault();
    setError("");
    try {
      await registrar(form.token.trim(), {
        nombres: form.nombres,
        correo: form.correo,
        telefono: form.telefono || null,
      });
    } catch (e) {
      setError(e.message);
    }
  }

  const cambiar = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });

  return (
    <main className="login">
      <h1>SaludNexa Perú</h1>
      <p className="suave">Atención médica a distancia · Modo de desarrollo (login simulado)</p>

      {error && <p className="error" role="alert">{error}</p>}

      <section className="tarjeta">
        <h2>Entrar como usuario de prueba</h2>
        <div className="lista-botones">
          {USUARIOS_PRUEBA.map((u) => (
            <button key={u.token} className="boton secundario" onClick={() => iniciar(u.token)}>
              <strong>{u.titulo ? `${u.titulo} ${u.nombre}` : u.nombre}</strong>
              <span>{u.rol}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="tarjeta">
        <h2>Crear cuenta de paciente</h2>
        <form onSubmit={crearCuenta} className="formulario">
          <label>
            Identificador de prueba
            <input required placeholder="local-paciente-nuevo" value={form.token} onChange={cambiar("token")} />
          </label>
          <label>
            Nombres
            <input required minLength={2} value={form.nombres} onChange={cambiar("nombres")} />
          </label>
          <label>
            Correo
            <input required type="email" value={form.correo} onChange={cambiar("correo")} />
          </label>
          <label>
            Teléfono (opcional)
            <input type="tel" placeholder="+51987654321" pattern="\+[1-9]\d{7,14}" value={form.telefono} onChange={cambiar("telefono")} />
          </label>
          <button className="boton" type="submit">Crear cuenta</button>
        </form>
      </section>
    </main>
  );
}

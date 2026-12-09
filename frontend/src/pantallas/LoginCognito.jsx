import { useState } from "react";
import { ErrorApi } from "../api.js";
import { iniciarSesion, mensajeCognito } from "../cognito.js";
import { useSesion } from "../sesion.jsx";

// Con Cognito: correo y contraseña. El rol no se elige aquí: sale de la tabla usuarios.
export default function LoginCognito() {
  const { entrar, registrar } = useSesion();
  const [paso, setPaso] = useState("entrar");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [form, setForm] = useState({ correo: "", clave: "", nombres: "", telefono: "" });
  const [token, setToken] = useState("");

  const cambiar = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });

  // Ejecuta una acción mostrando su error, sin dejar que se envíe dos veces.
  const enviar = (accion) => async (evento) => {
    evento.preventDefault();
    setError("");
    setOcupado(true);
    try {
      await accion();
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : mensajeCognito(e));
    } finally {
      setOcupado(false);
    }
  };

  // Ya existe en Cognito pero todavía no tiene perfil en la base: se le pide completarlo.
  async function entrarOCompletarPerfil(nuevoToken) {
    try {
      await entrar(nuevoToken);
    } catch (e) {
      if (!(e instanceof ErrorApi) || e.estado !== 403) throw e;
      setToken(nuevoToken);
      setPaso("perfil");
    }
  }

  const iniciar = enviar(async () => {
    await entrarOCompletarPerfil(await iniciarSesion(form.correo, form.clave));
  });

  const completarPerfil = enviar(async () => {
    await registrar(token, {
      nombres: form.nombres,
      correo: form.correo.trim().toLowerCase(),
      telefono: form.telefono || null,
    });
  });

  return (
    <main className="login">
      <h1>SaludNexa Perú</h1>
      <p className="suave">Atención médica a distancia</p>

      {error && <p className="error" role="alert">{error}</p>}

      {paso === "entrar" && (
        <section className="tarjeta">
          <h2>Iniciar sesión</h2>
          <form onSubmit={iniciar} className="formulario">
            <label>
              Correo
              <input required type="email" autoComplete="username" value={form.correo} onChange={cambiar("correo")} />
            </label>
            <label>
              Contraseña
              <input required type="password" autoComplete="current-password" value={form.clave} onChange={cambiar("clave")} />
            </label>
            <button className="boton" type="submit" disabled={ocupado}>Entrar</button>
          </form>
        </section>
      )}

      {paso === "perfil" && (
        <section className="tarjeta">
          <h2>Completa tu perfil de paciente</h2>
          <form onSubmit={completarPerfil} className="formulario">
            <label>
              Nombres
              <input required minLength={2} value={form.nombres} onChange={cambiar("nombres")} />
            </label>
            <label>
              Teléfono (opcional)
              <input type="tel" placeholder="+51987654321" pattern="\+[1-9]\d{7,14}" value={form.telefono} onChange={cambiar("telefono")} />
            </label>
            <button className="boton" type="submit" disabled={ocupado}>Guardar</button>
          </form>
        </section>
      )}
    </main>
  );
}

import { useState } from "react";
import { ErrorApi } from "../api.js";
import {
  cambiarClaveConCodigo,
  confirmarRegistro,
  iniciarSesion,
  mensajeCognito,
  olvideClave,
  reenviarCodigo,
  registrarse,
} from "../cognito.js";
import { useSesion } from "../sesion.jsx";

// Con Cognito: correo y contraseña. El rol no se elige aquí: sale de la tabla usuarios.
export default function LoginCognito() {
  const { entrar, registrar } = useSesion();
  const [paso, setPaso] = useState("entrar");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [form, setForm] = useState({ correo: "", clave: "", nombres: "", telefono: "", codigo: "" });
  const [token, setToken] = useState("");

  const cambiar = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });

  // Ejecuta una acción mostrando su error, sin dejar que se envíe dos veces.
  const enviar = (accion) => async (evento) => {
    evento.preventDefault();
    setError("");
    setAviso("");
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

  const irA = (nuevoPaso) => {
    setError("");
    setAviso("");
    setPaso(nuevoPaso);
  };

  const iniciar = enviar(async () => {
    try {
      await entrarOCompletarPerfil(await iniciarSesion(form.correo, form.clave));
    } catch (e) {
      if (e?.code !== "UserNotConfirmedException") throw e;
      await reenviarCodigo(form.correo);
      irA("confirmar");
      setAviso("Tu correo todavía no está verificado: te enviamos un código nuevo.");
    }
  });

  const crearCuenta = enviar(async () => {
    await registrarse(form.correo, form.clave);
    irA("confirmar");
    setAviso(`Te enviamos un código a ${form.correo}.`);
  });

  // Con el correo verificado inicia sesión y, si llenó sus datos al registrarse, crea su perfil de paciente.
  const confirmar = enviar(async () => {
    await confirmarRegistro(form.correo, form.codigo);
    const nuevoToken = await iniciarSesion(form.correo, form.clave);
    if (form.nombres) {
      await registrar(nuevoToken, {
        nombres: form.nombres,
        correo: form.correo.trim().toLowerCase(),
        telefono: form.telefono || null,
      });
    } else {
      await entrarOCompletarPerfil(nuevoToken);
    }
  });

  const pedirCodigoClave = enviar(async () => {
    await olvideClave(form.correo);
    irA("nuevaClave");
    setAviso(`Si existe una cuenta con ${form.correo}, le enviamos un código.`);
  });

  const guardarNuevaClave = enviar(async () => {
    await cambiarClaveConCodigo(form.correo, form.codigo, form.clave);
    irA("entrar");
    setForm({ ...form, clave: "", codigo: "" });
    setAviso("Contraseña cambiada. Ya puedes iniciar sesión.");
  });

  const pedirOtroCodigo = enviar(async () => {
    await reenviarCodigo(form.correo);
    setAviso("Te enviamos un código nuevo.");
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
      {aviso && <p className="aviso">{aviso}</p>}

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
          <div className="acciones">
            <button className="boton secundario" type="button" onClick={() => irA("registro")}>Crear cuenta de paciente</button>
            <button className="boton secundario" type="button" onClick={() => irA("olvide")}>Olvidé mi contraseña</button>
          </div>
        </section>
      )}

      {paso === "registro" && (
        <section className="tarjeta">
          <h2>Crear cuenta de paciente</h2>
          <form onSubmit={crearCuenta} className="formulario">
            <label>
              Nombres
              <input required minLength={2} value={form.nombres} onChange={cambiar("nombres")} />
            </label>
            <label>
              Correo
              <input required type="email" autoComplete="username" value={form.correo} onChange={cambiar("correo")} />
            </label>
            <label>
              Teléfono (opcional)
              <input type="tel" placeholder="+51987654321" pattern="\+[1-9]\d{7,14}" value={form.telefono} onChange={cambiar("telefono")} />
            </label>
            <label>
              Contraseña (mínimo 10 caracteres, con mayúscula, minúscula y número)
              <input required type="password" minLength={10} autoComplete="new-password" value={form.clave} onChange={cambiar("clave")} />
            </label>
            <button className="boton" type="submit" disabled={ocupado}>Crear cuenta</button>
          </form>
          <div className="acciones">
            <button className="boton secundario" type="button" onClick={() => irA("entrar")}>Ya tengo cuenta</button>
          </div>
        </section>
      )}

      {paso === "confirmar" && (
        <section className="tarjeta">
          <h2>Verifica tu correo</h2>
          <form onSubmit={confirmar} className="formulario">
            <label>
              Código de verificación
              <input required inputMode="numeric" autoComplete="one-time-code" value={form.codigo} onChange={cambiar("codigo")} />
            </label>
            <button className="boton" type="submit" disabled={ocupado}>Verificar</button>
          </form>
          <div className="acciones">
            <button className="boton secundario" type="button" onClick={pedirOtroCodigo} disabled={ocupado}>Enviar otro código</button>
            <button className="boton secundario" type="button" onClick={() => irA("entrar")}>Volver a iniciar sesión</button>
          </div>
        </section>
      )}

      {paso === "olvide" && (
        <section className="tarjeta">
          <h2>Recuperar la contraseña</h2>
          <form onSubmit={pedirCodigoClave} className="formulario">
            <label>
              Correo
              <input required type="email" autoComplete="username" value={form.correo} onChange={cambiar("correo")} />
            </label>
            <button className="boton" type="submit" disabled={ocupado}>Enviar código</button>
          </form>
          <div className="acciones">
            <button className="boton secundario" type="button" onClick={() => irA("entrar")}>Volver a iniciar sesión</button>
          </div>
        </section>
      )}

      {paso === "nuevaClave" && (
        <section className="tarjeta">
          <h2>Elige una contraseña nueva</h2>
          <form onSubmit={guardarNuevaClave} className="formulario">
            <label>
              Código que llegó a tu correo
              <input required inputMode="numeric" autoComplete="one-time-code" value={form.codigo} onChange={cambiar("codigo")} />
            </label>
            <label>
              Contraseña nueva (mínimo 10 caracteres, con mayúscula, minúscula y número)
              <input required type="password" minLength={10} autoComplete="new-password" value={form.clave} onChange={cambiar("clave")} />
            </label>
            <button className="boton" type="submit" disabled={ocupado}>Cambiar contraseña</button>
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

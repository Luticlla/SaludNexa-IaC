import { createContext, useContext, useEffect, useState } from "react";
import { pedir } from "./api.js";
import { cerrarSesion, msParaVencer, renovarToken, tokenGuardado, USA_COGNITO } from "./cognito.js";

const RENOVAR_ANTES_MS = 5 * 60 * 1000;

const Sesion = createContext(null);
export const useSesion = () => useContext(Sesion);

export function ProveedorSesion({ children }) {
  // Local: sessionStorage sobrevive a recargar la página, no a cerrar la pestaña.
  // Cognito: la librería guarda los tokens y se recuperan al cargar.
  const [token, setToken] = useState(() => (USA_COGNITO ? null : sessionStorage.getItem("token")));
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(USA_COGNITO || Boolean(token));

  useEffect(() => {
    const inicial = USA_COGNITO ? tokenGuardado() : Promise.resolve(token);
    inicial
      .then((guardado) => (guardado ? entrar(guardado) : null))
      .catch(() => salir())
      .finally(() => setCargando(false));
  }, []);

  // El access token dura 1 hora: se renueva 5 minutos antes de que venza.
  useEffect(() => {
    if (!USA_COGNITO || !token) return;
    const espera = Math.max(msParaVencer(token) - RENOVAR_ANTES_MS, 0);
    const temporizador = setTimeout(() => {
      renovarToken()
        .then(setToken)
        .catch(() => salir());
    }, espera);
    return () => clearTimeout(temporizador);
  }, [token]);

  async function entrar(nuevoToken) {
    const perfil = await pedir("GET", "/usuarios/yo", { token: nuevoToken });
    if (!USA_COGNITO) sessionStorage.setItem("token", nuevoToken);
    setToken(nuevoToken);
    setUsuario(perfil);
  }

  async function registrar(nuevoToken, datos) {
    await pedir("POST", "/usuarios", { token: nuevoToken, cuerpo: datos });
    await entrar(nuevoToken);
  }

  function salir() {
    if (USA_COGNITO) cerrarSesion();
    else sessionStorage.removeItem("token");
    setToken(null);
    setUsuario(null);
  }

  return (
    <Sesion.Provider value={{ token, usuario, cargando, entrar, registrar, salir }}>{children}</Sesion.Provider>
  );
}

import { createContext, useContext, useEffect, useState } from "react";
import { pedir } from "./api.js";

const Sesion = createContext(null);
export const useSesion = () => useContext(Sesion);

export function ProveedorSesion({ children }) {
  // sessionStorage: sobrevive a recargar la página, no a cerrar la pestaña.
  const [token, setToken] = useState(() => sessionStorage.getItem("token"));
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(Boolean(token));

  useEffect(() => {
    if (!token) return;
    pedir("GET", "/usuarios/yo", { token })
      .then(setUsuario)
      .catch(() => salir())
      .finally(() => setCargando(false));
  }, []);

  async function entrar(nuevoToken) {
    const perfil = await pedir("GET", "/usuarios/yo", { token: nuevoToken });
    sessionStorage.setItem("token", nuevoToken);
    setToken(nuevoToken);
    setUsuario(perfil);
  }

  async function registrar(nuevoToken, datos) {
    await pedir("POST", "/usuarios", { token: nuevoToken, cuerpo: datos });
    await entrar(nuevoToken);
  }

  function salir() {
    sessionStorage.removeItem("token");
    setToken(null);
    setUsuario(null);
  }

  return (
    <Sesion.Provider value={{ token, usuario, cargando, entrar, registrar, salir }}>{children}</Sesion.Provider>
  );
}

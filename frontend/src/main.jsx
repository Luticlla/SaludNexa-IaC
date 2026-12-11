import "@fontsource-variable/figtree";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { ProveedorSesion } from "./sesion.jsx";
import "./estilos.css";

createRoot(document.getElementById("raiz")).render(
  <ProveedorSesion>
    <App />
  </ProveedorSesion>,
);

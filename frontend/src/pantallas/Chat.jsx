import { useEffect, useRef, useState } from "react";

export default function Chat({ url, ticket, miId }) {
  const [mensajes, setMensajes] = useState([]);
  const [estado, setEstado] = useState("conectando");
  const [error, setError] = useState("");
  const [texto, setTexto] = useState("");
  const socketRef = useRef(null);
  const finRef = useRef(null);

  useEffect(() => {
    let activo = true;
    let intentos = 0;
    let reloj = null;

    function conectar() {
      const socket = new WebSocket(`${url}?ticket=${encodeURIComponent(ticket)}`);
      socketRef.current = socket;

      socket.onopen = () => {
        intentos = 0;
        setEstado("conectado");
        setError("");
        socket.send(JSON.stringify({ accion: "historial" }));
      };

      socket.onmessage = (evento) => {
        const datos = JSON.parse(evento.data);
        if (datos.tipo === "historial") setMensajes(datos.mensajes);
        if (datos.tipo === "mensaje") {
          setMensajes((previos) =>
            previos.some((m) => m.id === datos.mensaje.id) ? previos : [...previos, datos.mensaje],
          );
        }
        if (datos.tipo === "error") setError(datos.error);
      };

      socket.onclose = () => {
        if (!activo) return;
        setEstado("reconectando");
        // Espera creciente con tope de 4 s: reconecta en menos de 10 s sin saturar al servidor.
        const espera = Math.min(500 * 2 ** intentos, 4000);
        intentos += 1;
        reloj = setTimeout(conectar, espera);
      };
    }

    conectar();
    return () => {
      activo = false;
      clearTimeout(reloj);
      socketRef.current?.close();
    };
  }, [url, ticket]);

  // Con llaves: scrollIntoView puede devolver una promesa y React la tomaría como función de limpieza.
  useEffect(() => {
    finRef.current?.scrollIntoView({ block: "end" });
  }, [mensajes]);

  function enviar(evento) {
    evento.preventDefault();
    const limpio = texto.trim();
    if (!limpio || socketRef.current?.readyState !== WebSocket.OPEN) return;
    socketRef.current.send(JSON.stringify({ accion: "enviar", texto: limpio }));
    setTexto("");
  }

  const hora = (ms) => new Date(ms).toLocaleTimeString("es-PE", { timeZone: "America/Lima", timeStyle: "short" });

  return (
    <section className="chat tarjeta" aria-label="Chat de la consulta">
      <header className="chat-cabecera">
        <strong>Chat</strong>
        <span className={`punto ${estado}`} aria-live="polite">
          {estado === "conectado" ? "Conectado" : estado === "reconectando" ? "Reconectando..." : "Conectando..."}
        </span>
      </header>

      <ol className="chat-mensajes" aria-live="polite">
        {mensajes.length === 0 && <li className="suave">Todavía no hay mensajes.</li>}
        {mensajes.map((m) => (
          <li key={m.id} className={`burbuja ${m.autorId === miId ? "mia" : ""}`}>
            <small>
              {m.autor} · {hora(m.enviado_en)}
            </small>
            <span>{m.texto}</span>
          </li>
        ))}
        <li ref={finRef} aria-hidden="true" />
      </ol>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <form className="chat-formulario" onSubmit={enviar}>
        <input
          aria-label="Escribe un mensaje"
          placeholder="Escribe un mensaje"
          maxLength={1000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button className="boton" type="submit" disabled={estado !== "conectado" || !texto.trim()}>
          Enviar
        </button>
      </form>
    </section>
  );
}

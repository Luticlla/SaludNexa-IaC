import {
  ConsoleLogger,
  DefaultDeviceController,
  DefaultMeetingSession,
  LogLevel,
  MeetingSessionConfiguration,
} from "amazon-chime-sdk-js";
import { useEffect, useRef, useState } from "react";

export default function VideoChime({ reunion, asistente }) {
  const videoPropio = useRef(null);
  const videoOtro = useRef(null);
  const audio = useRef(null);
  const sesionRef = useRef(null);
  const [estado, setEstado] = useState("Conectando...");
  const [silenciado, setSilenciado] = useState(false);

  useEffect(() => {
    let cancelado = false;
    const logger = new ConsoleLogger("SaludNexa", LogLevel.WARN);
    const configuracion = new MeetingSessionConfiguration({ Meeting: reunion }, { Attendee: asistente });
    const sesion = new DefaultMeetingSession(configuracion, logger, new DefaultDeviceController(logger));
    sesionRef.current = sesion;
    const av = sesion.audioVideo;

    const observador = {
      videoTileDidUpdate: (tile) => {
        if (!tile.boundAttendeeId || tile.isContent) return;
        av.bindVideoElement(tile.tileId, tile.localTile ? videoPropio.current : videoOtro.current);
      },
      audioVideoDidStart: () => setEstado(""),
      audioVideoDidStop: () => setEstado("La videollamada terminó"),
    };

    (async () => {
      try {
        const [micro] = await av.listAudioInputDevices();
        const [camara] = await av.listVideoInputDevices();
        if (micro) await av.startAudioInput(micro.deviceId);
        if (camara) await av.startVideoInput(camara.deviceId);
        await av.bindAudioElement(audio.current);
        if (cancelado) return;
        av.addObserver(observador);
        av.start();
        if (camara) av.startLocalVideoTile();
      } catch {
        setEstado("No se pudo acceder a la cámara o al micrófono. Revisa los permisos del navegador.");
      }
    })();

    return () => {
      cancelado = true;
      av.removeObserver(observador);
      av.stop();
      av.stopVideoInput();
      av.stopAudioInput();
    };
  }, [reunion, asistente]);

  function alternarMicrofono() {
    const av = sesionRef.current?.audioVideo;
    if (!av) return;
    if (silenciado) av.realtimeUnmuteLocalAudio();
    else av.realtimeMuteLocalAudio();
    setSilenciado(!silenciado);
  }

  return (
    <div className="video">
      <video ref={videoOtro} className="video-otro" autoPlay playsInline aria-label="Video de la otra persona" />
      <video ref={videoPropio} className="video-propio" autoPlay playsInline muted aria-label="Tu video" />
      <audio ref={audio} />
      {estado && (
        <p className="video-estado" role="status">
          {estado}
        </p>
      )}
      <button type="button" className="boton secundario video-boton" onClick={alternarMicrofono}>
        {silenciado ? "Activar micrófono" : "Silenciar"}
      </button>
    </div>
  );
}

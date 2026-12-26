import {
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings2,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Menu, type Action } from "./episodes";
import { time } from "../shared/shared";

export const segmentNames = { op: "opening", ed: "ending", recap: "resumen" };

export function PlayerControls({
  at,
  duration,
  buffered,
  segments,
  paused,
  toggle,
  seek,
  next,
  forward,
  muted,
  volume,
  toggleMute,
  loud,
  panel,
  hasUpcoming,
  togglePanel,
  options,
  full,
  toggleFullscreen,
}: {
  at: number;
  duration: number;
  buffered: number;
  segments: { type: keyof typeof segmentNames; start: number; end: number }[];
  paused: boolean;
  toggle: () => void;
  seek: (to: number) => void;
  next?: string;
  forward: () => void;
  muted: boolean;
  volume: number;
  toggleMute: () => void;
  loud: (to: number) => void;
  panel: boolean;
  hasUpcoming: boolean;
  togglePanel: () => void;
  options: Action[];
  full: boolean;
  toggleFullscreen: () => void;
}) {
  return (
    <div className="deck">
      <div className="seek">
        <input
          type="range"
          aria-label="Posición"
          aria-valuetext={time(at) + " de " + time(duration)}
          min={0}
          max={duration || 1}
          step={0.1}
          value={at}
          tabIndex={-1}
          onChange={(e) => seek(+e.target.value)}
        />
        <div aria-hidden="true">
          <i
            className="ready"
            style={{ width: (buffered / (duration || 1)) * 100 + "%" }}
          />
          {segments.map((s) => (
            <i
              key={s.type}
              className="part"
              title={segmentNames[s.type]}
              style={{
                left: (s.start / duration) * 100 + "%",
                width: ((s.end - s.start) / duration) * 100 + "%",
              }}
            />
          ))}
          <i
            className="now"
            style={{ width: (at / (duration || 1)) * 100 + "%" }}
          />
        </div>
      </div>
      <div className="keys">
        <button
          aria-label={paused ? "Reproducir" : "Pausar"}
          title={(paused ? "Reproducir" : "Pausar") + " (Espacio)"}
          onClick={toggle}
        >
          {paused ? (
            <Play fill="currentColor" />
          ) : (
            <Pause fill="currentColor" />
          )}
        </button>
        <button
          aria-label="Retroceder 10 segundos"
          title="Retroceder 10 s (←)"
          onClick={() => seek(at - 10)}
        >
          <RotateCcw />
        </button>
        <button
          aria-label="Avanzar 10 segundos"
          title="Avanzar 10 s (→)"
          onClick={() => seek(at + 10)}
        >
          <RotateCw />
        </button>
        {next && (
          <button
            aria-label="Siguiente"
            title={"Siguiente: " + next + " (N)"}
            onClick={forward}
          >
            <SkipForward fill="currentColor" />
          </button>
        )}
        <button
          aria-label={muted ? "Activar sonido" : "Silenciar"}
          title="Silenciar (M)"
          onClick={toggleMute}
        >
          {muted || !volume ? <VolumeX /> : <Volume2 />}
        </button>
        <input
          className="volume"
          type="range"
          aria-label="Volumen"
          min={0}
          max={1}
          step={0.01}
          tabIndex={-1}
          value={muted ? 0 : volume}
          onChange={(e) => loud(+e.target.value)}
        />
        <span className="clock">
          {time(at)} <small>/ {time(duration)}</small>
        </span>
        <span />
        {hasUpcoming && (
          <button
            aria-label="A continuación"
            title="A continuación"
            aria-pressed={panel}
            onClick={() => togglePanel()}
          >
            <ListVideo />
          </button>
        )}
        <Menu
          label="Opciones de reproducción"
          icon={<Settings2 />}
          actions={options}
        />
        {document.fullscreenEnabled && (
          <button
            aria-label="Pantalla completa"
            title="Pantalla completa (F)"
            onClick={toggleFullscreen}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        )}
      </div>
    </div>
  );
}

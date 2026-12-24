import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Maximize,
  Minimize,
  Play,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useApp } from "../app";
import { lower } from "./scores";
import { navigate } from "../route";

// Preferencias pequeñas de esta pantalla; si el navegador no las guarda, no pasa nada.
export function remember(key: string, value?: string) {
  try {
    if (value === undefined) return localStorage.getItem("arcade-" + key);
    localStorage.setItem("arcade-" + key, value);
  } catch {}
  return value ?? null;
}
export function useSetting<T extends string>(
  key: string,
  start: T,
  valid: readonly T[],
) {
  const [value, set] = useState<T>(() => {
    const old = remember(key) as T;
    return valid.includes(old) ? old : start;
  });
  return [
    value,
    (v: T) => {
      remember(key, v);
      set(v);
    },
  ] as const;
}
export const calm = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

// Efectos hechos al momento: no hay archivos de sonido.
let audio: AudioContext | undefined,
  quiet = remember("quiet") === "1";
type Note = [from: number, to: number, start: number, length: number];
const effects: Record<string, { wave: OscillatorType; notes: Note[] }> = {
  tick: { wave: "triangle", notes: [[520, 480, 0, 0.04]] },
  turn: { wave: "triangle", notes: [[340, 400, 0, 0.04]] },
  eat: {
    wave: "square",
    notes: [
      [440, 660, 0, 0.07],
      [660, 880, 0.06, 0.08],
    ],
  },
  bonus: {
    wave: "square",
    notes: [
      [660, 660, 0, 0.07],
      [880, 880, 0.07, 0.07],
      [1320, 1320, 0.14, 0.14],
    ],
  },
  drop: { wave: "triangle", notes: [[180, 70, 0, 0.1]] },
  clear: {
    wave: "square",
    notes: [
      [520, 780, 0, 0.1],
      [780, 1040, 0.09, 0.13],
    ],
  },
  tetris: {
    wave: "square",
    notes: [
      [523, 523, 0, 0.09],
      [659, 659, 0.09, 0.09],
      [784, 784, 0.18, 0.09],
      [1047, 1047, 0.27, 0.25],
    ],
  },
  flag: { wave: "triangle", notes: [[700, 900, 0, 0.06]] },
  open: { wave: "sine", notes: [[420, 520, 0, 0.05]] },
  boom: { wave: "sawtooth", notes: [[190, 40, 0, 0.4]] },
  lose: {
    wave: "triangle",
    notes: [
      [440, 400, 0, 0.16],
      [330, 300, 0.16, 0.16],
      [220, 160, 0.32, 0.34],
    ],
  },
  win: {
    wave: "triangle",
    notes: [
      [523, 523, 0, 0.12],
      [659, 659, 0.12, 0.12],
      [784, 784, 0.24, 0.12],
      [1047, 1047, 0.36, 0.4],
    ],
  },
  move: { wave: "triangle", notes: [[260, 180, 0, 0.06]] },
  take: { wave: "triangle", notes: [[320, 130, 0, 0.1]] },
  check: {
    wave: "triangle",
    notes: [
      [620, 620, 0, 0.08],
      [780, 780, 0.09, 0.12],
    ],
  },
};
export function speaker() {
  if (quiet) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    return audio;
  } catch {}
}
export function play(name: keyof typeof effects | string) {
  const effect = effects[name];
  if (quiet || !effect) return;
  try {
    const audio = speaker()!;
    for (const [from, to, start, length] of effect.notes) {
      const at = audio.currentTime + start,
        tone = audio.createOscillator(),
        level = audio.createGain();
      tone.type = effect.wave;
      tone.frequency.setValueAtTime(from, at);
      tone.frequency.exponentialRampToValueAtTime(to, at + length);
      level.gain.setValueAtTime(effect.wave === "square" ? 0.035 : 0.09, at);
      level.gain.exponentialRampToValueAtTime(0.0005, at + length);
      tone.connect(level).connect(audio.destination);
      tone.start(at);
      tone.stop(at + length + 0.02);
    }
  } catch {}
}

export const seconds = (ms: number, tenths = true) => {
  const s = ms / 1000;
  return (
    Math.floor(s / 60) +
    ":" +
    String(Math.floor(s % 60)).padStart(2, "0") +
    (tenths ? "," + Math.floor((s * 10) % 10) : "")
  );
};
export const amount = (n: number) => Math.round(n).toLocaleString("es");
export const nothing = { best: {}, stats: {}, chess: null };
export function useRecords() {
  const { d, post } = useApp(),
    book = d.p.arcade || nothing;
  return {
    book,
    best: (id: string): number | undefined => book.best[id],
    // Apunta la partida y dice si mejora la marca anterior.
    submit(game: string, value?: number, won = false) {
      const old: number | undefined = book.best[game];
      void post("arcade", { game, value, won });
      return (
        value !== undefined &&
        value > 0 &&
        (old === undefined || (lower(game) ? value < old : value > old))
      );
    },
  };
}

// Teclas del juego. Lo que atiende no llega a la navegación por flechas de MEGU.
export function useKeys(
  handle: (key: string, e: KeyboardEvent) => boolean | void,
  enabled: boolean,
) {
  const live = useRef(handle);
  live.current = handle;
  useEffect(() => {
    if (!enabled) return;
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if ((e.target as Element).matches?.("input, select, textarea")) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (live.current(key, e)) e.preventDefault();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [enabled]);
}
// Pausa al cambiar de pestaña, al salir el protector o al abrirse algo encima.
export function useInterruption(pause: () => void, active: boolean) {
  const live = useRef(pause);
  live.current = pause;
  useEffect(() => {
    if (!active) live.current();
  }, [active]);
  useEffect(() => {
    const stop = () => live.current(),
      hidden = () => document.hidden && stop();
    window.addEventListener("blur", stop);
    window.addEventListener("megu-idle", stop);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("blur", stop);
      window.removeEventListener("megu-idle", stop);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
}

export type Paint = (
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  // Milisegundos desde el dibujo anterior, y reloj.
  ms: number,
  now: number,
) => void;
export function Canvas({
  paint,
  still = false,
  label,
  ...rest
}: {
  paint: Paint;
  still?: boolean;
  label?: string;
} & React.CanvasHTMLAttributes<HTMLCanvasElement>) {
  const ref = useRef<HTMLCanvasElement>(null),
    live = useRef(paint);
  live.current = paint;
  useEffect(() => {
    const e = ref.current!,
      c = e.getContext("2d")!;
    let frame = 0,
      last = performance.now(),
      w = 0,
      h = 0,
      ratio = 1;
    const draw = (now: number) => {
      const ms = Math.min(60, Math.max(0, now - last));
      last = now;
      if (w && h) {
        c.setTransform(ratio, 0, 0, ratio, 0, 0);
        c.clearRect(0, 0, w, h);
        live.current(c, w, h, ms, now);
      }
      if (!still) frame = requestAnimationFrame(draw);
    };
    const size = new ResizeObserver(() => {
      ratio = Math.min(2, devicePixelRatio || 1);
      w = e.clientWidth;
      h = e.clientHeight;
      e.width = Math.round(w * ratio);
      e.height = Math.round(h * ratio);
      if (still) draw(performance.now());
    });
    size.observe(e);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
    };
  }, [still]);
  return (
    <canvas
      ref={ref}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      {...rest}
    />
  );
}

// Chispas de los aciertos.
export type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
};
export function burst(
  list: Spark[],
  x: number,
  y: number,
  color: string,
  count: number,
  force = 0.16,
) {
  if (calm()) return;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2,
      v = force * (0.3 + Math.random());
    list.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: 1,
      color,
      size: 2 + Math.random() * 3,
    });
  }
}
export function sparks(c: CanvasRenderingContext2D, list: Spark[], ms: number) {
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    s.life -= ms / 650;
    if (s.life <= 0) {
      list.splice(i, 1);
      continue;
    }
    s.x += s.vx * ms;
    s.y += s.vy * ms;
    s.vy += 0.0004 * ms;
    c.globalAlpha = s.life;
    c.fillStyle = s.color;
    c.fillRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
  }
  c.globalAlpha = 1;
}
export function Confetti() {
  const list = useRef<Spark[]>([]),
    fired = useRef(false);
  if (calm()) return null;
  return (
    <Canvas
      className="confetti"
      paint={(c, w, h, ms) => {
        if (!fired.current) {
          fired.current = true;
          for (const x of [0.2, 0.5, 0.8])
            for (const color of ["#ff4059", "#ffcd62", "#50df87", "#6fb7ff"])
              burst(list.current, w * x, h * 0.35, color, 14, 0.42);
          for (const s of list.current) s.life = 1.6 + Math.random();
        }
        sparks(c, list.current, ms);
      }}
    />
  );
}

export function Choice<T extends string>({
  label,
  value,
  options,
  choose,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  choose: (v: T) => void;
}) {
  return (
    <div className="choice" role="group" aria-label={label}>
      <small>{label}</small>
      <div>
        {options.map(([v, text]) => (
          <button
            type="button"
            key={v}
            aria-pressed={v === value}
            onClick={() => choose(v)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
export function Stat({
  label,
  children,
  lit,
}: {
  label: string;
  children: React.ReactNode;
  lit?: boolean;
}) {
  return (
    <div className={lit ? "stat lit" : "stat"}>
      <small>{label}</small>
      <b>{children}</b>
    </div>
  );
}
export function Keys({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="keycaps">
      {rows.map(([k, text]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}
// Lo que se ve sobre el tablero antes, durante la pausa y al terminar.
export function Curtain({
  title,
  eyebrow,
  record,
  children,
  action,
  run,
  tone = "",
}: {
  title: string;
  eyebrow?: string;
  record?: boolean;
  children?: React.ReactNode;
  action: string;
  run: () => void;
  tone?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div className={"curtain " + tone}>
      {record && <Confetti />}
      <div>
        {record ? (
          <em>
            <Trophy /> Récord nuevo
          </em>
        ) : (
          eyebrow && <small>{eyebrow}</small>
        )}
        <h2>{title}</h2>
        {children}
        <button className="primary" ref={ref} onClick={run}>
          <Play fill="currentColor" /> {action}
        </button>
      </div>
    </div>
  );
}
export function Cabinet({
  name,
  hue,
  tools,
  children,
}: {
  name: string;
  hue: number;
  tools?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [silent, hush] = useState(quiet),
    [full, fill] = useState(false),
    ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const change = () => fill(document.fullscreenElement === ref.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  const toggle = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void ref.current!.requestFullscreen?.().catch(() => {});
  }, []);
  return (
    <main
      className="arcade cabinet"
      ref={ref}
      style={{ "--hue": hue } as React.CSSProperties}
    >
      <div className="marquee">
        <button
          className="return"
          aria-label="Volver a Arcade"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            navigate({ page: "Arcade" });
          }}
        >
          <ArrowLeft size={18} /> Arcade
        </button>
        <h1>{name}</h1>
        <span />
        {tools}
        <button
          aria-label={silent ? "Activar sonido" : "Silenciar"}
          title={silent ? "Activar sonido" : "Silenciar"}
          aria-pressed={silent}
          onClick={() => {
            quiet = !silent;
            remember("quiet", quiet ? "1" : "0");
            hush(quiet);
            play("tick");
          }}
        >
          {silent ? <VolumeX /> : <Volume2 />}
        </button>
        <button
          className="grow"
          aria-label="Pantalla completa"
          title="Pantalla completa"
          onClick={toggle}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      {children}
    </main>
  );
}

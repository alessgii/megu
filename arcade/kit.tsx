import { useEffect, useRef, useState } from "react";
import { useApp } from "../app";
import { lower } from "./scores";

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
// Modo ligero: sin vuelos ni animación de entrada. Sale puesto en equipos de cuatro núcleos o menos.
let lean = (remember("light") ?? "") === "on";
if (remember("light") === null)
  lean = (navigator.hardwareConcurrency || 8) <= 4;
const mark = () => document.documentElement.classList.toggle("light", lean);
mark();
export const light = () => lean;
export function lighten(on: boolean) {
  lean = on;
  remember("light", on ? "on" : "off");
  mark();
}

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
export const hushed = () => quiet;
export function silence(on: boolean) {
  quiet = on;
  remember("quiet", on ? "1" : "0");
}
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
    // Firefox pulsa el botón enfocado al soltar el espacio, aunque la tecla ya se haya atendido.
    let taken = false;
    const press = (e: KeyboardEvent) => {
        down(e);
        if (e.key === " ") taken = e.defaultPrevented;
      },
      up = (e: KeyboardEvent) => {
        if (e.key === " " && taken) e.preventDefault();
      };
    window.addEventListener("keydown", press, true);
    window.addEventListener("keyup", up, true);
    return () => {
      window.removeEventListener("keydown", press, true);
      window.removeEventListener("keyup", up, true);
    };
  }, [enabled]);
}
// Pausa al cambiar de pestaña, al salir el protector, sin el mando de P1 o al abrirse algo encima.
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
    // P1 se ha quedado sin mando.
    window.addEventListener("megu-alone", stop);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("blur", stop);
      window.removeEventListener("megu-idle", stop);
      window.removeEventListener("megu-alone", stop);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
}

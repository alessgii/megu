import { useEffect, useRef, useState } from "react";
import { useApp } from "../shared/app";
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
  // El menú guía cambia los mismos ajustes que el juego que tiene detrás.
  useChange(() => {
    const now = remember(key) as T;
    if (valid.includes(now)) set(now);
  });
  return [
    value,
    (v: T) => {
      remember(key, v);
      set(v);
      changed();
    },
  ] as const;
}
const changed = () => window.dispatchEvent(new Event("megu-setting"));
export function useChange(run: () => void) {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    const heard = () => live.current();
    window.addEventListener("megu-setting", heard);
    return () => window.removeEventListener("megu-setting", heard);
  }, []);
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
  changed();
}

// Efectos hechos al momento: no hay archivos de sonido.
let audio: AudioContext | undefined,
  master: GainNode | undefined,
  quiet = remember("quiet") === "1",
  loud = Math.min(100, Math.max(0, Number(remember("volume") ?? 100) || 0));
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
// Los ajustes han cambiado por fuera: se leen otra vez y todos se enteran.
export function reload() {
  quiet = remember("quiet") === "1";
  loud = Math.min(100, Math.max(0, Number(remember("volume") ?? 100) || 0));
  if (master) master.gain.value = force();
  if (remember("light") !== null) lean = remember("light") === "on";
  mark();
  changed();
}
export const hushed = () => quiet;
export function silence(on: boolean) {
  quiet = on;
  remember("quiet", on ? "1" : "0");
  changed();
}
// El volumen de Megu, de 0 a 100. El oído no es lineal: a la mitad debe sonar a la mitad.
export const volume = () => loud;
export const force = () => (loud / 100) ** 2;
export function setVolume(n: number) {
  loud = Math.min(100, Math.max(0, Math.round(n)));
  remember("volume", String(loud));
  if (master) master.gain.value = force();
  changed();
}
export function speaker() {
  if (quiet) return;
  try {
    if (!audio) {
      audio = new AudioContext();
      master = audio.createGain();
      master.gain.value = force();
      master.connect(audio.destination);
      // Todo lo que suena pasa por el volumen de Megu sin tener que saberlo.
      Object.defineProperty(audio, "destination", { value: master });
    }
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

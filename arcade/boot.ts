// El arranque del arcade: cuál toca, entero o corto, y dónde deja el logo.
import { roll } from "./intro";
import { calm, light, remember, speaker } from "./kit";
import { bootMegu } from "./megu-boot.js";
import { drawn } from "./scenes";
import type { Shelf } from "./stand";

export const boots = {
  megu: "Generaciones",
  canal: "Canal 3",
  cartucho: "Cartucho",
  autoprueba: "Autoprueba",
  random: "Aleatorio",
  none: "Ninguno",
};
export const spans = {
  daily: "Una vez al día",
  full: "Completa",
  short: "Corta",
};
export type Boot = keyof typeof boots;
export type Span = keyof typeof spans;
export const bootNames = Object.keys(boots) as Boot[],
  spanNames = Object.keys(spans) as Span[];

// El lienzo no pide la letra por su cuenta: hay que tenerla antes de pintar.
const letters = () =>
  void document.fonts.load('26px "Press Start 2P"').catch(() => {});
let towers: number[] | undefined;
// Se pide al pulsar Arcade en el menú y sale en cuanto el estante está montado.
export function greet(memory: number[]) {
  towers = memory;
  letters();
}
// Al azar, pero nunca dos veces seguidas el mismo.
function pick(which: Boot) {
  if (which !== "random") return which;
  const all = bootNames.filter(
      (b) => !["random", "none"].includes(b) && b !== remember("boot-last"),
    ),
    one = all[Math.floor(Math.random() * all.length)];
  remember("boot-last", one);
  return one;
}
function run(
  which: Boot,
  short: boolean,
  memory: number[],
  place: { logo?: HTMLElement; mark?: SVGElement },
  onReveal?: () => void,
  onDone?: () => void,
) {
  // Respeta el silencio de los juegos.
  const audio = speaker(),
    scene = drawn[which];
  if (scene) return roll(scene, { ...place, short, audio, onReveal, onDone });
  return bootMegu({
    ...place,
    font: '"Manrope Variable", system-ui, sans-serif',
    memory,
    short,
    sound: !!audio,
    audioContext: audio,
    onReveal,
    onDone,
  });
}
export function boot(shelf: Shelf, onReveal: () => void) {
  const memory = towers,
    chosen = remember("boot") as Boot | null,
    span = (remember("boot-span") as Span | null) ?? "daily",
    which = chosen && boots[chosen] ? chosen : "megu";
  towers = undefined;
  // En modo ligero solo sale si se ha elegido uno a propósito.
  if (!memory || which === "none" || (light() && !chosen)) {
    onReveal();
    return;
  }
  const today = new Date().toDateString(),
    short =
      span === "short" || (span === "daily" && remember("boot-day") === today);
  if (!short) remember("boot-day", today);
  return run(pick(which), short, memory, shelf, onReveal);
}
// Vista previa desde Ajustes. Sin estante a la vista, el logo no viaja: se funde.
export function preview(which: Boot, short: boolean, done: () => void) {
  if (which === "none") return void done();
  letters();
  const shelf = document.querySelector(".ma.vis"),
    logo = shelf?.querySelector<HTMLElement>(".ma-logo") ?? undefined,
    mark = logo?.querySelector("svg") ?? undefined;
  // El primero, con el movimiento reducido, no tiene nada que enseñar.
  if (which === "megu" && calm()) return void done();
  return run(
    pick(which),
    short,
    [0.3, 0.7, 1, 0.5, 0.2, 0.8, 0.6],
    { logo, mark },
    undefined,
    done,
  );
}

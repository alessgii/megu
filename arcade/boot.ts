import { light, speaker } from "./kit";
import type { Shelf } from "./megu-arcade.js";
import { bootMegu } from "./megu-boot.js";

// Entera la primera vez que se entra desde que se abrió Megu; luego, solo el final.
let seen = false,
  towers: number[] | undefined;
// Se pide al pulsar Arcade en el menú y sale en cuanto el estante está montado.
export function greet(memory: number[]) {
  towers = memory;
}
export function boot(shelf: Shelf, onReveal: () => void) {
  const memory = towers;
  towers = undefined;
  if (!memory || light()) {
    onReveal();
    return;
  }
  const audioContext = speaker(),
    short = seen;
  seen = true;
  return bootMegu({
    logo: shelf.logo,
    mark: shelf.mark,
    font: '"Manrope Variable", system-ui, sans-serif',
    memory,
    short,
    // Respeta el silencio de los juegos.
    sound: !!audioContext,
    audioContext,
    onReveal,
  });
}

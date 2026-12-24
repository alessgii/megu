import { speaker } from "./kit";
import { bootMegu } from "./megu-boot.js";

// Entera la primera vez que se entra desde que se abrió Megu; luego, solo el final.
let seen = false;
export function boot(memory: number[], onReveal: () => void) {
  const audioContext = speaker(),
    short = seen;
  seen = true;
  return bootMegu({
    logo: "header .brand",
    mark: "header .brand svg",
    font: '"Manrope Variable", system-ui, sans-serif',
    memory,
    short,
    // Respeta el silencio de los juegos.
    sound: !!audioContext,
    audioContext,
    onReveal,
  });
}

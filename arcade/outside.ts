import { useSyncExternalStore } from "react";

// ¿Hay un Megu Shell dibujando la guía por encima de todo? Solo en la consola de la TV.
let up = false;
export const outside = () => up;
export function shellIs(on: boolean) {
  if (up === on) return;
  up = on;
  window.dispatchEvent(new Event("megu-shell"));
}

function subscribe(changed: () => void) {
  window.addEventListener("megu-shell", changed);
  return () => window.removeEventListener("megu-shell", changed);
}

export const useOutside = () => useSyncExternalStore(subscribe, outside);

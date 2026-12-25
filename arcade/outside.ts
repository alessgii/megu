// ¿Hay un Megu Shell dibujando la guía por encima de todo? Solo en la consola de la TV.
let up = false;
export const outside = () => up;
export function shellIs(on: boolean) {
  if (up === on) return;
  up = on;
  window.dispatchEvent(new Event("megu-shell"));
}

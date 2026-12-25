// Los mandos, siempre con el orden estándar. Chromium entrega en bruto los que no conoce.
type Pad = { pressed: (button: number) => boolean; x: number; y: number };
// Posición de cada botón estándar en los dos órdenes habituales de Linux.
const hid = [0, 1, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, -1, -1, -1, -1, 12],
  xpad = [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10, -1, -1, -1, -1, 8];

export const translate = (
  p: Pick<Gamepad, "mapping" | "axes"> & {
    buttons: readonly { pressed: boolean }[];
  },
): Pad => {
  const [x = 0, y = 0] = p.axes,
    raw = p.mapping !== "standard" && p.axes.length === 8,
    order = !raw
      ? undefined
      : p.buttons.length >= 15
        ? hid
        : p.buttons.length === 11
          ? xpad
          : undefined;
  if (!order) return { pressed: (i) => !!p.buttons[i]?.pressed, x, y };
  // La cruceta llega como dos ejes.
  const [across, along] = p.axes.slice(6),
    cross = [along < -0.5, along > 0.5, across < -0.5, across > 0.5];
  return {
    pressed: (i) => cross[i - 12] ?? !!p.buttons[order[i]]?.pressed,
    x,
    y,
  };
};
export const pads = () =>
  [...(navigator.getGamepads?.() || [])].filter((p) => !!p).map(translate);

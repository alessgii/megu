// Rueda y dedo sobre el estante: cada gesto avanza un puesto, sin saltarse ninguno.
export type Way = [x: -1 | 0 | 1, y: -1 | 0 | 1];

// Un panel táctil sigue mandando avisos un segundo después de soltarlo, cada vez más flojos.
// Cuenta como otro gesto lo que llega tras una pausa o empuja claramente más que lo anterior.
export function wheeling(step: (way: Way) => void) {
  let last = 0,
    moved = 0,
    force = 0;
  return (
    e: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">,
    now: number,
  ) => {
    const across = Math.abs(e.deltaX) > Math.abs(e.deltaY),
      d = (across ? e.deltaX : e.deltaY) * (e.deltaMode ? 40 : 1),
      size = Math.abs(d);
    if (size < 4) return;
    // La rueda de un ratón da golpes sueltos y siempre iguales.
    const notch = size >= 100 && size === force,
      fresh =
        now - last > 160 ||
        (now - moved > 260 && (notch || size > force * 1.5 + 12));
    last = now;
    force = size;
    if (!fresh) return;
    moved = now;
    const by = d > 0 ? 1 : -1;
    step(across ? [by, 0] : [0, by]);
  };
}

export function swiping(e: HTMLElement, step: (way: Way) => void) {
  let at: [number, number] | undefined,
    swiped = false;
  e.addEventListener("pointerdown", (p) => {
    at = [p.clientX, p.clientY];
    swiped = false;
  });
  const end = (p: PointerEvent) => {
    if (!at) return;
    const x = p.clientX - at[0],
      y = p.clientY - at[1];
    at = undefined;
    if (Math.max(Math.abs(x), Math.abs(y)) < 40) return;
    swiped = true;
    // Al arrastrar hacia arriba sube lo de abajo.
    const by = (n: number) => (n > 0 ? -1 : 1);
    step(Math.abs(x) > Math.abs(y) ? [by(x), 0] : [0, by(y)]);
  };
  e.addEventListener("pointerup", end);
  e.addEventListener("pointercancel", () => (at = undefined));
  // Lo arrastrado no es además un clic sobre lo que quede debajo.
  return () => {
    const was = swiped;
    swiped = false;
    return was;
  };
}

// Rueda y dedo sobre el estante: cada gesto avanza un puesto, sin saltarse ninguno.
export type Way = [x: -1 | 0 | 1, y: -1 | 0 | 1];

// Un panel táctil sigue mandando avisos un segundo después de soltarlo, cada vez más flojos.
// Es otro empujón si la inercia ya había bajado y vuelve a tomar fuerza. La fuerza se mide en un
// rato y no entre dos avisos: con el equipo ocupado llegan tarde, juntos o sumados en uno.
const span = 120,
  // Menos que esto puede ser un atasco: sin otro empujón no cuenta como gesto nuevo.
  silence = 320;
export function pushing() {
  let recent: [now: number, d: number][] = [],
    top = 0,
    low = 0;
  return {
    // Lo recorrido en este rato, y si empieza otro empujón.
    feel(d: number, now: number) {
      recent = recent.filter(([at]) => now - at < span && at <= now);
      recent.push([now, d]);
      const sum = recent.reduce((all, [, d]) => all + d, 0),
        force = (Math.abs(sum) * 16) / span,
        again = low < top * 0.6 && force > low * 2 + 6;
      if (force >= top || again) top = low = force;
      else low = Math.min(low, force);
      return { sum, again };
    },
    // Tras una pausa se empieza de cero.
    rest() {
      recent = [];
      top = low = 0;
    },
  };
}
// Cuenta como otro gesto lo que llega tras una pausa o empuja de nuevo.
export function wheeling(step: (way: Way) => void) {
  const push = pushing();
  let last = 0,
    heard = 0,
    moved = 0,
    before = 0;
  return (
    e: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">,
    now: number,
  ) => {
    const across = Math.abs(e.deltaX) > Math.abs(e.deltaY),
      d = (across ? e.deltaX : e.deltaY) * (e.deltaMode ? 40 : 1),
      size = Math.abs(d),
      still = now - last > 160;
    if (now - heard > 160) push.rest();
    heard = now;
    const { again } = push.feel(d, now);
    if (size < 4) return;
    // La rueda de un ratón da golpes sueltos y siempre iguales.
    const notch = size >= 100 && size === before,
      fresh = still || (now - moved > 260 && (notch || again));
    last = now;
    before = size;
    if (!fresh) return;
    moved = now;
    const by = d > 0 ? 1 : -1;
    step(across ? [by, 0] : [0, by]);
  };
}

// Para el carrusel: hace falta recorrer un poco, y un gesto pasa uno solo aunque siga la inercia.
export function rolling(step: (way: 1 | -1) => void) {
  const push = pushing();
  let last = 0,
    fired = 0,
    done = 0;
  return (d: number, now: number) => {
    if (now - last > silence) {
      push.rest();
      done = fired = 0;
    }
    last = now;
    const { sum, again } = push.feel(d, now);
    if (fired && now - fired > 220 && again) {
      done = sum - d;
      fired = 0;
    }
    if (fired) return;
    done += d;
    if (Math.abs(done) < 50) return;
    fired = now;
    step(done > 0 ? 1 : -1);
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

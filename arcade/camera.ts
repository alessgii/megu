import type { Shelf } from "./stand";

const smooth = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const frame = () => new Promise(requestAnimationFrame);
const STEPS = 32;
// Lleva la cámara a la pantalla del aparato, o la aparta de ella. El juego viaja encajado en esa
// pantalla y aparece por el camino: al llegar no hay nada que cambiar.
// Todo se calcula antes de salir y son solo «transform» y «opacity»: lo mueve la tarjeta gráfica.
export async function fly(shelf: Shelf, room: HTMLElement, out: boolean) {
  const stage = room.querySelector<HTMLElement>("[data-screen]")!,
    { el, box, rect: s } = shelf.screen(),
    r = stage.getBoundingClientRect(),
    // Al entrar por una dirección, el estante puede no tener medidas todavía: un fundido.
    lost = !r.width || !s.width,
    small = (stage.dataset.screen === "cover" ? Math.max : Math.min)(
      s.width / r.width,
      s.height / r.height,
    ),
    sx = s.left + s.width / 2,
    sy = s.top + s.height / 2,
    rx = r.left + r.width / 2,
    ry = r.top + r.height / 2,
    // El panel del ajedrez viaja desde el sitio que tiene en el aparato hasta el suyo.
    panel =
      innerWidth > innerHeight
        ? room.querySelector<HTMLElement>("[data-panel]")
        : null,
    a = el.querySelector(".ma-panel")?.getBoundingClientRect(),
    f = panel?.getBoundingClientRect(),
    rooms: Keyframe[] = [],
    shells: Keyframe[] = [],
    panels: Keyframe[] = [];
  if (lost) return fade(room, out);
  for (let i = 0; i <= STEPS; i++) {
    const e = smooth(i / STEPS),
      g = Math.pow(small, 1 - e),
      k = Math.abs(1 - small) < 0.05 ? e : (g - small) / (1 - small),
      x = mix(sx, rx, k),
      y = mix(sy, ry, k),
      q = g / small;
    rooms.push({
      transform: `translate(${x - rx * g}px, ${y - ry * g}px) scale(${g})`,
    });
    shells.push({
      transform: `translate(${x - box.left - (sx - box.left) * q}px, ${y - box.top - (sy - box.top) * q}px) scale(${q})`,
    });
    if (a && f)
      panels.push({
        transform: `translate(${mix(r.left + (a.left - s.left) / small, f.left, e) - f.left}px, ${mix(r.top + (a.top - s.top) / small, f.top, e) - f.top}px) scale(${mix(a.width / small / f.width, 1, e)}, ${mix(a.height / small / f.height, 1, e)})`,
      });
  }
  const time: KeyframeAnimationOptions = {
    duration: out ? 700 : 850,
    direction: out ? "reverse" : "normal",
    fill: "both",
  };
  // Pintado de antemano, casi invisible: el primer cuadro del vuelo ya no cuesta nada.
  room.style.willChange = "transform, opacity";
  room.style.visibility = "visible";
  if (!out) {
    room.style.opacity = "0.002";
    await frame();
    await frame();
  }
  if (panel) panel.style.transformOrigin = "0 0";
  const all = [
    room.animate(rooms, time),
    room.animate(
      [
        { opacity: 0 },
        { opacity: 0, offset: 0.4 },
        { opacity: 1, offset: 0.68 },
        { opacity: 1 },
      ],
      time,
    ),
    el.animate(shells, time),
    ...(panel && panels.length ? [panel.animate(panels, time)] : []),
  ];
  await Promise.all(all.map((x) => x.finished.catch(() => {})));
  room.style.opacity = out ? "0" : "";
  room.style.willChange = "";
  for (const x of all) x.cancel();
}
// Sin viaje: un fundido corto.
export async function fade(room: HTMLElement, out: boolean) {
  room.style.visibility = "visible";
  const x = room.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 160,
    direction: out ? "reverse" : "normal",
    fill: "both",
  });
  await x.finished.catch(() => {});
  if (out) room.style.opacity = "0";
  x.cancel();
}

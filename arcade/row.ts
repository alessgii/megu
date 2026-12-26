// La fila de portadas de una consola. La elegida va al centro; dónde y cómo se ponen las demás
// lo decide row.css en cada consola, a partir de su distancia (--d) a la elegida.
// No tiene principio ni fin: los puestos son números sin límite y cada uno enseña el juego que le
// toca al dar la vuelta. Con pocos juegos, un mismo juego puede ocupar varios puestos.
import "./row.css";
import "./covers.css";
import { boxes, face } from "./covers";
import { titleOf, type Rom, type System } from "./sistemas-arcade";
import { calm } from "./kit";

export type Row = {
  el: HTMLElement;
  // Cambia la lista sin perder la elegida.
  set: (roms: Rom[]) => void;
  pick: (file: string) => boolean;
  step: (by: number) => boolean;
  // Avanza o retrocede cinco de golpe; con cinco o menos, de uno en uno.
  leap: (by: -1 | 1) => boolean;
  now: () => Rom | undefined;
  at: () => number;
  size: () => number;
  // La portada elegida: de ahí sale la cámara.
  cover: () => HTMLElement | undefined;
  layout: () => void;
};
type Tile = { el: HTMLButtonElement; look: string };
// Hueco para cada portada, en proporción al alto de la fila, y separación entre dos vecinas.
const spaces: Record<System, { tall: number; pitch: number }> = {
  neo: { tall: 0.77, pitch: 0.44 },
  super: { tall: 0.68, pitch: 0.64 },
  advance: { tall: 0.56, pitch: 0.44 },
  ps1: { tall: 0.6, pitch: 0.46 },
  n64: { tall: 0.55, pitch: 0.56 },
};

export function mountRow(
  system: System,
  opt: { onPick: () => void; onOpen: () => void },
): Row {
  const el = document.createElement("div");
  el.className = "ma-row";
  let roms: Rom[] = [],
    cur = 0;
  const tiles = new Map<number, Tile>(),
    wrap = (i: number) =>
      roms.length ? ((i % roms.length) + roms.length) % roms.length : 0;
  const clear = () => {
    for (const t of tiles.values()) t.el.remove();
    tiles.clear();
  };
  function make(spot: number): Tile {
    const e = document.createElement("button");
    e.className = "ma-tile";
    e.type = "button";
    e.tabIndex = -1;
    e.ondragstart = () => false;
    e.onclick = () => {
      if (spot === cur) return opt.onOpen();
      cur = spot;
      opt.onPick();
    };
    return { el: e, look: "" };
  }
  function layout() {
    const H = el.clientHeight,
      W = el.clientWidth;
    if (!H || !W) return;
    const { tall, pitch } = spaces[system],
      narrow = W < 700,
      ratio = boxes[system],
      high = Math.min(
        H * tall,
        (W * (narrow ? (ratio > 1 ? 0.8 : 0.58) : 0.5)) / ratio,
      ),
      step = (high / tall) * pitch * (narrow ? 0.86 : 1),
      // Solo existen las que caben en la pantalla y una más a cada lado.
      reach = Math.min(8, Math.ceil(W / 2 / (step * 0.8)) + 1),
      some = roms.length > 1 ? reach : 0,
      seen = new Set<number>();
    // También las necesita el aparato, que se ajusta a la portada elegida.
    const scene = el.closest<HTMLElement>(".ma-scene")!.style;
    scene.setProperty("--high", high + "px");
    scene.setProperty("--room", H + "px");
    scene.setProperty("--step", step + "px");
    for (let i = cur - some; i <= cur + some; i++) {
      const rom = roms[wrap(i)];
      if (!rom) continue;
      seen.add(i);
      let t = tiles.get(i);
      if (!t) {
        t = make(i);
        tiles.set(i, t);
        el.append(t.el);
      }
      const look = [rom.cover?.v, rom.cover?.own, rom.year, !!rom.left].join();
      if (t.look !== look) {
        t.look = look;
        const skin = document.createElement("span");
        skin.append(face(rom));
        t.el.replaceChildren(skin);
        if (rom.left) {
          const mark = document.createElement("em");
          mark.textContent = "A medias";
          skin.append(mark);
        }
        t.el.setAttribute(
          "aria-label",
          titleOf(rom) + (rom.left ? ", a medias" : ""),
        );
      }
      // Cada portada conserva su proporción dentro del mismo hueco.
      const own = rom.cover ? rom.cover.w / rom.cover.h : ratio,
        h = Math.min(high, (high * ratio * 1.04) / own),
        d = i - cur,
        s = t.el.style;
      s.width = h * own + "px";
      s.height = h + "px";
      s.zIndex = String(20 - Math.abs(d));
      s.setProperty("--d", String(d));
      s.setProperty("--a", String(Math.abs(d)));
      s.setProperty("--s", String(Math.sign(d)));
      // Las repetidas son decorado: quien no ve la pantalla oye cada juego una vez.
      t.el.ariaHidden =
        d > -roms.length / 2 && d <= roms.length / 2 ? null : "true";
      t.el.classList.toggle("now", !d);
      t.el.classList.toggle("edge", Math.abs(d) === reach);
    }
    for (const [i, t] of tiles)
      if (!seen.has(i)) {
        t.el.remove();
        tiles.delete(i);
      }
  }
  const row: Row = {
    el,
    set(list) {
      const file = roms[wrap(cur)]?.file,
        same =
          list.length === roms.length &&
          list.every((r, i) => r.file === roms[i].file);
      if (!same) {
        // Los puestos ya no enseñan lo mismo: se reparten de nuevo alrededor de la elegida.
        const i = list.findIndex((r) => r.file === file);
        cur = i >= 0 ? i : Math.min(wrap(cur), Math.max(0, list.length - 1));
        clear();
      }
      roms = list;
      layout();
    },
    pick(file) {
      const n = roms.length,
        i = roms.findIndex((r) => r.file === file);
      if (i < 0 || i === wrap(cur)) return false;
      // Por el lado más corto.
      const by = (i - wrap(cur) + n) % n;
      cur += by > n / 2 ? by - n : by;
      layout();
      return true;
    },
    step(by) {
      if (roms.length < 2) return false;
      cur += by;
      layout();
      return true;
    },
    leap(by) {
      if (!row.step(by * (roms.length > 5 ? 5 : 1))) return false;
      // Se mueven las portadas, no la fila: el foco de Megu Advance no sale de su pantalla.
      if (!calm())
        for (const t of tiles.values())
          t.el.animate(
            [{ translate: `${by * 12}vw`, opacity: 0.2 }, { translate: "0" }],
            { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
          );
      return true;
    },
    now: () => roms[wrap(cur)],
    at: () => wrap(cur),
    size: () => roms.length,
    cover: () => tiles.get(cur)?.el.firstElementChild as HTMLElement,
    layout,
  };
  return row;
}

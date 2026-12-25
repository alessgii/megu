// La fila de portadas de una consola. La elegida va al centro; dónde y cómo se ponen las demás
// lo decide row.css en cada consola, a partir de su distancia (--d) a la elegida.
import "./row.css";
import "./covers.css";
import { boxes, face } from "./covers";
import { titleOf, type Rom, type System } from "./consolas";

export type Row = {
  el: HTMLElement;
  // Cambia la lista sin perder la elegida.
  set: (roms: Rom[]) => void;
  pick: (file: string) => boolean;
  step: (by: number) => boolean;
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
};

export function mountRow(
  system: System,
  opt: { onPick: () => void; onOpen: () => void },
): Row {
  const el = document.createElement("div");
  el.className = "ma-row";
  let roms: Rom[] = [],
    cur = 0;
  const tiles = new Map<string, Tile>();
  function make(rom: Rom): Tile {
    const e = document.createElement("button");
    e.className = "ma-tile";
    e.type = "button";
    e.tabIndex = -1;
    e.ondragstart = () => false;
    e.onclick = () => {
      if (rom.file === roms[cur]?.file) opt.onOpen();
      else if (row.pick(rom.file)) opt.onPick();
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
      seen = new Set<string>();
    // También las necesita el aparato, que se ajusta a la portada elegida.
    const scene = el.closest<HTMLElement>(".ma-scene")!.style;
    scene.setProperty("--high", high + "px");
    scene.setProperty("--room", H + "px");
    scene.setProperty("--step", step + "px");
    for (let i = cur - reach; i <= cur + reach; i++) {
      const rom = roms[i];
      if (!rom) continue;
      seen.add(rom.file);
      let t = tiles.get(rom.file);
      if (!t) {
        t = make(rom);
        tiles.set(rom.file, t);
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
      t.el.classList.toggle("now", !d);
      t.el.classList.toggle("edge", Math.abs(d) === reach);
    }
    for (const [file, t] of tiles)
      if (!seen.has(file)) {
        t.el.remove();
        tiles.delete(file);
      }
  }
  const row: Row = {
    el,
    set(list) {
      const file = roms[cur]?.file,
        i = list.findIndex((r) => r.file === file);
      cur = i >= 0 ? i : Math.min(cur, Math.max(0, list.length - 1));
      roms = list;
      // Quien se guardó el juego anterior tiene que recibir el nuevo.
      for (const [f, t] of tiles) {
        if (!list.some((r) => r.file === f)) {
          t.el.remove();
          tiles.delete(f);
        }
      }
      layout();
    },
    pick(file) {
      const i = roms.findIndex((r) => r.file === file);
      if (i < 0 || i === cur) return false;
      cur = i;
      layout();
      return true;
    },
    step(by) {
      const i = Math.max(0, Math.min(roms.length - 1, cur + by));
      if (i === cur) return false;
      cur = i;
      layout();
      return true;
    },
    now: () => roms[cur],
    at: () => cur,
    size: () => roms.length,
    cover: () =>
      tiles.get(roms[cur]?.file)?.el.firstElementChild as HTMLElement,
    layout,
  };
  return row;
}

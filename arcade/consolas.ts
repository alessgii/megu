// Las consolas del estante: su aparato, su pantalla y la lista de juegos que enseñan.
import { useSyncExternalStore } from "react";
import type { Line, Spot } from "./lcd";
import { arcade } from "./neogeo";

export type System = "super" | "advance" | "neo" | "ps1" | "n64";
export type Rom = {
  file: string;
  // El nombre con el que lo abre el motor.
  as: string;
  system: System;
  size: number;
  left: number;
  // Su portada; null si no hay ninguna segura, y nada mientras se busca.
  cover?: { v: number; w: number; h: number; own: boolean } | null;
  year?: number;
};
type Look = {
  name: string;
  // Lo que pone en el aparato y en la cabecera de su pantalla.
  brand: string;
  kinds: string;
  accept: string;
  screen: [number, number];
  core: string;
  options: Record<string, string>;
  // En modo ligero, saltar cuadros antes que ir a tirones.
  lean?: Record<string, string>;
  // Hueco de la pantalla dentro del dibujo.
  w: number;
  h: number;
  hole: [number, number, number, number];
  size: number;
  colors: [string, string];
  body: string;
  ink: { back: string; line: string; bar: string; on: string; text: string };
  help: [string, string][];
};
export const systems: Record<System, Look> = {
  super: {
    name: "Megu Super",
    brand: "MEGU SUPER",
    kinds: ".SFC .SMC",
    accept: ".sfc,.smc,.fig,.zip",
    screen: [256, 224],
    core: "snes9x",
    options: { snes9x_overscan: "enabled", snes9x_aspect: "uncorrected" },
    w: 1000,
    h: 780,
    hole: [170, 52, 560, 490],
    size: 1.08,
    colors: ["#5c5a86", "#15142a"],
    body: "#c9c6d3",
    ink: {
      back: "#1b1840",
      line: "#241f55",
      bar: "#6a53c9",
      on: "#ffd45e",
      text: "#f3f0ff",
    },
    help: [
      ["FLECHAS", "CRUCETA"],
      ["X / Z", "A / B"],
      ["S / A", "X / Y"],
      ["Q / W", "L / R"],
      ["ENTER", "START"],
      ["SHIFT", "SELECT"],
      ["ESC", "PAUSA"],
    ],
  },
  advance: {
    name: "Megu Advance",
    brand: "MEGU ADVANCE",
    kinds: ".GBA .GBC .GB",
    accept: ".gba,.gbc,.gb,.zip",
    screen: [240, 160],
    core: "mgba",
    options: { mgba_skip_bios: "ON", mgba_sgb_borders: "OFF" },
    lean: { mgba_frameskip: "auto" },
    w: 1180,
    h: 620,
    hole: [320, 96, 540, 360],
    size: 0.98,
    colors: ["#0f7f8f", "#03222b"],
    body: "#2aa5b5",
    ink: {
      back: "#04303c",
      line: "#063b49",
      bar: "#0f8ea0",
      on: "#ff9d7a",
      text: "#eafcff",
    },
    help: [
      ["FLECHAS", "CRUCETA"],
      ["X / Z", "A / B"],
      ["Q / W", "L / R"],
      ["ENTER", "START"],
      ["SHIFT", "SELECT"],
      ["ESC", "PAUSA"],
    ],
  },
  neo: {
    name: "Megu Neo",
    brand: "MEGU NEO",
    kinds: ".ZIP",
    accept: ".zip",
    screen: [320, 224],
    core: "fbneo",
    options: {},
    lean: { "fbneo-frameskip-type": "Auto" },
    w: 900,
    h: 860,
    hole: [150, 158, 600, 420],
    size: 1.12,
    colors: ["#8a6a14", "#1c1203"],
    body: "#1b1a1f",
    ink: {
      back: "#0d0c10",
      line: "#17151c",
      bar: "#b3202f",
      on: "#f5c542",
      text: "#fff6e0",
    },
    help: [
      ["FLECHAS", "PALANCA"],
      ["Z / X", "A / B"],
      ["A / S", "C / D"],
      ["SHIFT", "MONEDA"],
      ["ENTER", "START"],
      ["ESC", "PAUSA"],
      ["2 JUGADORES", "SEGUNDO MANDO"],
    ],
  },
  // La abre un programa aparte: aquí no hay motor ni opciones suyas.
  ps1: {
    name: "Megu Station",
    brand: "MEGU STATION",
    kinds: "DATA/ROMS/PS1",
    accept: "",
    screen: [320, 200],
    core: "",
    options: {},
    w: 1000,
    h: 880,
    hole: [230, 62, 540, 338],
    size: 1.02,
    colors: ["#6f78b8", "#141a3a"],
    body: "#d9d7d0",
    ink: {
      back: "#11152c",
      line: "#181d3a",
      bar: "#4a5596",
      on: "#7fe0c3",
      text: "#f2f1ec",
    },
    help: [
      ["CRUCETA / PALANCA", "MOVER"],
      ["A / B", "EQUIS / CÍRCULO"],
      ["X / Y", "CUADRADO / TRIÁNGULO"],
      ["LB / RB", "L1 / R1"],
      ["LT / RT", "L2 / R2"],
    ],
  },
  // Cada juego es su propio programa.
  n64: {
    name: "Megu 64",
    brand: "MEGU 64",
    kinds: "DATA/ROMS/N64",
    accept: "",
    screen: [320, 200],
    core: "",
    options: {},
    w: 1000,
    h: 862,
    hole: [232, 66, 536, 335],
    size: 1.02,
    colors: ["#4f9fe6", "#12305e"],
    body: "#3b3e49",
    ink: {
      back: "#122a52",
      line: "#17325f",
      bar: "#2f6fd0",
      on: "#ffd23f",
      text: "#f4f8ff",
    },
    help: [
      ["PALANCA", "MOVER"],
      ["A / B", "A / B"],
      ["LT", "Z"],
      ["LB / RT", "L / R"],
      ["PALANCA DERECHA", "BOTONES C"],
      ["CRUCETA", "CRUCETA"],
    ],
  },
};
export const isSystem = (s: string): s is System => s in systems;

// ---------- Juegos guardados ----------
let roms: Rom[] | undefined,
  looking = 0;
const watchers = new Set<() => void>();
export async function refreshRoms() {
  try {
    const r = await fetch("/roms");
    if (!r.ok) return;
    roms = (await r.json()) as Rom[];
    for (const f of watchers) f();
    // Las portadas van llegando mientras el servidor las busca.
    clearTimeout(looking);
    if (roms.some((r) => r.cover === undefined && r.as !== BIOS))
      looking = window.setTimeout(() => void refreshRoms(), 2500);
  } catch {}
}
export function useRoms() {
  return useSyncExternalStore(
    (f) => {
      watchers.add(f);
      if (!roms) void refreshRoms();
      return () => watchers.delete(f);
    },
    () => roms,
  );
}
// El juego que se abre desde el principio aunque tenga partida.
export const begin = { fresh: "" };
const raw = { "content-type": "application/octet-stream" };
// Copia archivos en la carpeta de su consola y cuenta cómo ha ido.
export async function addRoms(all: File[], tell: (text: string) => void) {
  let good = 0,
    wrong = "",
    last = "";
  for (const [i, f] of all.entries()) {
    tell("Copiando " + (all.length > 1 ? i + 1 + " de " + all.length : f.name));
    try {
      const r = await fetch("/roms/" + encodeURIComponent(f.name), {
          method: "PUT",
          headers: raw,
          body: f,
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      good++;
      last = systems[d.system as System].name;
    } catch (e) {
      wrong ||= (e instanceof Error && e.message) || "No se pudo copiar";
    }
  }
  await refreshRoms();
  return {
    good,
    said:
      wrong ||
      (good > 1 ? good + " juegos guardados" : "Guardado") + " en " + last,
  };
}
// Pone una portada a mano o, sin imagen, vuelve a la de antes.
export async function putCover(rom: Rom, image?: File) {
  try {
    const r = await fetch(
      `/caratulas/${rom.system}/${encodeURIComponent(rom.file)}`,
      image
        ? { method: "PUT", headers: raw, body: image }
        : { method: "DELETE" },
    );
    if (!r.ok) throw new Error((await r.json()).error);
    await refreshRoms();
    return image ? "Portada cambiada" : "Portada de siempre";
  } catch (e) {
    return (e instanceof Error && e.message) || "No se pudo cambiar la portada";
  }
}
export const BIOS = "neogeo.zip";
export const gamesOf = (system: System) =>
  (roms || []).filter((r) => r.system === system && r.as !== BIOS);
export const hasBios = () => (roms || []).some((r) => r.as === BIOS);
const kof = /^kof(9[4-9]|200[0-3])/;
export function titleOf({ file, system }: Pick<Rom, "file" | "system">) {
  // Los de PS1 son carpetas: un punto en el nombre no es una extensión.
  const bare = system === "ps1" ? file : file.replace(/\.[^.]+$/, ""),
    known = system === "neo" && arcade(file);
  if (known)
    return (
      // Lo que va detrás del guion es adorno en los que ya llevan número.
      known.title.replace(/( '?\d\S*) - .*/, "$1") +
      (bare.toLowerCase() === known.set ? "" : " (" + bare.toLowerCase() + ")")
    );
  return (
    bare
      .replace(/\s*[([][^)\]]*[)\]]/g, "")
      .replace(/_/g, " ")
      // «Legend of Zelda, The - …»
      .replace(/^(.*?), (The|An?)\b/, "$2 $1")
      .replace(/\s+/g, " ")
      .trim() || bare
  );
}
// Las variantes de un juego de Neo Geo necesitan también el original.
export const parentOf = (file: string) => {
  const m = kof.exec(file);
  return m && file !== m[0] + ".zip" ? m[0] + ".zip" : undefined;
};

// ---------- Dibujo en píxeles, a la resolución de la consola ----------
type C = CanvasRenderingContext2D;
const letters = new Map<string, HTMLCanvasElement>();
export const upper = (s: string) =>
  s
    .replace(/ñ/gi, "N")
    .normalize("NFD")
    .replace(/[\u0300-\u036f¡¿]/g, "")
    .toUpperCase();
function write(
  c: C,
  s: string,
  x: number,
  y: number,
  color: string,
  align: "left" | "center" | "right" = "left",
) {
  s = upper(s);
  if (!s) return;
  let e = letters.get(color + s);
  if (!e) {
    e = document.createElement("canvas");
    e.width = s.length * 8;
    e.height = 8;
    const g = e.getContext("2d")!;
    g.font = '8px "Press Start 2P"';
    g.textBaseline = "top";
    g.fillStyle = color;
    g.fillText(s, 0, 0);
    // Sin medias tintas en los bordes.
    const d = g.getImageData(0, 0, e.width, 8);
    for (let i = 3; i < d.data.length; i += 4)
      d.data[i] = d.data[i] > 110 ? 255 : 0;
    g.putImageData(d, 0, 0);
    if (document.fonts.check('8px "Press Start 2P"')) {
      if (letters.size > 400) letters.clear();
      letters.set(color + s, e);
    }
  }
  const w = s.length * 8;
  c.drawImage(
    e,
    Math.round(align === "center" ? x - w / 2 : align === "right" ? x - w : x),
    y,
  );
}
const clip = (s: string, n: number) =>
  s.length > n ? s.slice(0, Math.max(1, n - 2)).trimEnd() + ".." : s;

export type Panel = {
  title: string;
  rows: Line[];
  cursor: number;
  // Texto debajo de la lista.
  note?: string[];
  // Avance de una descarga, de 0 a 1.
  done?: number;
  // Encima del juego en pausa: deja verlo detrás.
  over?: boolean;
  table?: [string, string][];
};
const STEP = 14;
export function drawPanel(c: C, system: System, p: Panel): Spot[] {
  const { ink, brand, screen } = systems[system],
    [W, H] = screen;
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, W, H);
  if (p.over) {
    // Pausa: una ventana sobre el cuadro congelado.
    const w = Math.min(176, W - 32),
      h = 30 + p.rows.length * STEP + 4,
      x = Math.round((W - w) / 2),
      y = Math.round((H - h) / 2);
    c.fillStyle = "#000000a6";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#000";
    c.fillRect(x + 3, y + 3, w, h);
    c.fillStyle = ink.on;
    c.fillRect(x, y, w, h);
    c.fillStyle = ink.back;
    c.fillRect(x + 2, y + 2, w - 4, h - 4);
    c.fillStyle = ink.bar;
    c.fillRect(x + 2, y + 2, w - 4, 16);
    write(c, p.title, W / 2, y + 6, ink.text, "center");
    return list(c, p, ink, x + 8, y + 26, w - 16, p.rows.length);
  }
  c.fillStyle = ink.back;
  c.fillRect(0, 0, W, H);
  // Trama diagonal muy leve.
  c.fillStyle = ink.line;
  for (let y = 0; y < H; y += 2)
    for (let x = (y * 1) % 16; x < W; x += 16) c.fillRect(x, y, 8, 2);
  c.fillStyle = ink.bar;
  c.fillRect(0, 0, W, 20);
  c.fillStyle = ink.on;
  c.fillRect(0, 20, W, 2);
  write(c, p.title || brand, W / 2, 6, ink.text, "center");
  const note = p.note || [],
    bottom = H - 6 - note.length * 12,
    fits = Math.max(1, Math.floor((bottom - 30) / STEP));
  if (p.table)
    p.table.forEach(([a, b], i) => {
      write(c, a, 14, 34 + i * STEP, ink.on);
      write(c, b, W - 14, 34 + i * STEP, ink.text, "right");
    });
  if (p.done !== undefined) {
    const w = W - 60,
      y = Math.round(H / 2);
    c.fillStyle = ink.on;
    c.fillRect(29, y - 1, w + 2, 12);
    c.fillStyle = ink.back;
    c.fillRect(30, y, w, 10);
    c.fillStyle = ink.bar;
    c.fillRect(32, y + 2, Math.round((w - 4) * p.done), 6);
  }
  note.forEach((s, i) =>
    write(c, s, W / 2, bottom + 2 + i * 12, ink.on, "center"),
  );
  return list(
    c,
    p,
    ink,
    12,
    p.table ? 34 + p.table.length * STEP + 4 : 32,
    W - 24,
    fits,
  );
}
function list(
  c: C,
  { rows, cursor }: Panel,
  ink: Look["ink"],
  x: number,
  y: number,
  w: number,
  fits: number,
): Spot[] {
  const from = Math.max(
      0,
      Math.min(rows.length - fits, cursor - Math.floor(fits / 2)),
    ),
    seen = rows.slice(from, from + fits);
  // Marcas de que hay más por arriba o por abajo.
  c.fillStyle = ink.on;
  for (let i = 0; i < 3; i++) {
    if (from) c.fillRect(x + w + 3 + i, y + 4 - i, 5 - i * 2, 1);
    if (from + fits < rows.length)
      c.fillRect(x + w + 3 + i, y + fits * STEP - 8 + i, 5 - i * 2, 1);
  }
  return seen.map((r, i) => {
    const at = y + i * STEP,
      on = from + i === cursor,
      value = r.value ? upper(r.value) : "",
      room = Math.floor((w - 16 - (value ? value.length * 8 + 8 : 0)) / 8);
    if (on) {
      c.fillStyle = ink.on;
      c.fillRect(x, at - 3, w, 13);
    }
    const color = on ? ink.back : ink.text;
    write(c, clip(upper(r.text), room), x + 8, at, color);
    if (value) write(c, value, x + w - 6, at, color, "right");
    return { id: r.id, box: [x, at - 3, w, 13] };
  });
}

// ---------- Portada ----------
export function coverConsole(system: System) {
  const canvas = document.createElement("canvas"),
    [w, h] = systems[system].screen;
  canvas.width = w;
  canvas.height = h;
  canvas.style.imageRendering = "pixelated";
  const draw = () =>
    drawPanel(canvas.getContext("2d")!, system, {
      title: systems[system].brand,
      rows: [],
      cursor: 0,
      note: gamesOf(system).length
        ? []
        : ["PON AQUI TUS JUEGOS", systems[system].kinds],
    });
  draw();
  void document.fonts.load('8px "Press Start 2P"').then(draw);
  return canvas;
}

// ---------- Aparatos ----------
const round = (x: number, y: number, r: number, fill: string, under: string) =>
  `<circle cx="${x}" cy="${y + 5}" r="${r}" fill="${under}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/><ellipse cx="${x - r * 0.25}" cy="${y - r * 0.4}" rx="${r * 0.45}" ry="${r * 0.22}" fill="#fff" fill-opacity=".35"/>`;
const label = (
  x: number,
  y: number,
  size: number,
  fill: string,
  text: string,
  more = "",
) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="800" text-anchor="middle" fill="${fill}" ${more}>${text}</text>`;
const cross = (x: number, y: number, a: number, fill: string, top: string) => {
  const d = (dy: number) =>
    `M${x - a / 2} ${y - a * 1.5 + dy}h${a}v${a}h${a}v${a}h${-a}v${a}h${-a}v${-a}h${-a}v${-a}h${a}Z`;
  return `<path d="${d(6)}" fill="${fill}" stroke="${fill}" stroke-width="10" stroke-linejoin="round"/><path d="${d(0)}" fill="${top}" stroke="${top}" stroke-width="10" stroke-linejoin="round"/><circle cx="${x}" cy="${y}" r="${a * 0.34}" fill="${fill}"/>`;
};
const art: Record<System, () => string> = {
  // Televisor de los noventa con la consola delante.
  super: () => `<defs>
<linearGradient id="msA" x2=".3" y2="1"><stop stop-color="#eceaf2"/><stop offset=".5" stop-color="#c9c6d3"/><stop offset="1" stop-color="#97939f"/></linearGradient>
<linearGradient id="msB" x2="0" y2="1"><stop stop-color="#dcd9e4"/><stop offset="1" stop-color="#a5a1b0"/></linearGradient></defs>
<path d="M92 34Q92 8 120 8H880Q908 8 908 34L900 590Q898 612 874 612H126Q102 612 100 590Z" fill="url(#msA)"/><path d="M98 36Q98 13 122 13H878Q902 13 902 36" fill="none" stroke="#fff" stroke-width="4" stroke-opacity=".8"/>
<rect x="136" y="26" width="628" height="548" rx="34" fill="#26242e"/><rect x="170" y="52" width="560" height="490" fill="#3b3945"/>
${label(450, 562, 15, "#a9a5ba", "megu visión", 'font-style="italic" letter-spacing="1.5"')}
<g fill="#8a8695">${Array.from({ length: 11 }, (_, i) => `<rect x="796" y="${66 + i * 16}" width="78" height="7" rx="3.5"/>`).join("")}</g>
${round(835, 300, 30, "#4b4757", "#2b2833")}<path d="M835 274v20" stroke="#e9e6f2" stroke-width="5" stroke-linecap="round"/>${round(835, 386, 30, "#4b4757", "#2b2833")}<path d="M818 368l12 13" stroke="#e9e6f2" stroke-width="5" stroke-linecap="round"/>
<g fill="#4b4757"><rect x="806" y="446" width="58" height="16" rx="8"/><rect x="806" y="474" width="58" height="16" rx="8"/></g><circle cx="835" cy="528" r="7" fill="#5b2230"/><circle class="ma-on" cx="835" cy="528" r="7" fill="#ff4d62"/>
<path d="M176 640H824Q846 640 850 660L866 746Q868 772 842 772H158Q132 772 134 746L150 660Q154 640 176 640Z" fill="url(#msB)"/><path d="M160 662Q164 646 180 646H820Q836 646 840 662" fill="none" stroke="#fff" stroke-width="3.500" stroke-opacity=".75"/>
<path d="M330 640H670L684 700H316Z" fill="#8a8598"/><rect x="352" y="652" width="296" height="22" rx="6" fill="#2d2a37"/>
<g><rect x="222" y="664" width="70" height="26" rx="8" fill="#7b6cd0"/><rect x="222" y="660" width="70" height="26" rx="8" fill="#9585ea"/><rect x="708" y="664" width="70" height="26" rx="8" fill="#7b6cd0"/><rect x="708" y="660" width="70" height="26" rx="8" fill="#9585ea"/></g>
<rect x="196" y="716" width="130" height="34" rx="9" fill="#6f6a7d"/><g fill="#2d2a37"><circle cx="222" cy="733" r="7"/><circle cx="244" cy="733" r="7"/><circle cx="278" cy="733" r="7"/><circle cx="300" cy="733" r="7"/></g><rect x="674" y="716" width="130" height="34" rx="9" fill="#6f6a7d"/><g fill="#2d2a37"><circle cx="700" cy="733" r="7"/><circle cx="722" cy="733" r="7"/><circle cx="756" cy="733" r="7"/><circle cx="778" cy="733" r="7"/></g>
${label(500, 744, 30, "#5b5570", "megu super", 'font-style="italic"')}<g><circle cx="352" cy="733" r="6" fill="#ea4a5c"/><circle cx="368" cy="733" r="6" fill="#f3c542"/><circle cx="632" cy="733" r="6" fill="#48b06a"/><circle cx="648" cy="733" r="6" fill="#4c7fe0"/></g>`,
  // Portátil apaisada, de plástico turquesa translúcido.
  advance: () => `<defs>
<linearGradient id="maA" x2=".3" y2="1"><stop stop-color="#6fdbe4"/><stop offset=".45" stop-color="#2aa5b5"/><stop offset="1" stop-color="#0c6675"/></linearGradient></defs>
<path d="M96 30Q180 0 300 4H880Q1000 0 1084 30L1100 90H80Z" fill="#0b4f5c"/>
<path d="M210 26H970Q1080 26 1130 96Q1180 180 1174 320Q1168 470 1096 548Q1040 604 960 604H220Q140 604 84 548Q12 470 6 320Q0 180 50 96Q100 26 210 26Z" fill="url(#maA)"/><path d="M212 32H968Q1072 32 1122 98" fill="none" stroke="#d6fbff" stroke-opacity=".8" stroke-width="4" stroke-linecap="round"/><path d="M210 32Q108 32 58 98" fill="none" stroke="#d6fbff" stroke-opacity=".8" stroke-width="4" stroke-linecap="round"/>
<path d="M300 58H880Q912 58 912 92V464Q912 520 846 526H334Q268 520 268 464V92Q268 58 300 58Z" fill="#10222a"/><rect x="320" y="96" width="540" height="360" fill="#33453f"/>
${label(590, 500, 25, "#8fd3dc", "megu advance", 'font-style="italic" letter-spacing="1"')}<circle cx="292" cy="150" r="8" fill="#4a2320"/><circle class="ma-on" cx="292" cy="150" r="8" fill="#ff7a5c"/>
${cross(142, 230, 46, "#0a3b46", "#e9f8fa")}
${round(1098, 196, 42, "#ff9d7a", "#0a3b46")}${round(990, 246, 42, "#ff9d7a", "#0a3b46")}<g fill="#0a4b58" font-size="22" font-weight="800" text-anchor="middle"><text x="1098" y="268">A</text><text x="990" y="318">B</text></g>
<g fill="#0a3b46"><rect x="112" y="402" width="62" height="24" rx="12"/><rect x="112" y="452" width="62" height="24" rx="12"/></g><g fill="#e9f8fa"><rect x="112" y="397" width="62" height="24" rx="12"/><rect x="112" y="447" width="62" height="24" rx="12"/></g><g fill="#d6fbff" font-size="13" font-weight="800" letter-spacing="1"><text x="184" y="415">START</text><text x="184" y="465">SELECT</text></g>
<path d="M972 440l22 60M996 432l22 60M1020 424l22 60M1044 416l22 60M1068 408l22 60" stroke="#0a4b58" stroke-width="9" stroke-linecap="round"/>`,
  // Consola de discos, redonda y clara, con su pantalla plegable abierta.
  ps1: () => `<defs>
<linearGradient id="mpA" x2="0" y2="1"><stop stop-color="#f4f2ec"/><stop offset=".55" stop-color="#d6d3ca"/><stop offset="1" stop-color="#a9a59b"/></linearGradient>
<linearGradient id="mpB" x2="0" y2="1"><stop stop-color="#c9c6bd"/><stop offset="1" stop-color="#8f8b82"/></linearGradient>
<linearGradient id="mpC" x2=".6" y2="1"><stop stop-color="#eceae3"/><stop offset="1" stop-color="#bcb8ae"/></linearGradient></defs>
<rect x="176" y="10" width="648" height="452" rx="44" fill="url(#mpA)"/><path d="M182 50Q184 15 222 15H778Q816 15 818 50" fill="none" stroke="#fff" stroke-width="4"/><rect x="204" y="36" width="592" height="390" rx="24" fill="#1a1b22"/><rect x="230" y="62" width="540" height="338" fill="#24262f"/>
${label(500, 448, 15, "#7b776e", "megu station", 'letter-spacing="3"')}<circle class="ma-on" cx="782" cy="443" r="6" fill="#4fd6a8"/>
<path d="M250 456H750V496H250Z" fill="#6f6b63"/><path d="M286 456v40M714 456v40" stroke="#55524b" stroke-width="6"/>
<path d="M150 486H850Q930 486 950 560L984 742Q992 800 930 800H70Q8 800 16 742L50 560Q70 486 150 486Z" fill="url(#mpA)"/><path d="M152 491H848Q926 491 945 560" fill="none" stroke="#fff" stroke-width="4"/><path d="M16 744Q8 860 92 868H908Q992 860 984 744Q990 800 930 800H70Q10 800 16 744Z" fill="url(#mpB)"/>
<ellipse cx="500" cy="636" rx="262" ry="122" fill="#a29e94"/><ellipse cx="500" cy="630" rx="262" ry="122" fill="url(#mpC)"/><ellipse cx="500" cy="630" rx="262" ry="122" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3"/><ellipse cx="500" cy="630" rx="196" ry="88" fill="none" stroke="#a29e94" stroke-width="4"/>
<path fill="#8d897f" d="M452 658 463 602h15l22 30 22-30h15l11 56h-17l-6-30-25 32-25-32-6 30Z"/>
<ellipse cx="146" cy="688" rx="62" ry="34" fill="#8f8b82"/><ellipse cx="146" cy="680" rx="62" ry="34" fill="#dfdcd4"/><path class="ma-on" d="M146 664v16" stroke="#3fae86" stroke-width="7" stroke-linecap="round"/><path d="M130 670a20 12 0 1 0 32 0" fill="none" stroke="#6f6b63" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="854" cy="688" rx="62" ry="34" fill="#8f8b82"/><ellipse cx="854" cy="680" rx="62" ry="34" fill="#dfdcd4"/><path d="M836 682h36l-18-16ZM836 690h36" fill="#6f6b63" stroke="#6f6b63" stroke-width="4" stroke-linejoin="round"/>
${[150, 560].map((x) => `<rect x="${x}" y="812" width="290" height="40" rx="12" fill="#5c5952"/><rect x="${x + 14}" y="820" width="118" height="24" rx="8" fill="#26272d"/><path d="M${x + 30} 832h86" stroke="#8b877c" stroke-width="5" stroke-dasharray="5 9"/><rect x="${x + 150}" y="823" width="126" height="18" rx="4" fill="#26272d"/>`).join("")}`,
  // Consola de cartuchos, oscura y de hombros caídos, con cuatro puertos y un televisor redondo.
  n64: () => `<defs>
<linearGradient id="m6A" x2="0" y2="1"><stop stop-color="#6b6f7e"/><stop offset=".5" stop-color="#454957"/><stop offset="1" stop-color="#282a34"/></linearGradient>
<linearGradient id="m6B" x2="0" y2="1"><stop stop-color="#3a3d49"/><stop offset="1" stop-color="#1b1c23"/></linearGradient></defs>
<path d="M214 8H786Q838 8 842 62L850 404Q850 466 788 468H212Q150 466 150 404L158 62Q162 8 214 8Z" fill="url(#m6A)"/><path d="M166 62Q170 14 216 14H784Q830 14 834 62" fill="none" stroke="#a9aec0" stroke-width="4"/><rect x="204" y="38" width="592" height="391" rx="46" fill="#14151b"/><rect x="232" y="66" width="536" height="335" rx="10" fill="#20222b"/>
${label(500, 454, 16, "#aeb3c6", "megu 64", 'letter-spacing="3"')}<circle class="ma-on" cx="786" cy="448" r="6" fill="#ff5a4d"/>
<path d="M330 468H670L700 500H300Z" fill="#1b1c23"/>
<path d="M190 500Q500 480 810 500Q862 504 890 546Q962 620 984 770Q990 846 936 850Q900 852 880 812H120Q100 852 64 850Q10 846 16 770Q38 620 110 546Q138 504 190 500Z" fill="url(#m6A)"/><path d="M112 548Q140 510 192 506Q500 486 808 506Q860 510 888 548" fill="none" stroke="#a9aec0" stroke-width="4"/>
<path d="M136 540Q290 566 312 672H688Q710 566 864 540Q848 504 810 500Q500 480 190 500Q152 504 136 540Z" fill="#fff" fill-opacity=".07"/>
<rect x="164" y="520" width="672" height="46" rx="18" fill="#23252e"/><rect x="178" y="527" width="644" height="31" rx="11" fill="#08090c"/>
<ellipse cx="196" cy="634" rx="60" ry="26" fill="#22242c"/><ellipse cx="196" cy="626" rx="60" ry="26" fill="#7d8192"/><path d="M196 614v13M183 620a18 9 0 1 0 26 0" fill="none" stroke="#23252e" stroke-width="5" stroke-linecap="round"/><ellipse cx="804" cy="634" rx="60" ry="26" fill="#22242c"/><ellipse cx="804" cy="626" rx="60" ry="26" fill="#7d8192"/><path d="M790 626a15 8 0 1 0 6-7" fill="none" stroke="#23252e" stroke-width="5" stroke-linecap="round"/>
<g transform="translate(420 622)"><path d="M0-24 25-12 0 0-25-12Z" fill="#ffd23f"/><path d="M-25-12 0 0V28L-25 16Z" fill="#2f9e58"/><path d="M25-12 0 0V28L25 16Z" fill="#2f6fd0"/><path d="M-17 1-8 5V15L-17 11Z" fill="#fff" fill-opacity=".85"/><path d="M17 1 8 5V15L17 11Z" fill="#fff" fill-opacity=".85"/></g>
<text x="458" y="637" font-size="38" fill="#f4f6fc" style="font-family:Fredoka,sans-serif;font-weight:700">megu 64</text>
<path d="M104 690H896Q922 690 926 720L930 806H70L74 720Q78 690 104 690Z" fill="url(#m6B)"/>
${["#e5484d", "#ffd23f", "#3fae6a", "#4c8df0"]
  .map((fill, i) => {
    const x = 194 + i * 204;
    return `<path d="M${x - 62} 712H${x + 62}Q${x + 66} 792 ${x} 796Q${x - 66} 792 ${x - 62} 712Z" fill="#0c0d11"/><path d="M${x - 50} 722H${x + 50}Q${x + 52} 782 ${x} 785Q${x - 52} 782 ${x - 50} 722Z" fill="#7d8192"/><path d="M${x - 36} 733H${x + 36}Q${x + 36} 771 ${x} 773Q${x - 36} 771 ${x - 36} 733Z" fill="#15161c"/><g fill="#c9ccd8"><circle cx="${x - 17}" cy="748" r="5"/><circle cx="${x}" cy="752" r="5"/><circle cx="${x + 17}" cy="748" r="5"/></g><rect x="${x - 26}" y="698" width="52" height="7" rx="3.500" fill="${fill}"/>`;
  })
  .join("")}`,
  // Mueble de salón recreativo.
  neo: () => `<defs>
<linearGradient id="mnA" x2="0" y2="1"><stop stop-color="#34323b"/><stop offset="1" stop-color="#131217"/></linearGradient>
<linearGradient id="mnB" x2="0" y2="1"><stop stop-color="#f7cf58"/><stop offset="1" stop-color="#c08d12"/></linearGradient></defs>
<path d="M40 0H860L846 640L900 846Q900 860 886 860H14Q0 860 0 846L54 640Z" fill="url(#mnA)"/><path d="M40 0L54 640L4 832M860 0L846 640L896 832" fill="none" stroke="#e0a91f" stroke-width="8"/>
<rect x="70" y="16" width="760" height="100" rx="10" fill="#5b1119"/><g class="ma-on"><rect x="70" y="16" width="760" height="100" rx="10" fill="#c2202f"/><path d="M70 90L830 36V60L70 114Z" fill="#fff" fill-opacity=".12"/></g><rect x="70" y="16" width="760" height="100" rx="10" fill="none" stroke="url(#mnB)" stroke-width="5"/>
<text x="450" y="93" font-size="76" text-anchor="middle" fill="#ffe08a" style="font-family:Anton,Impact,sans-serif" letter-spacing="5">MEGU NEO</text>
<path d="M92 128H808L796 628H104Z" fill="#08080a"/><rect x="126" y="140" width="648" height="456" rx="22" fill="#1d1c22"/><rect x="150" y="158" width="600" height="420" fill="#2b2a31"/>
<path d="M58 640H842L884 820H16Z" fill="#26242c"/><path d="M58 640H842L846 656H54Z" fill="url(#mnB)"/><path d="M16 820H884L890 836H10Z" fill="#0c0b0e"/>
${[
  [0, "#e23b4c"],
  [436, "#4c7fe0"],
]
  .map(
    ([x, ball]) =>
      `<ellipse cx="${+x + 122}" cy="776" rx="44" ry="17" fill="#0c0b0e"/><path d="M${+x + 122} 774V716" stroke="#c9c6d3" stroke-width="13" stroke-linecap="round"/>${round(+x + 122, 704, 31, String(ball), "#00000055")}` +
      [
        ["#e23b4c", "A", 212, 776],
        ["#f3c542", "B", 268, 744],
        ["#48b06a", "C", 328, 736],
        ["#4c7fe0", "D", 388, 744],
      ]
        .map(
          ([fill, name, dx, y]) =>
            round(+x + +dx, +y, 23, String(fill), "#0c0b0e") +
            label(+x + +dx, +y + 7, 19, "#16151a", String(name)),
        )
        .join(""),
  )
  .join("")}
<g><circle cx="424" cy="684" r="14" fill="#f4f1ea"/><circle cx="476" cy="684" r="14" fill="#f4f1ea"/><g fill="#16151a" font-size="15" font-weight="800" text-anchor="middle"><text x="424" y="690">1</text><text x="476" y="690">2</text></g></g>`,
};
export const shell = (system: System) => {
  const { w, h } = systems[system];
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" font-family="Manrope Variable,Manrope,system-ui,sans-serif">${art[system]()}</svg>`;
};

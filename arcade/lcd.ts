// Pantalla de 160×144 con cuatro tonos. Se dibuja en grises y aquí se convierte a la paleta.
import { cells, H, W, type Classic, type Piece } from "./classic";
import type { Kind } from "./tetris";
export const palettes = {
  green: {
    name: "Verde",
    tones: ["#b7c43c", "#86a031", "#48682c", "#1d3723"],
  },
  pocket: {
    name: "Gris",
    tones: ["#ccd0bd", "#949a87", "#54594b", "#1b1d19"],
  },
  unlit: {
    name: "GBA sin luz",
    tones: ["#7b8570", "#616a58", "#444b3d", "#282d23"],
  },
};
export type Palette = keyof typeof palettes;
export const WIDTH = 160,
  HEIGHT = 144;
const gray = ["#fff", "#aaa", "#555", "#000"];
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// Los cristales de antes tardaban en cambiar: queda una estela muy leve.
export function screen(canvas: HTMLCanvasElement) {
  const out = canvas.getContext("2d")!,
    page = document.createElement("canvas");
  page.width = canvas.width = WIDTH;
  page.height = canvas.height = HEIGHT;
  const c = page.getContext("2d", { willReadFrequently: true })!,
    image = out.createImageData(WIDTH, HEIGHT),
    old = new Float32Array(WIDTH * HEIGHT);
  return {
    c,
    show(palette: Palette, sharp = false) {
      const from = c.getImageData(0, 0, WIDTH, HEIGHT).data,
        tones = palettes[palette].tones.map(rgb),
        speed = sharp ? 1 : 0.55;
      for (let i = 0; i < old.length; i++) {
        const goal = Math.round((255 - from[i * 4]) / 85);
        const v = (old[i] += (goal - old[i]) * speed),
          a = tones[Math.floor(v)],
          b = tones[Math.min(3, Math.ceil(v))],
          t = v % 1;
        for (let k = 0; k < 3; k++)
          image.data[i * 4 + k] = a[k] + (b[k] - a[k]) * t;
        image.data[i * 4 + 3] = 255;
      }
      out.putImageData(image, 0, 0);
    },
  };
}
type C = CanvasRenderingContext2D;
const box = (
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  tone: number,
) => {
  c.fillStyle = gray[tone];
  c.fillRect(x, y, w, h);
};
// Cada pieza se reconoce por su trama, no por el color.
function brick(c: C, x: number, y: number, kind: Kind) {
  const fill = { I: 2, O: 0, T: 1, S: 2, Z: 0, J: 1, L: 2 }[kind];
  box(c, x, y, 8, 8, 3);
  box(c, x + 1, y + 1, 6, 6, fill);
  if (kind === "I") {
    for (const [a, b] of [
      [1, 2],
      [4, 1],
      [6, 4],
      [2, 5],
      [5, 6],
    ])
      box(c, x + a, y + b, 1, 1, 0);
  } else if (kind === "O") box(c, x + 3, y + 3, 2, 2, 3);
  else if (kind === "T") {
    box(c, x + 2, y + 2, 4, 4, 3);
    box(c, x + 3, y + 3, 2, 2, 0);
  } else if (kind === "S") box(c, x + 2, y + 2, 4, 4, 0);
  else if (kind === "Z") box(c, x + 2, y + 2, 4, 4, 3);
  else if (kind === "J") box(c, x + 3, y + 3, 2, 2, 3);
  else {
    box(c, x + 1, y + 1, 6, 1, 0);
    box(c, x + 1, y + 1, 1, 6, 0);
  }
}
function wall(c: C, x: number, y: number) {
  box(c, x, y, 8, 8, 1);
  box(c, x, y + 3, 8, 1, 3);
  box(c, x, y + 7, 8, 1, 3);
  box(c, x + 2, y, 1, 3, 3);
  box(c, x + 6, y + 4, 1, 3, 3);
}
export function text(
  c: C,
  s: string,
  x: number,
  y: number,
  align: CanvasTextAlign = "left",
  tone = 3,
) {
  c.font = '8px "Press Start 2P"';
  c.textBaseline = "top";
  c.textAlign = align;
  c.fillStyle = gray[tone];
  c.fillText(s, x, y);
}
function panel(c: C, y: number, h: number) {
  box(c, 105, y, 54, h, 3);
  box(c, 106, y + 1, 52, h - 2, 0);
  box(c, 106, y + h - 2, 52, 1, 2);
}
const LEFT = 16;
export function field(
  c: C,
  g: Classic,
  // Filas tapadas con ladrillo al perder.
  { frame, hidden, bricks }: { frame: number; hidden: boolean; bricks: number },
) {
  box(c, 0, 0, WIDTH, HEIGHT, 1);
  box(c, LEFT, 0, W * 8, HEIGHT, 0);
  for (let y = 0; y < H; y++) {
    wall(c, LEFT - 8, y * 8);
    wall(c, LEFT + W * 8, y * 8);
  }
  if (!hidden) {
    // Las filas completas parpadean antes de desaparecer.
    const blink = g.wait > 14 ? Math.floor(g.wait / 13) % 2 === 1 : false;
    g.rows.forEach((row, y) => {
      if (g.clearing.includes(y) && blink)
        return box(c, LEFT, y * 8, W * 8, 8, 1);
      if (g.clearing.length && g.wait <= 14 && g.clearing.includes(y)) return;
      row.forEach((k, x) => k && brick(c, LEFT + x * 8, y * 8, k));
    });
    if (g.piece)
      for (const [x, y] of cells(g.piece))
        brick(c, LEFT + x * 8, y * 8, g.piece.kind);
  }
  for (let y = H - bricks; y < H; y++)
    for (let x = 0; x < W; x++) wall(c, LEFT + x * 8, y * 8);
  panel(c, 4, 29);
  text(c, "PUNTOS", 132, 9, "center");
  text(c, String(g.score), 156, 20, "right");
  panel(c, 38, 26);
  text(c, "NIVEL", 132, 43, "center");
  text(c, String(g.level), 156, 53, "right");
  panel(c, 69, 26);
  text(c, "LINEAS", 132, 74, "center");
  text(c, String(g.lines), 156, 84, "right");
  panel(c, 100, 40);
  if (!hidden) {
    const p: Piece = { kind: g.next, turn: 0, x: 0, y: 0 },
      list = cells(p),
      xs = list.map(([x]) => x),
      ys = list.map(([, y]) => y),
      w = Math.max(...xs) - Math.min(...xs) + 1,
      h = Math.max(...ys) - Math.min(...ys) + 1;
    for (const [x, y] of list)
      brick(
        c,
        132 - w * 4 + (x - Math.min(...xs)) * 8,
        120 - h * 4 + (y - Math.min(...ys)) * 8,
        g.next,
      );
  }
  if (hidden && frame % 60 < 42) {
    text(c, "PAUSA", LEFT + W * 4, 64, "center");
  }
}
// Despegue: cuenta atrás de humo, subida y estrellas.
export function launch(c: C, size: number, frame: number, score: number) {
  box(c, 0, 0, WIDTH, HEIGHT, 0);
  const up = Math.max(0, frame - 110),
    lift = (up * up) / 90,
    shake = frame > 40 && up < 40 ? (frame >> 1) % 2 : 0,
    tall = [0, 26, 40, 58][size],
    wide = [0, 8, 12, 16][size],
    base = 122 - lift,
    x = 80 - wide / 2 + shake;
  for (let i = 0; i < 14; i++)
    box(c, (i * 47 + 13) % 160, (i * 29 + 7) % 84, 1 + (i % 2), 1 + (i % 2), 1);
  box(c, 0, 128, WIDTH, 16, 2);
  box(c, 0, 128, WIDTH, 1, 3);
  // Torre de lanzamiento.
  for (let y = 122; y > 118 - tall; y -= 6) {
    box(c, 104, y - 5, 1, 6, 3);
    box(c, 110, y - 5, 1, 6, 3);
    box(c, 104, y, 7, 1, 3);
  }
  box(c, 66, 125, 48, 3, 3);
  if (base > -20) {
    for (let i = 0; i < wide / 2; i++)
      box(c, x + i, base - tall - i * 2 + 1, wide - i * 2, 2, i % 3 ? 2 : 3);
    box(c, x, base - tall, wide, tall, 3);
    box(c, x + 1, base - tall + 1, wide - 2, tall - 2, 0);
    box(c, x + wide - 3, base - tall + 1, 2, tall - 2, 1);
    box(c, x, base - tall / 2, wide, 2, 3);
    box(c, x + wide / 2 - 2, base - tall + 5, 4, 4, 3);
    for (const side of [-1, 1])
      for (let i = 0; i < size + 2; i++)
        box(
          c,
          side < 0 ? x - i - 1 : x + wide + i,
          base - 8 + i * 2,
          1,
          9 - i,
          3,
        );
    if (frame > 40) {
      const long = 5 + size * 3 + (frame % 6);
      box(c, x + 1, base, wide - 2, long, 2);
      box(c, x + 3, base, wide - 6, long + 5, frame % 4 < 2 ? 0 : 1);
    }
  }
  // Humo que se abre por el suelo.
  if (frame > 40)
    for (let i = 0; i < 16; i++) {
      const age = (frame * 1.3 + i * 11) % 70;
      if (up > 70 && age < 40) continue;
      const r = 2 + age / 9;
      box(
        c,
        80 + (i % 2 ? 1 : -1) * age - r / 2,
        127 - r - (i % 3),
        r,
        r,
        i % 3 ? 1 : 2,
      );
    }
  if (frame > 175) {
    text(c, "¡DESPEGUE!", 80, 22, "center");
    text(c, score + " PUNTOS", 80, 36, "center");
  }
}

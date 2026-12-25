// Pantallas de cristal líquido: se dibuja en cuatro grises y aquí se convierte a la paleta.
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
  // La del teléfono: verde lima y una sola tinta.
  phone: {
    name: "Teléfono",
    tones: ["#a9c26a", "#8fa955", "#4d6130", "#1d2a12"],
  },
};
export type Palette = keyof typeof palettes;
export const WIDTH = 160,
  HEIGHT = 144;
const gray = ["#fff", "#aaa", "#555", "#000"];
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const layer = (w: number, h: number) => {
  const e = document.createElement("canvas");
  e.width = w;
  e.height = h;
  return e;
};
export type C = CanvasRenderingContext2D;
export type Lcd = ReturnType<typeof screen>;
export function screen(canvas: HTMLCanvasElement, w = WIDTH, h = HEIGHT) {
  const out = canvas.getContext("2d")!,
    c = layer(w, h).getContext("2d", { willReadFrequently: true })!,
    ink = layer(w, h),
    dark = layer(w, h),
    inks = ink.getContext("2d")!,
    darks = dark.getContext("2d")!,
    colors = inks.createImageData(w, h),
    shades = darks.createImageData(w, h),
    old = new Float32Array(w * h),
    seen = new Uint32Array(w * h);
  let settled = false,
    look = "";
  let grid: { k: number; tone: string; fill: CanvasPattern } | undefined;
  return {
    c,
    // `k` son los puntos reales de la pantalla que ocupa cada píxel: siempre un número entero.
    show(palette: Palette, k: number, effects: boolean, sharp = false) {
      const from = c.getImageData(0, 0, w, h).data,
        raw = new Uint32Array(from.buffer),
        now = palette + k + effects;
      // Si no ha cambiado nada, no se vuelve a pintar.
      let same = now === look;
      for (let i = 0; same && i < raw.length; i++) same = raw[i] === seen[i];
      if (same && settled) return;
      seen.set(raw);
      look = now;
      settled = true;
      const hex = palettes[palette].tones,
        tones = hex.map(rgb),
        // Los cristales de antes tardaban en cambiar: queda una estela muy leve.
        speed = sharp || !effects ? 1 : 0.55;
      for (let i = 0; i < old.length; i++) {
        const goal = Math.round((255 - from[i * 4]) / 85);
        old[i] += (goal - old[i]) * speed;
        if (Math.abs(goal - old[i]) < 0.02) old[i] = goal;
        else settled = false;
        const v = old[i],
          a = tones[Math.floor(v)],
          b = tones[Math.min(3, Math.ceil(v))],
          t = v % 1;
        for (let n = 0; n < 3; n++) {
          colors.data[i * 4 + n] = a[n] + (b[n] - a[n]) * t;
          shades.data[i * 4 + n] = tones[3][n];
        }
        colors.data[i * 4 + 3] = v < 0.02 ? 0 : 255;
        shades.data[i * 4 + 3] = v * 26;
      }
      inks.putImageData(colors, 0, 0);
      darks.putImageData(shades, 0, 0);
      if (canvas.width !== w * k || canvas.height !== h * k) {
        canvas.width = w * k;
        canvas.height = h * k;
      }
      out.imageSmoothingEnabled = false;
      out.fillStyle = hex[0];
      out.fillRect(0, 0, w * k, h * k);
      // La tinta flota sobre el fondo del cristal y proyecta su sombra.
      const off = Math.max(1, Math.round(k * 0.4));
      if (k > 1) out.drawImage(dark, off, off, w * k, h * k);
      out.drawImage(ink, 0, 0, w * k, h * k);
      if (effects && k > 2) {
        if (grid?.k !== k || grid.tone !== hex[0]) {
          const cell = layer(k, k),
            g = cell.getContext("2d")!;
          g.fillStyle = hex[0];
          g.globalAlpha = 0.24;
          g.fillRect(0, 0, k, 1);
          g.fillRect(0, 1, 1, k - 1);
          grid = { k, tone: hex[0], fill: out.createPattern(cell, "repeat")! };
        }
        out.fillStyle = grid.fill;
        out.fillRect(0, 0, w * k, h * k);
      }
    },
  };
}
export const box = (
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
export function text(
  c: C,
  s: string,
  x: number,
  y: number,
  align: CanvasTextAlign = "left",
  tone = 3,
  size = 8,
) {
  c.font = size + 'px "Press Start 2P"';
  c.textBaseline = "top";
  c.textAlign = align;
  c.fillStyle = gray[tone];
  // Centrar puede caer en medio píxel.
  if (align === "center") {
    c.textAlign = "left";
    x = Math.round(x - (s.length * size) / 2);
  }
  c.fillText(s, x, y);
}
// Recuadro de los menús: marco doble y sombra.
export function plate(c: C, x: number, y: number, w: number, h: number) {
  box(c, x + 2, y + 2, w, h, 2);
  box(c, x, y, w, h, 3);
  box(c, x + 1, y + 1, w - 2, h - 2, 0);
  box(c, x + 3, y + 3, w - 6, h - 6, 3);
  box(c, x + 4, y + 4, w - 8, h - 8, 0);
}
export type Line = { id: string; text: string; value?: string; dial?: boolean };
export type Spot = { id: string; box: [number, number, number, number] };
// Lista con flecha; devuelve dónde ha quedado cada línea para poder tocarla.
export function lines(
  c: C,
  rows: Line[],
  cursor: number,
  [x, y, w]: [number, number, number],
  step = 12,
): Spot[] {
  return rows.map((r, i) => {
    const at = y + i * step;
    if (i === cursor) {
      box(c, x, at - 2, w, 12, 3);
      if (w > 88)
        for (let n = 0; n < 4; n++) box(c, x + 3 + n, at + n, 1, 7 - n * 2, 0);
    }
    const tone = i === cursor ? 0 : 3;
    text(c, r.text, x + (w > 88 ? 10 : 2), at, "left", tone);
    if (r.value) text(c, r.value, x + w - 2, at, "right", tone);
    return { id: r.id, box: [x, at - 2, w, 12] };
  });
}

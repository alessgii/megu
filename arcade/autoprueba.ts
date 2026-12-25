// Autoprueba: la placa revisa memoria, colores y sonido, y del patrón de ajuste nace la M.
import {
  dice,
  drawM,
  INK,
  mix,
  out,
  RED,
  seg,
  smooth,
  traceM,
  type C,
  type Mark,
  type Scene,
} from "./intro.ts";

const T = { word: 6.1, fly: 6.95, end: 7.75, short: 4.45 },
  RAM = 0.35,
  COLOR = 2.1,
  SOUND = 3.25,
  GRID = 4.35,
  BORN = 4.95,
  COLS = 16,
  ROWS = 8,
  // La ficha que falla al principio y se arregla sola.
  BAD = 5 * COLS + 11,
  GREEN = "#5dff9b",
  tones = [
    [255, 64, 89],
    [255, 190, 60],
    [93, 255, 155],
    [80, 190, 255],
    [245, 240, 255],
  ],
  notes = [262, 330, 392, 523, 392, 659];

function say(
  c: C,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = "left",
) {
  c.font = `${size}px "Press Start 2P"`;
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(text, x, y);
}
function memory(c: C, t: number) {
  // Sigue contando un poco de más para que las últimas también se asienten.
  const done = Math.max(0, (t - RAM) / (COLOR - 0.35 - RAM)) * COLS * ROWS,
    count = Math.min(COLS * ROWS, Math.floor(done));
  say(c, "MEMORIA", -272, -130, 28, "#fff");
  say(
    c,
    String(count * 16).padStart(4, "0") + "K",
    272,
    -130,
    28,
    count === COLS * ROWS ? GREEN : "#fff",
    "right",
  );
  for (let i = 0; i < COLS * ROWS; i++) {
    const x = -272 + (i % COLS) * 34.2,
      y = -96 + Math.floor(i / COLS) * 34.2,
      age = done - i;
    let color = "#1d2a2c";
    if (age > 0) {
      const wrong = i === BAD && age < 26;
      color = wrong
        ? RED
        : age < 5
          ? "#e4fff0"
          : dice(i) > 0.5
            ? "#4fe08a"
            : "#3cc074";
    }
    c.fillStyle = color;
    c.fillRect(x, y, 31, 31);
  }
}
function colors(c: C, t: number, w: number, h: number) {
  // Cinco franjas en escalera: barren la memoria al entrar y destapan el sonido al irse.
  const band = h / tones.length;
  tones.forEach(([r, g, b], i) => {
    const from = w * smooth(seg(t, SOUND - 0.42 + i * 0.04, SOUND + i * 0.04)),
      to = w * out(seg(t, COLOR + i * 0.08, COLOR + i * 0.08 + 0.4));
    for (let n = 0; n < 8; n++) {
      const a = Math.max(from, (w * n) / 8),
        z = Math.min(to, (w * (n + 1)) / 8 + 0.7),
        k = (n + 1.5) / 8.5;
      if (z <= a) continue;
      c.fillStyle = `rgb(${r * k},${g * k},${b * k})`;
      c.fillRect(a, i * band, z - a, band + 0.7);
    }
  });
}
function sound(c: C, t: number) {
  say(c, "SONIDO", -272, -130, 28, "#fff");
  const step = (GRID - SOUND - 0.1) / notes.length,
    now = Math.floor((t - SOUND) / step);
  say(c, now >= notes.length - 1 ? "OK" : "", 272, -130, 28, GREEN, "right");
  // Cada nota deja su columna encendida: se ve la melodía entera.
  notes.forEach((_, i) => {
    const tall = [3, 4, 5, 7, 5, 8][i],
      up = out(seg(t, SOUND + i * step, SOUND + i * step + 0.14));
    for (let n = 0; n < 8; n++) {
      const lit = n < tall * up;
      c.fillStyle = lit
        ? n > 6
          ? RED
          : n > 4
            ? "#ffbe3c"
            : i === now
              ? "#c8ffe0"
              : GREEN
        : "#1d2a2c";
      c.fillRect(-272 + i * 92.8, 146 - n * 34.2, 80, 27);
    }
  });
}
function pattern(c: C, t: number, w: number, h: number, m: Mark) {
  // Los cuadros salen de la M: así sus bordes caen siempre en la rejilla.
  const s = m.h / 6,
    ox = m.x - Math.ceil(m.x / s) * s,
    oy = m.y - Math.ceil(m.y / s) * s,
    gone = smooth(seg(t, 5.55, T.word - 0.05)),
    far = Math.hypot(w, h) / 2,
    reach = out(seg(t, GRID, GRID + 0.55)) * far * 1.05;
  c.save();
  c.beginPath();
  c.arc(m.x, m.y, reach, 0, 7);
  c.clip();
  // Cuando nace la M, la rejilla se echa atrás.
  c.globalAlpha = (1 - gone) * mix(0.62, 0.26, smooth(seg(t, BORN, 5.5)));
  c.strokeStyle = "#aab6f0";
  c.lineWidth = Math.max(1.5, s * 0.035);
  c.beginPath();
  for (let x = ox; x < w + s; x += s) {
    c.moveTo(x, 0);
    c.lineTo(x, h);
  }
  for (let y = oy; y < h + s; y += s) {
    c.moveTo(0, y);
    c.lineTo(w, y);
  }
  c.stroke();
  // El círculo de geometría.
  c.globalAlpha = 1 - gone;
  c.lineWidth *= 2.4;
  c.strokeStyle = "#fff";
  c.beginPath();
  c.arc(m.x, m.y, s * 4.6, 0, 7);
  c.stroke();
  c.restore();
  if (t < BORN) return;
  // La M se enciende cuadro a cuadro, en diagonal, recortada con su forma.
  const wave = seg(t, BORN, 5.6) * 17;
  if (wave >= 17) return drawM(c, m.x, m.y, m.h);
  c.save();
  traceM(c, m.x, m.y, m.h);
  c.clip();
  for (let y = -3; y < 3; y++)
    for (let x = -5; x < 5; x++) {
      const k = Math.min(1, Math.max(0, (wave - (x + 5) - (2 - y)) / 2));
      if (!k) continue;
      c.fillStyle = k < 1 ? "#fff" : RED;
      c.fillRect(m.x + x * s - 0.5, m.y + y * s - 0.5, s + 1, s + 1);
    }
  c.restore();
}
function paint(c: C, t: number, w: number, h: number, m: Mark) {
  c.fillStyle = t < GRID ? "#0b1112" : INK;
  c.fillRect(0, 0, w, h);
  if (t >= GRID) return pattern(c, t, w, h, m);
  c.save();
  c.translate(w / 2, h / 2);
  const k = Math.min(w / 640, h / 430);
  c.scale(k, k);
  if (t < (COLOR + SOUND) / 2) memory(c, t);
  else sound(c, t);
  c.restore();
  if (t >= COLOR) colors(c, t, w, h);
  tube(c, w, h);
}
// El monitor de la máquina: líneas finas y las esquinas más oscuras.
let glass: { key: string; dim: CanvasGradient } | undefined;
function tube(c: C, w: number, h: number) {
  const key = w + "x" + h,
    step = Math.max(4, h / 180);
  if (glass?.key !== key) {
    const far = Math.hypot(w, h) / 2,
      dim = c.createRadialGradient(w / 2, h / 2, far * 0.45, w / 2, h / 2, far);
    dim.addColorStop(0, "#0000");
    dim.addColorStop(1, "#000000a6");
    glass = { key, dim };
  }
  c.fillStyle = "#00000040";
  for (let y = 0; y < h; y += step) c.fillRect(0, y, w, step * 0.4);
  c.fillStyle = glass.dim;
  c.fillRect(0, 0, w, h);
}

export const autoprueba: Scene = {
  times: T,
  back: INK,
  paint,
  score({ tone, noise }) {
    noise(0.05, 0.05, { hz: 1400, loud: 0.3 });
    tone(0.05, 0.25, 90, { to: 60, loud: 0.25 });
    // La memoria se cuenta con golpecitos que suben.
    const rows = (COLOR - 0.35 - RAM) / 16;
    for (let i = 0; i < 16; i++)
      tone(RAM + i * rows, 0.045, 520 + i * 26, {
        wave: "square",
        loud: 0.028,
      });
    tone(RAM + rows * 11.6, 0.13, 150, { to: 130, wave: "square", loud: 0.05 });
    tone(COLOR - 0.33, 0.2, 1047, { wave: "square", loud: 0.035 });
    tones.forEach((_, i) =>
      tone(COLOR + i * 0.09, 0.75 - i * 0.07, [196, 247, 294, 370, 440][i], {
        loud: 0.055,
        soft: 0.03,
      }),
    );
    const step = (GRID - SOUND - 0.1) / notes.length;
    notes.forEach((hz, i) => {
      tone(SOUND + i * step, 0.2, hz, { wave: "square", loud: 0.05 });
      tone(SOUND + i * step, 0.34, hz, { loud: 0.07 });
    });
    noise(GRID, 0.5, { hz: 700, to: 3600, loud: 0.05, soft: 0.1 });
    for (let i = 0; i < 9; i++)
      tone(BORN + i * 0.07, 0.1, 392 * 2 ** (i / 9), {
        wave: "square",
        loud: 0.026,
      });
    [262, 392, 523, 784].forEach((hz, i) =>
      tone(5.6 + i * 0.03, 1.4 - i * 0.12, hz, { loud: 0.075 }),
    );
    tone(5.6, 1.5, 65.4, { wave: "sine", loud: 0.17, soft: 0.02 });
    tone(T.word + 0.05, 0.8, 1047, { wave: "sine", loud: 0.05 });
    tone(T.fly + 0.55, 0.8, 523, { loud: 0.07 });
    tone(T.fly + 0.55, 0.8, 1047, { wave: "sine", loud: 0.04 });
  },
};

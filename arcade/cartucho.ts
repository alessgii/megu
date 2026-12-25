// Cartucho: se mete, no arranca, se sopla y a la segunda va.
import {
  back,
  dice,
  drawM,
  INK,
  mix,
  out,
  pill,
  RED,
  seg,
  smooth,
  type C,
  type Mark,
  type Scene,
} from "./intro.ts";

const T = { word: 6.35, fly: 7.15, end: 7.95, short: 4.85 },
  IN = 0.75, // toca fondo por primera vez
  FAIL = 1.0,
  UP = 1.95, // sale
  BLOW = 2.75,
  AGAIN = 4.75, // baja otra vez
  CLICK = 5.05,
  RISE = 5.4;
// El cartucho mide 200 × 190, con la etiqueta en 150 × 104. Las medidas salen de la ranura.
const paper = "#ffe9c9";

function cart(c: C) {
  c.fillStyle = "#4c465c";
  // Contactos
  pill(c, -74, 78, 148, 22, 3, "#2a2636");
  for (let i = 0; i < 12; i++)
    pill(c, -68 + i * 11.6, 82, 7, 18, 1.5, "#f0b93a");
  pill(c, -100, -95, 200, 178, 16, "#6b6480");
  pill(c, -100, -95, 200, 170, 16, "#8b84a3");
  // Estrías a los lados
  for (const x of [-94, 82])
    for (let i = 0; i < 8; i++) pill(c, x, -58 + i * 13, 12, 6, 3, "#6b6480");
  pill(c, -78, -80, 156, 114, 9, "#5c5570");
  pill(c, -75, -77, 150, 108, 7, paper);
  c.fillStyle = "#f5b82e";
  c.fillRect(-75, 14, 150, 9);
  c.fillStyle = "#2bb3a3";
  c.fillRect(-75, 5, 150, 9);
  // La flecha de «por aquí»
  c.beginPath();
  c.moveTo(-10, 46);
  c.lineTo(10, 46);
  c.lineTo(0, 60);
  c.fillStyle = "#5c5570";
  c.fill();
}
const MY = -36,
  MH = 62;

// Lo que sale en la tele cuando los contactos están sucios: cuadros sin sentido.
function garbage(c: C, w: number, h: number, t: number) {
  const n = 16,
    s = w / n,
    beat = Math.floor((t - FAIL) * 3),
    tones = ["#3b2a63", "#5b3b8f", "#7a2f55", "#2f5f73", "#3b2a63", "#241a3d"];
  c.fillStyle = "#241a3d";
  c.fillRect(0, 0, w, h);
  for (let y = 0; y * s < h; y++)
    for (let x = 0; x < n; x++) {
      const v = dice(x * 7 + y * 131 + (y % 3 === beat % 3 ? beat : 0) * 17);
      if (v < 0.45) continue;
      c.fillStyle = tones[Math.floor(v * 97) % tones.length];
      c.fillRect(x * s, y * s, s + 0.6, s + 0.6);
      if (v > 0.8) {
        c.fillStyle = "#c9b8ff40";
        c.fillRect(x * s, y * s + s / 2, s / 2, s / 2);
      }
    }
}

function paint(c: C, t: number, w: number, h: number, m: Mark) {
  const k = Math.min(w / 760, h / 620),
    floor = h / 2 + 118 * k,
    wrong = t >= FAIL && t < UP,
    good = smooth(seg(t, CLICK, CLICK + 0.35));
  // La luz del cuarto es la de la tele: turbia si falla, cálida cuando va.
  c.fillStyle = "#231a38";
  c.fillRect(0, 0, w, h);
  if (wrong) {
    c.save();
    c.globalAlpha =
      0.55 *
      smooth(seg(t, FAIL, FAIL + 0.15)) *
      (1 - smooth(seg(t, UP - 0.2, UP)));
    garbage(c, w, h, t);
    c.restore();
  }
  if (good > 0) {
    // Un sol de rayos anchos que sube desde la ranura.
    c.save();
    c.globalAlpha = good;
    c.fillStyle = "#f5b52e";
    c.fillRect(0, 0, w, h);
    c.translate(w / 2, floor - 60 * k);
    c.rotate((t - CLICK) * 0.12);
    c.fillStyle = "#ffc94f";
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(-0.13 * w, -1.3 * Math.max(w, h));
      c.lineTo(0.13 * w, -1.3 * Math.max(w, h));
      c.fill();
    }
    c.restore();
  }

  // El cartucho: dónde está y cuánto se inclina.
  const drop = (a: number, b: number) => seg(t, a, b) ** 2.2;
  let y = mix(-520, 0, drop(0.05, IN)),
    tilt = 0,
    x = 0,
    big = 1;
  if (t >= IN) y = -9 * Math.sin(Math.PI * seg(t, IN, IN + 0.16));
  if (wrong) x = 2.4 * Math.sin(t * 60) * (1 - seg(t, FAIL, FAIL + 0.3));
  if (t >= UP) {
    const up = back(seg(t, UP, UP + 0.45)),
      down = drop(AGAIN, CLICK);
    y = -210 * up * (1 - down);
    tilt =
      -0.16 *
      smooth(seg(t, UP + 0.2, BLOW - 0.1)) *
      (1 - smooth(seg(t, 4.3, 4.6)));
    big = 1 + 0.12 * up * (1 - down);
    // El soplido lo mueve de lado a lado, como una armónica.
    const puff = seg(t, BLOW, BLOW + 1.45);
    if (puff > 0 && puff < 1) x = 34 * Math.sin(puff * Math.PI * 2);
  }
  if (t >= CLICK) y = -7 * Math.sin(Math.PI * seg(t, CLICK, CLICK + 0.16));

  c.save();
  c.translate(w / 2, floor);
  c.scale(k, k);
  // Hueco de la ranura, detrás del cartucho.
  // La mesa, y el borde de atrás de la ranura.
  c.fillStyle = "#171027";
  c.fillRect(-3000, 128, 6000, 3000);
  c.globalAlpha = good;
  c.fillStyle = "#c9791f";
  c.fillRect(-3000, 128, 6000, 3000);
  c.globalAlpha = 1;
  pill(c, -126, -18, 252, 26, 9, "#14707a");
  pill(c, -114, -12, 228, 20, 5, "#0d0a14");
  c.save();
  c.beginPath();
  c.rect(-900, -1400, 1800, 1396);
  c.clip();
  c.translate(x, y - 48);
  c.rotate(tilt);
  c.scale(big, big);
  cart(c);
  const rise = smooth(seg(t, RISE, T.word - 0.08));
  if (t < RISE) drawM(c, 0, MY, MH);
  c.restore();
  breath(c, t);
  machine(c, t, wrong, good);
  c.restore();

  // La M se despega de la etiqueta y queda donde sigue el logo.
  if (t >= RISE) {
    const veil = smooth(seg(t, RISE + 0.1, T.word - 0.1));
    c.globalAlpha = veil;
    c.fillStyle = INK;
    c.fillRect(0, 0, w, h);
    c.globalAlpha = 1;
    drawM(
      c,
      mix(w / 2, m.x, rise),
      mix(floor + (MY - 48) * k, m.y, rise) - 30 * k * Math.sin(Math.PI * rise),
      Math.exp(mix(Math.log(MH * k), Math.log(m.h), rise)),
    );
  }
}
// El aire entra por la derecha en tres tirones y se lleva el polvo.
function breath(c: C, t: number) {
  const p = seg(t, BLOW, BLOW + 1.45);
  if (p <= 0 || t > BLOW + 2) return;
  c.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const a = ((t - BLOW) * 1.9 + dice(i)) % 1,
      y = -196 + i * 9 + 5 * Math.sin(a * 6 + i),
      fade = Math.sin(Math.PI * a) * (p < 1 ? 1 : 0);
    c.strokeStyle = `rgba(255,255,255,${0.75 * fade})`;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(300 - 210 * a, y);
    c.quadraticCurveTo(270 - 210 * a, y - 6, 240 - 210 * a, y);
    c.stroke();
  }
  for (let i = 0; i < 34; i++) {
    const age = t - BLOW - dice(i + 40) * 1.3;
    if (age < 0 || age > 0.9) continue;
    const e = out(age / 0.9);
    c.globalAlpha = 1 - age / 0.9;
    c.beginPath();
    c.arc(
      -30 + 80 * dice(i + 3) - (190 + 150 * dice(i)) * e,
      -158 + 26 * dice(i + 9) + (dice(i + 5) - 0.35) * 150 * e,
      3 + 6 * dice(i + 1) + 5 * e,
      0,
      7,
    );
    c.fillStyle = "#d9cdb8";
    c.fill();
  }
  c.globalAlpha = 1;
}
function machine(c: C, t: number, wrong: boolean, good: number) {
  // Una consola inventada: baja, turquesa, con una rueda de encendido y una rejilla.
  pill(c, -250, 126, 500, 14, 7, "#0d0a1455");
  for (const x of [-206, 146]) pill(c, x, 112, 60, 22, 8, "#0f4d57");
  pill(c, -270, -6, 540, 128, 56, "#14707a");
  pill(c, -270, -10, 540, 120, 56, "#25a5a8");
  pill(c, -232, -4, 464, 12, 6, "#5fd0c9");
  pill(c, -120, -10, 240, 16, 5, "#0f5963");
  for (let i = 0; i < 9; i++) pill(c, -62 + i * 15, 38, 7, 44, 3.5, "#14707a");
  // La rueda gira al encender, y vuelve a su sitio al sacar el cartucho.
  const turn =
    smooth(seg(t, IN + 0.08, FAIL)) * (1 - smooth(seg(t, UP - 0.15, UP))) +
    smooth(seg(t, CLICK + 0.02, CLICK + 0.2));
  c.beginPath();
  c.arc(-186, 57, 33, 0, 7);
  c.fillStyle = "#14707a";
  c.fill();
  c.beginPath();
  c.arc(-186, 53, 33, 0, 7);
  c.fillStyle = "#ffe9c9";
  c.fill();
  c.save();
  c.translate(-186, 53);
  c.rotate(-0.8 + 1.6 * turn);
  pill(c, -5, -28, 10, 30, 5, "#0f4d57");
  c.restore();
  // La luz parpadea despacio si falla y se queda fija cuando va.
  const on = good || (wrong && Math.sin((t - FAIL) * 13) > 0 ? 1 : 0);
  if (on) {
    const g = c.createRadialGradient(188, 55, 4, 188, 55, 52);
    g.addColorStop(0, "#fff0b8cc");
    g.addColorStop(1, "#ffd76a00");
    c.fillStyle = g;
    c.fillRect(130, 0, 116, 110);
  }
  c.beginPath();
  c.arc(188, 55, 12, 0, 7);
  c.fillStyle = on ? "#fff0b8" : "#0f4d57";
  c.fill();
}

export const cartucho: Scene = {
  times: T,
  back: INK,
  paint,
  score({ tone, noise }) {
    const clack = (at: number, loud: number) => {
      noise(at, 0.06, { hz: 1100, loud: 0.5 * loud });
      noise(at + 0.035, 0.04, { hz: 3200, loud: 0.3 * loud });
      tone(at, 0.13, 120, { to: 52, loud: 0.42 * loud });
    };
    noise(0.1, IN - 0.1, { hz: 500, to: 1600, loud: 0.05, soft: 0.2 });
    clack(IN, 1);
    // No arranca: dos notas que se caen, repetidas y desafinadas.
    [0, 0.42].forEach((d) => {
      tone(FAIL + d, 0.17, 196, { to: 185, wave: "square", loud: 0.045 });
      tone(FAIL + d + 0.18, 0.2, 139, { to: 121, wave: "square", loud: 0.045 });
    });
    noise(UP, 0.1, { hz: 900, loud: 0.25 });
    tone(UP + 0.02, 0.2, 180, { to: 420, wave: "sine", loud: 0.12 });
    // Tres soplidos
    [0, 0.5, 1].forEach((d, i) =>
      noise(BLOW + d, 0.44, {
        hz: 900 + i * 260,
        to: 1900 + i * 300,
        q: 1.4,
        loud: 0.24,
        soft: 0.11,
      }),
    );
    clack(CLICK, 1.2);
    // Y ahora sí.
    [330, 415, 494, 659].forEach((hz, i) => {
      tone(CLICK + 0.14 + i * 0.085, 0.16, hz, { wave: "square", loud: 0.045 });
      tone(CLICK + 0.14 + i * 0.085, 1.3 - i * 0.1, hz, { loud: 0.07 });
    });
    tone(CLICK + 0.14, 1.5, 82.4, { wave: "sine", loud: 0.17, soft: 0.02 });
    tone(RISE + 0.2, 0.7, 330, {
      to: 988,
      wave: "sine",
      loud: 0.05,
      soft: 0.08,
    });
    tone(T.word + 0.02, 0.8, 988, { wave: "sine", loud: 0.06 });
    tone(T.fly + 0.55, 0.8, 659, { loud: 0.07 });
    tone(T.fly + 0.55, 0.8, 1319, { wave: "sine", loud: 0.035 });
  },
};

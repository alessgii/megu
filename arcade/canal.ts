// Canal 3: una tele portátil busca la señal de Megu entre la nieve.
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

const T = { word: 5.55, fly: 6.45, end: 7.25, short: 4.25 },
  ON = 0.4,
  TWO = 1.75,
  THREE = 2.95,
  LOCK = 4.7,
  // La tele mide 400 × 290; el cristal, su sitio dentro de ella.
  G = { x: 36, y: 38, w: 244, h: 214 };

// Nieve ya hecha: tres hojas que se van turnando.
let snow: HTMLCanvasElement[] | undefined, air: HTMLCanvasElement | undefined;
function flakes() {
  return (snow ??= [0, 1, 2].map((n) => {
    const e = document.createElement("canvas"),
      c = e.getContext("2d")!;
    e.width = 122;
    e.height = 107;
    const d = c.createImageData(122, 107);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = 26 + dice(i + n * 9e4) ** 2 * 150;
      d.data.set([v, v, v * 1.06, 255], i);
    }
    c.putImageData(d, 0, 0);
    return e;
  }));
}
// Lo que emite cada canal, sin la nieve.
function show(c: C, t: number) {
  const { w, h } = G;
  if (t < TWO) {
    c.fillStyle = "#26262b";
    c.fillRect(0, 0, w, h);
  } else if (t < THREE) {
    // Una carta de ajuste mal sintonizada: las franjas se tumban.
    const lean = 60 + 30 * Math.sin(t * 5);
    [
      "#e8e2d2",
      "#e0b73a",
      "#48b3a8",
      "#4f9a4a",
      "#b84a8b",
      "#c23b3b",
      "#33489c",
    ].forEach((color, i) => {
      const a = i * 36 - 20;
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(a + lean, 0);
      c.lineTo(a + lean + 37, 0);
      c.lineTo(a - lean + 37, h);
      c.lineTo(a - lean, h);
      c.fill();
    });
  } else {
    c.fillStyle = INK;
    c.fillRect(0, 0, w, h);
    // Con la antena mal puesta, la M se ve doble y da vueltas de abajo arriba.
    const off = 1 - smooth(seg(t, 3.6, LOCK)),
      turn = h * (2.6 * off * off + 0.0001),
      y = h / 2 + (turn % h);
    for (const dy of [0, -h]) {
      c.globalAlpha = 0.3 * off;
      drawM(c, w / 2 + 26 * off, y + dy, 118, "#7de0ff");
      c.globalAlpha = 1;
      drawM(c, w / 2, y + dy, 118);
      c.fillStyle = "#08070a";
      if (off > 0.01) c.fillRect(0, y + dy + h / 2 - 5, w, 10);
    }
  }
}
function paint(c: C, t: number, w: number, h: number, m: Mark) {
  const near = smooth(seg(t, LOCK + 0.1, T.word - 0.05)),
    s0 = Math.min((w * 0.78) / 400, (h * 0.6) / 290),
    s1 = Math.max(w / G.w, h / G.h) * 1.35,
    s = Math.exp(mix(Math.log(s0), Math.log(s1), near)),
    // Se acerca al centro del cristal, no al de la tele.
    k = (s - s0) / (s1 - s0),
    cx = mix(200, G.x + G.w / 2, Math.min(1, near * 1.6)),
    cy = mix(120, G.y + G.h / 2, Math.min(1, near * 1.6));
  const lit = out(seg(t, ON + 0.05, ON + 0.5));

  // La pared, con la luz de la pantalla.
  c.fillStyle = "#1d1730";
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(w / 2, h / 2);
  c.scale(s, s);
  c.translate(-cx, -cy);
  if (k < 0.9) {
    const glow = c.createRadialGradient(160, 140, 60, 160, 140, 420);
    const flick = 0.42 + 0.05 * Math.sin(t * 11);
    glow.addColorStop(0, `rgba(150,140,220,${flick * lit})`);
    glow.addColorStop(1, "rgba(150,140,220,0)");
    c.fillStyle = glow;
    c.fillRect(-900, -700, 2200, 1700);
    // La mesa.
    c.fillStyle = "#120d1f";
    c.fillRect(-2000, 306, 4400, 1200);
    c.fillStyle = "#2c2247";
    c.fillRect(-2000, 306, 4400, 5);
    body(c, t);
  }
  // El cristal
  c.save();
  pill(c, G.x, G.y, G.w, G.h, mix(34, 4, k), "#0b0a0e");
  c.clip();
  const open = seg(t, ON, ON + 0.3);
  if (open > 0) {
    c.translate(G.x + G.w / 2, G.y + G.h / 2);
    // Al encender, la imagen sale de una línea.
    c.scale(Math.min(1, open * 2.4), Math.max(0.012, out(seg(open, 0.45, 1))));
    c.translate(-G.w / 2, -G.h / 2);
    picture(c, t, near);
  }
  c.restore();
  if (k < 0.5) {
    // Brillo del vidrio, que se queda atrás al acercarse.
    c.globalAlpha = 1 - k * 2;
    c.beginPath();
    c.moveTo(62, 50);
    c.quadraticCurveTo(48, 54, 48, 96);
    c.lineTo(60, 92);
    c.quadraticCurveTo(62, 64, 96, 50);
    c.fillStyle = "#ffffff2b";
    c.fill();
    c.globalAlpha = 1;
  }
  c.restore();
  if (t >= LOCK) {
    // Ya con señal, la M se dibuja nítida y termina donde sigue el logo.
    const x = w / 2 + (G.x + G.w / 2 - cx) * s,
      y = h / 2 + (G.y + G.h / 2 - cy) * s;
    drawM(
      c,
      mix(x, m.x, near),
      mix(y, m.y, near),
      Math.exp(mix(Math.log(118 * s0), Math.log(m.h), near)),
    );
  }
}
function picture(c: C, t: number, near: number) {
  const { w, h } = G,
    // Cada canal entra con más nieve de la que se queda.
    weak =
      t < TWO
        ? 1
        : t < THREE
          ? 0.42 + 0.5 * (1 - seg(t, TWO, TWO + 0.35))
          : t < LOCK
            ? 0.12 + 0.6 * (1 - smooth(seg(t, THREE, 4.3)))
            : 0.12 * (1 - seg(t, LOCK, LOCK + 0.3));
  if (t >= LOCK) {
    c.fillStyle = INK;
    c.fillRect(0, 0, w, h);
  } else {
    if (!air) {
      air = document.createElement("canvas");
      air.width = G.w;
      air.height = G.h;
    }
    const a = air.getContext("2d")!;
    show(a, t);
    // Sin sincronismo, las líneas se corren hacia los lados.
    const tear =
        t < THREE
          ? 9 * weak
          : 34 * (1 - smooth(seg(t, THREE, LOCK - 0.15))) ** 2,
      strip = 6;
    c.fillStyle = "#0b0a0e";
    c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += strip) {
      const dx =
        tear * Math.sin(y * 0.045 + t * 7) * Math.sin(y * 0.013 - t * 3);
      c.drawImage(air, 0, y, w, strip, dx, y, w, strip + 0.5);
    }
  }
  if (weak > 0.01) {
    c.globalAlpha = weak * 0.8;
    c.imageSmoothingEnabled = false;
    const n = Math.floor(t * 18);
    c.drawImage(
      flakes()[n % 3],
      -8 * dice(n),
      -8 * dice(n + 7),
      w + 16,
      h + 16,
    );
    c.imageSmoothingEnabled = true;
    c.globalAlpha = 1;
  }
  if (near < 1) {
    c.fillStyle = `rgba(0,0,0,${0.2 * (1 - near)})`;
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.6);
    const edge = c.createRadialGradient(w / 2, h / 2, 90, w / 2, h / 2, 175);
    edge.addColorStop(0, "#0000");
    edge.addColorStop(1, `rgba(0,0,0,${0.62 * (1 - near)})`);
    c.fillStyle = edge;
    c.fillRect(0, 0, w, h);
  }
  // El número del canal
  if (t > ON + 0.35 && t < LOCK + 0.35) {
    c.font = '26px "Press Start 2P"';
    c.textAlign = "right";
    c.fillStyle = "#8dff9a";
    c.fillText(t < TWO ? "1" : t < THREE ? "2" : "3", w - 20, 46);
  }
}
function body(c: C, t: number) {
  // Antena: se recoloca hasta que la señal entra.
  const seek = smooth(seg(t, 3.5, 4.1)) - 0.5 * smooth(seg(t, 4.2, 4.6)),
    rod = (x: number, y: number) => {
      c.beginPath();
      c.moveTo(200, 4);
      c.lineTo(x, y);
      c.lineWidth = 4;
      c.lineCap = "round";
      c.strokeStyle = "#c9c4d6";
      c.stroke();
      c.beginPath();
      c.arc(x, y, 5, 0, 7);
      c.fillStyle = "#fff";
      c.fill();
    };
  rod(110 + 26 * seek, -92 - 10 * seek);
  rod(262 + 62 * seek, -104 + 26 * seek);
  pill(c, 172, -9, 56, 18, 9, "#3a3344");
  // Patas y sombra
  c.fillStyle = "#0a0713";
  c.fillRect(12, 304, 376, 7);
  c.fillStyle = "#4a2411";
  for (const x of [52, 320]) {
    c.beginPath();
    c.moveTo(x, 284);
    c.lineTo(x + 28, 284);
    c.lineTo(x + 22, 306);
    c.lineTo(x + 6, 306);
    c.fill();
  }
  pill(c, 0, 4, 400, 286, 38, "#b9471f");
  pill(c, 0, 0, 400, 280, 38, "#f2743c");
  pill(c, 10, 7, 380, 40, 30, "#ff9159");
  pill(c, 8, 16, 384, 256, 32, "#f2743c");
  pill(c, 20, 22, 276, 246, 46, "#2a2230");
  pill(c, 27, 29, 262, 232, 40, "#16121c");
  // Los mandos: arriba el canal, que se gira a golpes
  const turn =
      0.7 * back(seg(t, TWO - 0.14, TWO + 0.08)) * +(t > TWO - 0.14) +
      0.7 * back(seg(t, THREE - 0.14, THREE + 0.08)) * +(t > THREE - 0.14),
    knob = (y: number, r: number, angle: number) => {
      c.beginPath();
      c.arc(347, y + 3, r, 0, 7);
      c.fillStyle = "#8f3414";
      c.fill();
      c.beginPath();
      c.arc(347, y, r, 0, 7);
      c.fillStyle = "#fff3df";
      c.fill();
      c.save();
      c.translate(347, y);
      c.rotate(angle);
      pill(c, -4, -r + 3, 8, r, 4, "#3a2a22");
      c.restore();
    };
  for (let i = 0; i < 7; i++) {
    const a = -1.4 + i * 0.7;
    c.beginPath();
    c.arc(347 + 36 * Math.sin(a), 76 - 36 * Math.cos(a), 2.4, 0, 7);
    c.fillStyle = "#fff3df";
    c.fill();
  }
  knob(76, 27, -0.7 + turn);
  knob(148, 18, 0.9 * out(seg(t, ON - 0.15, ON)) - 0.9);
  c.fillStyle = "#8f3414";
  for (let i = 0; i < 6; i++) pill(c, 318, 192 + i * 11, 58, 5, 2.5, "#8f3414");
}

export const canal: Scene = {
  times: T,
  back: INK,
  paint,
  score({ tone, noise }) {
    const clunk = (at: number) => {
      noise(at, 0.05, { hz: 1500, loud: 0.3 });
      tone(at, 0.09, 150, { to: 70, loud: 0.3 });
    };
    clunk(ON - 0.05);
    tone(ON, 0.5, 60, { to: 5200, wave: "sine", loud: 0.02 });
    noise(ON + 0.1, TWO - ON - 0.1, { hz: 3600, loud: 0.07, soft: 0.1 });
    clunk(TWO - 0.05);
    // El segundo canal tararea torcido.
    tone(TWO, 0.55, 420, { to: 520, wave: "sine", loud: 0.05, soft: 0.05 });
    tone(TWO + 0.5, 0.65, 500, {
      to: 340,
      wave: "sine",
      loud: 0.05,
      soft: 0.05,
    });
    noise(TWO, THREE - TWO, { hz: 2600, loud: 0.045, soft: 0.05 });
    clunk(THREE - 0.05);
    noise(THREE, LOCK - THREE + 0.05, {
      hz: 4200,
      to: 900,
      loud: 0.06,
      soft: 0.1,
    });
    // Tres vueltas de la imagen, cada una más lenta y más cerca de la nota.
    [3.1, 3.42, 3.86].forEach((at, i) =>
      tone(at, 0.3, 200 + i * 30, {
        to: 280 + i * 46,
        wave: "sine",
        loud: 0.08,
      }),
    );
    [294, 370, 440, 587].forEach((hz, i) => {
      tone(LOCK + i * 0.07, 1.5 - i * 0.1, hz, { loud: 0.085 });
      tone(LOCK + i * 0.07, 0.5, hz * 2, { wave: "sine", loud: 0.03 });
    });
    tone(LOCK, 1.6, 73.4, { wave: "sine", loud: 0.16, soft: 0.03 });
    tone(T.word + 0.05, 0.9, 880, { wave: "sine", loud: 0.05 });
    tone(T.fly + 0.55, 0.8, 587, { loud: 0.07 });
    tone(T.fly + 0.55, 0.8, 1175, { wave: "sine", loud: 0.04 });
  },
};

// Lo que comparten los arranques dibujados: el reloj, el sonido, saltarlos y dejar el logo en su
// sitio del estante. Cada escena solo pinta y pone sus notas.

export type C = CanvasRenderingContext2D;
export type Sheet = {
  // Segundos en los que la M ya está sola, empieza el viaje al estante y termina.
  word: number;
  fly: number;
  end: number;
  // Dónde empieza la versión corta.
  short: number;
};
// La M del logo en el centro: la escena tiene que acabar con ella ahí.
export type Mark = { x: number; y: number; h: number };
export type Scene = {
  times: Sheet;
  back: string;
  paint: (c: C, t: number, w: number, h: number, m: Mark) => void;
  score: (band: Band) => void;
};

// ---------- Números ----------
export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const seg = (t: number, a: number, b: number) =>
  clamp((t - a) / (b - a));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => x * x * (3 - 2 * x);
export const out = (x: number) => 1 - (1 - x) ** 3;
export const back = (x: number) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
// Azar que sale siempre igual.
export const dice = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const RED = "#ff4059",
  INK = "#17141c";
const path =
  "M48 336 112 68H182L238 188 304 68H374L430 336H332L304 216 238 344 170 214 144 336Z";
// Deja el contorno de la M como trazo actual, para recortar con él.
export function traceM(c: C, x: number, y: number, h: number) {
  const k = h / 276,
    points: [number, number][] = [];
  // Todos los tramos son rectos; «H» solo trae la x.
  for (const [, op, rest] of path.matchAll(/([MHL ])?([\d. ]+)/g)) {
    const v = rest.trim().split(/\s+/).map(Number);
    if (op === "H") points.push([v[0], points.at(-1)![1]]);
    else
      for (let i = 0; i + 1 < v.length; i += 2) points.push([v[i], v[i + 1]]);
  }
  c.beginPath();
  for (const [a, b] of points) c.lineTo(x + (a - 239) * k, y + (b - 206) * k);
  c.closePath();
}
export function drawM(c: C, x: number, y: number, h: number, color = RED) {
  traceM(c, x, y, h);
  c.fillStyle = color;
  c.fill();
}
export function pill(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string | CanvasGradient,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
}

// ---------- Sonido ----------
export type Band = {
  tone: (
    at: number,
    long: number,
    from: number,
    o?: { to?: number; wave?: OscillatorType; loud?: number; soft?: number },
  ) => void;
  noise: (
    at: number,
    long: number,
    o?: { hz?: number; to?: number; q?: number; loud?: number; soft?: number },
  ) => void;
};
function band(
  audio: AudioContext,
  to: AudioNode,
  from: number,
  zero: number,
): Band {
  const size = audio.sampleRate,
    hiss = audio.createBuffer(1, size, size),
    data = hiss.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
  // Lo que ya habría sonado antes de la versión corta no se toca.
  const when = (at: number, long: number) =>
    at + long <= from
      ? undefined
      : [zero + Math.max(0, at - from), long - Math.max(0, from - at)];
  const swell = (at: number, long: number, loud: number, soft: number) => {
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(loud, at + Math.min(soft, long / 2));
    g.gain.setValueAtTime(loud, at + Math.max(long / 2, long - soft * 3));
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    g.connect(to);
    return g;
  };
  return {
    tone(
      at,
      long,
      hz,
      { to: end = hz, wave = "triangle", loud = 0.12, soft = 0.008 } = {},
    ) {
      const w = when(at, long);
      if (!w) return;
      const o = audio.createOscillator();
      o.type = wave;
      o.frequency.setValueAtTime(hz, w[0]);
      o.frequency.exponentialRampToValueAtTime(end, w[0] + w[1]);
      o.connect(swell(w[0], w[1], loud, soft));
      o.start(w[0]);
      o.stop(w[0] + w[1] + 0.02);
    },
    noise(
      at,
      long,
      { hz = 2000, to: end = hz, q = 0.7, loud = 0.05, soft = 0.008 } = {},
    ) {
      const w = when(at, long);
      if (!w) return;
      const s = audio.createBufferSource(),
        f = audio.createBiquadFilter();
      s.buffer = hiss;
      s.loop = true;
      f.type = "bandpass";
      f.Q.value = q;
      f.frequency.setValueAtTime(hz, w[0]);
      f.frequency.exponentialRampToValueAtTime(end, w[0] + w[1]);
      s.connect(f).connect(swell(w[0], w[1], loud, soft));
      s.start(w[0]);
      s.stop(w[0] + w[1] + 0.02);
    },
  };
}

// ---------- En marcha ----------
let live: (() => void) | undefined;
export function roll(
  scene: Scene,
  o: {
    logo?: HTMLElement;
    mark?: Element;
    short?: boolean;
    audio?: AudioContext;
    onReveal?: () => void;
    onDone?: () => void;
  },
) {
  live?.();
  const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches,
    T = quiet ? { word: 0, fly: 1.1, end: 1.7, short: 0 } : scene.times,
    start = o.short ? T.short : 0,
    root = document.createElement("div"),
    cv = document.createElement("canvas"),
    c = cv.getContext("2d")!;
  root.setAttribute("aria-hidden", "true");
  root.className = "ma-intro";
  root.style.cssText =
    "position:fixed;inset:0;z-index:99999;overflow:hidden;cursor:none;touch-action:none";
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  root.append(cv);
  // Una copia del logo, que acaba exactamente encima del de verdad.
  let ghost: HTMLElement | undefined,
    base = new DOMRect(),
    mk = { x: 0, y: 0, w: 1, h: 1 },
    ink = "",
    face: SVGElement | undefined,
    tint = "";
  if (o.logo && o.mark) {
    base = o.logo.getBoundingClientRect();
    const m = o.mark.getBoundingClientRect(),
      style = getComputedStyle(o.logo);
    mk = {
      x: m.left - base.left,
      y: m.top - base.top,
      w: m.width,
      h: m.height,
    };
    ink = style.color;
    ghost = document.createElement("div");
    ghost.style.cssText = `position:absolute;left:0;top:0;width:${base.width}px;height:${base.height}px;transform-origin:0 0;visibility:hidden;transition:color .45s linear;white-space:nowrap;font:${style.font};letter-spacing:${style.letterSpacing}`;
    const twin = o.logo.cloneNode(true) as HTMLElement;
    const from = [o.logo, ...o.logo.querySelectorAll("*")];
    [twin, ...twin.querySelectorAll<HTMLElement>("*")].forEach((e, i) => {
      const s = getComputedStyle(from[i]);
      let css = "";
      for (const k of s)
        if (!/^(transition|animation|visibility)/.test(k))
          css += `${k}:${s.getPropertyValue(k)};`;
      e.style.cssText = css;
    });
    twin.style.margin = "0";
    for (const e of twin.querySelectorAll<HTMLElement>("span"))
      e.style.color = "inherit";
    // En el viaje, la M pasa del rojo de la escena al color que lleve en ese estante.
    face = twin.querySelector("svg") ?? undefined;
    if (face) {
      tint = face.style.color;
      face.style.transition = "color .45s linear";
    }
    ghost.append(twin);
    root.append(ghost);
    o.logo.style.visibility = "hidden";
  }
  document.body.append(root);

  let w = 0,
    h = 0;
  const fit = () => {
    w = innerWidth;
    h = innerHeight;
    // Con esto sobra: una pantalla 4K no se pinta entera a cada cuadro.
    const k = Math.min(devicePixelRatio || 1, 1920 / Math.max(w, h));
    cv.width = Math.round(w * k);
    cv.height = Math.round(h * k);
    c.setTransform(k, 0, 0, k, 0, 0);
  };
  fit();
  window.addEventListener("resize", fit);
  let told = false,
    dead = false,
    raf = 0,
    jump = 0,
    began = performance.now();
  const reveal = () => {
    if (told) return;
    told = true;
    o.onReveal?.();
  };
  let gain: GainNode | undefined;
  if (o.audio && !quiet) {
    gain = o.audio.createGain();
    gain.gain.value = 0.9;
    gain.connect(o.audio.destination);
    scene.score(band(o.audio, gain, start, o.audio.currentTime + 0.05));
    began += 50;
  }
  const now = () =>
    start + Math.max(0, performance.now() - began) / 1000 + jump;
  function frame(t: number) {
    const m = { x: w / 2, y: h / 2, h: Math.min(h * 0.34, w * 0.32) },
      fly = smooth(seg(t, T.fly, T.end));
    if (t < T.fly + 0.5 || quiet) {
      if (quiet || t >= T.word) {
        c.fillStyle = quiet ? INK : scene.back;
        c.fillRect(0, 0, w, h);
        if (!ghost) drawM(c, m.x, m.y, m.h);
      } else scene.paint(c, t, w, h, m);
    }
    if (ghost) {
      // La M se queda quieta, sale la palabra a su lado y las dos viajan al estante.
      const said = quiet ? 1 : smooth(seg(t, T.word, T.word + 0.55)),
        big = m.h / mk.h,
        small = mix(big, Math.min(big, (w * 0.8) / base.width), said),
        s = Math.exp(mix(Math.log(small), 0, fly)),
        k = small === 1 ? fly : (small - s) / (small - 1),
        x = mix(
          w / 2 - (mk.x + mk.w / 2) * small,
          w / 2 - (base.width / 2) * small,
          said,
        ),
        y = h / 2 - (mk.y + mk.h / 2) * small,
        cut = mix(base.width - mk.x - mk.w * 1.03, -base.width * 0.1, said);
      ghost.style.visibility = t >= T.word ? "visible" : "hidden";
      ghost.style.color = t < T.fly ? "#fff" : ink;
      if (face) face.style.color = t < T.fly ? RED : tint;
      ghost.style.opacity = quiet ? String(seg(t, 0.1, 0.5)) : "1";
      ghost.style.transform = quiet
        ? `translate(${t < T.fly ? w / 2 - (base.width / 2) * small : base.left}px,${t < T.fly ? h / 2 - (base.height / 2) * small : base.top}px) scale(${t < T.fly ? small : 1})`
        : `translate(${mix(x, base.left, k)}px,${mix(y, base.top, k)}px) scale(${s})`;
      ghost.style.clipPath =
        said >= 1 ? "none" : `inset(-30% ${cut}px -30% -10%)`;
    }
    cv.style.opacity = String(1 - smooth(seg(t, T.fly, T.fly + 0.5)));
    if (t >= T.fly) reveal();
  }
  function kill(cut = true) {
    if (dead) return;
    dead = true;
    live = undefined;
    cancelAnimationFrame(raf);
    root.remove();
    if (o.logo) o.logo.style.visibility = "";
    window.removeEventListener("resize", fit);
    for (const e of ["keydown", "pointerdown"])
      window.removeEventListener(e, skip, true);
    if (gain) {
      if (cut) gain.gain.setTargetAtTime(0, o.audio!.currentTime, 0.05);
      const g = gain;
      setTimeout(() => g.disconnect(), cut ? 400 : 3000);
    }
    reveal();
    o.onDone?.();
  }
  function skip(e?: Event) {
    if (e instanceof KeyboardEvent && (e.ctrlKey || e.metaKey || e.altKey))
      return;
    e?.preventDefault();
    e?.stopImmediatePropagation();
    if (dead || now() >= T.fly) return;
    jump += T.fly - now();
    gain?.gain.setTargetAtTime(0, o.audio!.currentTime, 0.12);
  }
  const pressed = () =>
    [...(navigator.getGamepads?.() || [])].some((p) =>
      p?.buttons.some((b) => b.pressed),
    );
  let held = true;
  live = kill;
  // El botón con el que se entró no cuenta.
  setTimeout(() => {
    if (!dead)
      for (const e of ["keydown", "pointerdown"])
        window.addEventListener(e, skip, true);
  }, 250);
  const loop = () => {
    const t = now(),
      p = pressed();
    if (p && !held) skip();
    held = p;
    frame(Math.min(t, T.end));
    if (t >= T.end) return kill(!!jump);
    raf = requestAnimationFrame(loop);
  };
  frame(start);
  raf = requestAnimationFrame(loop);
  return { skip: () => skip(), kill };
}

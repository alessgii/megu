// El estante de Megu Arcade: una consola por pantalla, una encima de otra.
// Arriba y abajo cambian de consola; izquierda y derecha, de juego. Los juegos propios, que no llevan
// cartuchos, comparten la última parada: ahí los lados cambian de aparato, sin principio ni fin.
//
// Al jugar no se amplía el aparato entero: quien lo monta lleva la cámara a la pantalla. onPlay avisa
// al momento, screen() da el rectángulo y el elemento que hay que mover, place(id) prepara la vuelta
// y settle() la termina. Mantener Esc o B apaga la consola.
import "@fontsource/dm-serif-display/latin-400.css";
import "@fontsource/exo-2/latin-600-italic.css";
import "@fontsource/exo-2/latin-800-italic.css";
import "@fontsource/fredoka/latin-600.css";
import "@fontsource/fredoka/latin-700.css";
import "@fontsource/press-start-2p/latin-400.css";
import "@fontsource/righteous/latin-400.css";
import "@fontsource/vt323/latin-400.css";
import "./stand.css";
import { titleOf, type Rom, type System } from "./sistemas-arcade";
import { devices, esc, logo } from "./devices.js";
import { swiping, wheeling, type Way } from "./gestures";
import { calm, remember, speaker } from "./kit";
import { pads, plugged } from "./pads";
import { mountRow, type Row } from "./row";
import { backdrops, voices } from "./scenery";

export type Scene = {
  id: string;
  name: string;
  info: string;
  action: string;
  w: number;
  h: number;
  size: number;
  // Su pantalla dentro del dibujo y lo que se coloca justo ahí.
  screen: [number, number, number, number];
  glass?: Element;
  device: (scene: Scene) => string;
  // Los de una consola con varios: ocupan la pantalla y el aparato queda detrás.
  games?: Rom[];
  // Lo que enseñan los aparatos propios.
  record?: number;
  // Ajedrez: piezas en columna y fila, casillas de la última jugada (primero el destino) y a quién le toca.
  men?: { x: number; y: number; src: string }[];
  last?: number[][];
  turn?: string;
  flipped?: boolean;
  played?: string;
  foe?: string;
  skin?: string;
};
export type Some = Partial<Scene> & { id: string };
export type Shelf = {
  el: HTMLElement;
  logo: HTMLElement;
  mark: SVGElement;
  show: () => void;
  hide: () => void;
  screen: () => { el: HTMLElement; box: DOMRect; rect: DOMRect };
  place: (id: string, file?: string) => void;
  // Va a una consola sin abrirla.
  go: (id: string) => void;
  // Con un panel encima no atiende.
  hush: (on: boolean) => void;
  // Seguro: ya se ha preguntado.
  off: (sure?: boolean) => void;
  settle: () => void;
  update: (id: string, data: Partial<Scene>) => void;
  destroy: () => void;
};

const CLASSICS = "Clásicos de Megu";
const chevron = (d: string) =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

export function mountStand(opt: {
  scenes: Some[];
  start?: string;
  // El clásico que se enseña al bajar a su parada.
  classic?: string;
  onPlay: (id: string, file?: string) => void;
  onMore: (id: string, file?: string) => void;
  onAdd: (id: string) => void;
  // Si está, antes de apagar se pregunta.
  onAsk?: () => void;
  onExit: () => void;
}): Shelf {
  const scenes = opt.scenes.map(
    (s) => ({ action: "Jugar", ...devices[s.id], ...s }) as Scene,
  );
  const root = document.createElement("section");
  root.className = "ma";
  root.setAttribute("aria-label", "Megu Arcade");
  root.inert = true;
  root.innerHTML = `<div class="ma-in">
<div class="ma-skies" aria-hidden="true">${scenes.map((s) => `<div class="ma-sky">${backdrops[s.id]()}</div>`).join("")}</div>
<div class="ma-scenes">${scenes.map((s) => `<div class="ma-scene${s.games ? "" : " own"}" data-id="${s.id}"><div class="ma-stage"><button class="ma-dev" tabindex="-1" aria-label="${esc(s.name)}" style="--r:${s.w}/${s.h}"><span></span></button></div><div class="ma-info"><small></small><h1>${esc(s.name)}</h1><p></p></div></div>`).join("")}</div>
<header><div class="ma-logo" role="img" aria-label="megu">${logo}</div><span class="ma-clock"></span><button class="ma-off"><i></i><span>Apagar</span><kbd>Esc</kbd></button></header>
<nav class="ma-rail" aria-label="Consolas"><button class="ma-prev">${chevron("M5 15l7-7 7 7")}<b></b></button><div class="ma-minis" aria-hidden="true"><div>${scenes
    .filter((s) => s.games)
    .map((s) => `<i style="--r:${s.w}/${s.h}">${s.device(s)}</i>`)
    .join(
      "",
    )}<i></i></div></div><button class="ma-next"><b></b>${chevron("M5 9l7 7 7-7")}</button></nav>
<footer><button class="ma-side ma-left">${chevron("M15 5l-7 7 7 7")}<span></span></button><button class="ma-side ma-right"><span></span>${chevron("M9 5l7 7-7 7")}</button><button class="ma-add" aria-label="Agregar juego"><b aria-hidden="true">Y</b><span>Agregar juego</span></button><button class="ma-more" aria-label="Opciones"><b aria-hidden="true">X</b><span>Opciones</span></button><button class="ma-go"><b aria-hidden="true">A</b><span></span></button></footer></div>`;
  document.body.append(root);
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!,
    all = (s: string) => [...root.querySelectorAll<HTMLElement>(s)];
  const inner = q(".ma-in"),
    views = all(".ma-scene"),
    skies = all(".ma-sky"),
    devs = all(".ma-dev"),
    minis = q(".ma-minis > div"),
    prev = q<HTMLButtonElement>(".ma-prev"),
    next = q<HTMLButtonElement>(".ma-next"),
    left = q(".ma-left"),
    right = q(".ma-right"),
    off = q(".ma-off"),
    go = q(".ma-go"),
    more = q(".ma-more"),
    add = q(".ma-add");
  // Las consolas con varios juegos llevan su fila, con el último elegido delante.
  const rows = scenes.map((s, i): Row | undefined => {
    if (!s.games) return;
    const row = mountRow(s.id as System, {
      onPick: () => {
        chosen();
        sing("step");
      },
      onOpen: () => void (swiped() || play()),
    });
    views[i].firstElementChild!.append(row.el);
    return row;
  });
  const here = () => (rows[cur]?.size() ? rows[cur] : undefined),
    chosen = () => {
      const rom = here()?.now();
      if (rom) remember("last-" + scenes[cur].id, rom.file);
      layout();
    };
  let cur = Math.max(
      0,
      scenes.findIndex((s) => s.id === opt.start),
    ),
    // El primero de los clásicos, y el que se enseña de ellos.
    home = scenes.findIndex((s) => !s.games),
    classic = Math.max(
      home,
      scenes.findIndex((s) => s.id === opt.classic),
    ),
    drawn = -1,
    on = false,
    // Con un juego delante, o entrando en él, no atiende.
    playing = false,
    busy = false,
    hushed = false,
    raf = 0,
    timer = 0,
    hold = 0;

  // Al lado de este clásico, dando la vuelta.
  const beside = (i: number, by: number) => {
      const n = scenes.length - home;
      return home + ((i - home + by + n) % n);
    },
    // Las paradas: cada consola y los clásicos, todos en una.
    stop = (i: number) => Math.min(i, home),
    called = (i: number) => (i < home ? scenes[i].name : CLASSICS);
  const paint = (i: number) => {
    const s = scenes[i],
      box = devs[i].firstElementChild!;
    box.innerHTML = s.device(s);
    if (!s.glass) return;
    const [x, y, w, h] = s.screen,
      e = document.createElement("div");
    e.className = "ma-glass ma-on";
    e.style.cssText = `left:${(x / s.w) * 100}%;top:${(y / s.h) * 100}%;width:${(w / s.w) * 100}%;height:${(h / s.h) * 100}%`;
    e.append(s.glass);
    box.append(e);
  };
  scenes.forEach((_, i) => paint(i));

  // ---------- Sonido ----------
  function sing(what: "arrive" | "step" | "go", after = 0) {
    const audio = speaker();
    if (!audio) return;
    for (const { wave, level, notes } of voices[scenes[cur].id][what])
      for (const [hz, start, length, to] of notes) {
        const at = audio.currentTime + after + start,
          tone = audio.createOscillator(),
          gain = audio.createGain();
        tone.type = wave;
        tone.frequency.setValueAtTime(hz, at);
        if (to) tone.frequency.exponentialRampToValueAtTime(to, at + length);
        gain.gain.setValueAtTime(level, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        tone.connect(gain).connect(audio.destination);
        tone.start(at);
        tone.stop(at + length + 0.02);
      }
  }
  // El aire que se mueve al pasar de una consola a otra: sube o baja con ella.
  let air: AudioBuffer | undefined;
  function sweep(by: number, high = 1500) {
    const audio = speaker();
    if (!audio) return;
    if (!air) {
      air = audio.createBuffer(1, audio.sampleRate * 0.5, audio.sampleRate);
      const d = air.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const at = audio.currentTime,
      noise = audio.createBufferSource(),
      band = audio.createBiquadFilter(),
      gain = audio.createGain(),
      ends = by > 0 ? [high, 260] : [260, high];
    noise.buffer = air;
    band.type = "bandpass";
    band.Q.value = 1.4;
    band.frequency.setValueAtTime(ends[0], at);
    band.frequency.exponentialRampToValueAtTime(ends[1], at + 0.3);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.07, at + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
    noise.connect(band).connect(gain).connect(audio.destination);
    noise.start(at);
    noise.stop(at + 0.36);
  }

  // ---------- Pantalla ----------
  function layout() {
    const s = scenes[cur];
    root.dataset.scene = s.id;
    if (cur >= home) classic = cur;
    views.forEach((v, i) => {
      const { w, h, size } = scenes[i],
        stage = v.firstElementChild as HTMLElement,
        W = stage.clientWidth,
        H = stage.clientHeight,
        narrow = W < 700;
      devs[i].style.setProperty(
        "--w",
        Math.min(
          (H * 0.94 * Math.min(size, 1.04) * w) / h,
          W * (narrow ? 0.88 : 0.72),
        ) + "px",
      );
      const rom = rows[i]?.now();
      v.classList.toggle("many", !!rom);
      rows[i]?.layout();
      const [over, title, under] = rom
        ? [
            scenes[i].name + ` · ${rows[i]!.at() + 1} de ${rows[i]!.size()}`,
            titleOf(rom),
            [rom.year, rom.left && "A medias"].filter(Boolean).join(" · "),
          ]
        : [
            i < home
              ? ""
              : `${CLASSICS} · ${i - home + 1} de ${scenes.length - home}`,
            scenes[i].name,
            scenes[i].info,
          ];
      for (const [e, text] of [
        [".ma-info small", over],
        ["h1", title],
        ["p", under],
      ])
        v.querySelector(e)!.textContent = text;
      v.classList.toggle("long", title.length > 26);
      for (const e of [v, skies[i]]) {
        e.classList.toggle("here", i === cur);
        e.classList.toggle("above", i < stop(cur));
        e.classList.toggle(
          "west",
          cur >= home && i !== cur && i === beside(cur, -1),
        );
        e.classList.toggle(
          "east",
          cur >= home && i >= home && i !== cur && i !== beside(cur, -1),
        );
      }
    });
    const rom = here()?.now();
    root.classList.toggle("many", !!rom);
    // Sin juegos, el botón grande es para ponerlos.
    more.hidden = !s.games;
    add.hidden = !rom;
    go.lastElementChild!.textContent = !s.games
      ? s.action
      : !rom
        ? "Agregar juego"
        : rom.left
          ? "Seguir"
          : "Jugar";
    for (const [e, by] of [
      [left, -1],
      [right, 1],
    ] as const) {
      const { name } = scenes[beside(classic, by)];
      e.hidden = cur < home;
      e.querySelector("span")!.textContent = name;
      e.setAttribute("aria-label", "Cambiar a " + name);
    }
    // En el indicador, los clásicos son una sola entrada: el aparato que se enseña de ellos.
    if (drawn !== classic) {
      const s = scenes[(drawn = classic)],
        e = minis.lastElementChild as HTMLElement;
      e.style.setProperty("--r", s.w + "/" + s.h);
      e.innerHTML = s.device(s);
    }
    // La de antes, esta y la siguiente; en los extremos, solo dos.
    const at = stop(cur),
      first = Math.max(0, at - 1),
      end = Math.min(home + 1, at + 2);
    minis.parentElement!.style.setProperty("--some", String(end - first));
    minis.style.setProperty("--from", String(first));
    for (const [e, i, word] of [
      [prev, at - 1, "Subir a "],
      [next, at + 1, "Bajar a "],
    ] as const) {
      const other = i >= 0 && i <= home ? called(i) : "";
      e.disabled = !other;
      e.querySelector("b")!.textContent = other;
      e.setAttribute("aria-label", other ? word + other : "No hay más");
    }
  }
  // Donde no hay más, el aparato lo dice con un empujón.
  function nudge([x, y]: Way) {
    if (calm()) return;
    (here()?.cover() || devs[cur].firstElementChild)!.animate(
      [
        { transform: "none" },
        { transform: `translate(${x * 14}px, ${y * 14}px)` },
        { transform: "none" },
      ],
      { duration: 190, easing: "ease-out" },
    );
  }
  const deaf = () => playing || busy || hushed;
  function move([x, y]: Way) {
    if (deaf()) return;
    if (x && here()?.step(x)) {
      chosen();
      sing("step");
      return;
    }
    if (x && cur >= home) {
      cur = beside(cur, x);
      layout();
      sing("arrive");
      return;
    }
    const to = stop(cur) + y;
    if (!y || to < 0 || to > home) return nudge([x, y]);
    cur = to < home ? to : classic;
    layout();
    sweep(y);
    sing("arrive", 0.12);
  }
  // LT y RT, o Re Pág y Av Pág: de cinco en cinco.
  function leap(by: -1 | 1) {
    if (deaf() || !on || !here()) return;
    if (!here()!.leap(by)) return nudge([by, 0]);
    chosen();
    sing("step");
  }
  function play() {
    if (deaf() || !on) return;
    const s = scenes[cur],
      rom = here()?.now();
    if (s.games && !rom) return opt.onAdd(s.id);
    playing = busy = true;
    root.classList.add("play", "still");
    layout();
    sing("go");
    opt.onPlay(s.id, rom?.file);
  }
  function options() {
    if (deaf() || !on || !scenes[cur].games) return;
    sing("step");
    opt.onMore(scenes[cur].id, here()?.now()?.file);
  }
  function screen() {
    const s = scenes[cur],
      cover = here()?.cover();
    if (cover) {
      const box = cover.getBoundingClientRect();
      return { el: cover, box, rect: box };
    }
    const el = devs[cur].firstElementChild as HTMLElement,
      box = el.getBoundingClientRect(),
      [x, y, w, h] = s.screen,
      u = box.width / s.w;
    return {
      el,
      box,
      rect: new DOMRect(box.left + x * u, box.top + y * u, w * u, h * u),
    };
  }
  const still = () => {
    for (const e of [root, inner])
      for (const a of e.getAnimations()) a.cancel();
    inner.style.opacity = "";
  };
  function start() {
    if (on) return;
    on = kept = true;
    before = undefined;
    raf = requestAnimationFrame(tick);
  }
  function place(id: string, file?: string) {
    cur = Math.max(
      0,
      scenes.findIndex((s) => s.id === id),
    );
    if (file) rows[cur]?.pick(file);
    still();
    root.classList.remove("enter");
    root.classList.add("vis", "play", "still");
    root.inert = false;
    playing = busy = true;
    layout();
    start();
  }
  const ready = () =>
    go.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  function settle() {
    if (!on) return;
    playing = busy = false;
    kept = true;
    before = undefined;
    void root.offsetWidth;
    root.classList.remove("play", "still");
    layout();
    sing("step");
    ready();
  }
  async function exit(sure = false) {
    if (busy || !on) return;
    if (opt.onAsk && !sure) {
      hold = 0;
      kept = true;
      return opt.onAsk();
    }
    busy = true;
    hold = 0;
    sweep(1, 900);
    const quiet = calm();
    if (!quiet)
      await inner.animate(
        [
          { transform: "none", filter: "brightness(1)" },
          {
            transform: "scale(1,.006)",
            filter: "brightness(4)",
            offset: 0.5,
            easing: "ease-in",
          },
          { transform: "scale(.004,.004)", filter: "brightness(6)" },
        ],
        {
          duration: 430,
          easing: "cubic-bezier(.6,0,.9,.4)",
          fill: "forwards",
        },
      ).finished;
    inner.style.opacity = "0";
    opt.onExit();
    if (!quiet)
      await root.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 320,
        delay: 90,
        fill: "forwards",
      }).finished;
    hide();
  }
  function show() {
    still();
    root.inert = false;
    root.classList.remove("enter", "play", "still");
    void root.offsetWidth;
    root.classList.add("vis", "enter");
    playing = busy = false;
    layout();
    start();
    ready();
  }
  function hide() {
    on = busy = playing = false;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    root.classList.remove("vis", "enter", "play", "still");
    root.inert = true;
    still();
  }

  // ---------- Mando, teclado, reloj y mantener para apagar ----------
  type Held = {
    way: Way;
    a: boolean;
    b: boolean;
    x: boolean;
    y: boolean;
    lt: boolean;
    rt: boolean;
  };
  let held = 0,
    before: Held | undefined,
    escape = false,
    // El B con el que se salió de un juego no apaga la consola hasta soltarlo.
    kept = true,
    // Mantener a un lado recorre los juegos, cada vez más deprisa.
    again = 0,
    since = 0,
    last = 0,
    minute = "";
  // El palito tiene que volver al centro antes de contar otra vez.
  function read(): Held {
    const r: Held = {
      way: [0, 0],
      a: false,
      b: false,
      x: false,
      y: false,
      lt: false,
      rt: false,
    };
    for (const p of pads()) {
      const far = before && (before.way[0] || before.way[1]) ? 0.35 : 0.6,
        wide = Math.abs(p.x) > Math.abs(p.y);
      const x =
          p.pressed(15) || (wide && p.x > far)
            ? 1
            : p.pressed(14) || (wide && p.x < -far)
              ? -1
              : 0,
        y =
          p.pressed(13) || (!wide && p.y > far)
            ? 1
            : p.pressed(12) || (!wide && p.y < -far)
              ? -1
              : 0;
      if (x || y) r.way = y ? [0, y] : [x, 0];
      r.a ||= p.pressed(0) || (p.pressed(9) && !p.pressed(8));
      r.b ||= p.pressed(1);
      r.x ||= p.pressed(2);
      r.y ||= p.pressed(3);
      r.lt ||= p.pressed(6);
      r.rt ||= p.pressed(7);
    }
    return r;
  }
  function tick(t: number) {
    const dt = Math.min(0.1, (t - last) / 1000 || 0),
      some = plugged(),
      now = read(),
      // Lo que ya estaba pulsado al llegar no cuenta hasta soltarlo.
      old = before || {
        way: now.way,
        a: true,
        x: true,
        y: true,
        lt: true,
        rt: true,
      };
    last = t;
    if (!deaf()) {
      const [x, y] = now.way;
      if ((x || y) && (x !== old.way[0] || y !== old.way[1])) {
        move(now.way);
        since = t;
        again = t + 360;
      } else if (x && here() && t > again) {
        again = t + (t - since > 1600 ? 70 : 130);
        if (here()!.step(x)) (chosen(), sing("step"));
      }
      if (now.a && !old.a) play();
      else if (now.x && !old.x) options();
      else if (now.y && !old.y && here()) opt.onAdd(scenes[cur].id);
      else if (now.lt && !old.lt) leap(-1);
      else if (now.rt && !old.rt) leap(1);
    }
    before = now;
    kept &&= now.b;
    const holding = !deaf() && (escape || (now.b && !kept));
    hold = holding ? hold + dt / 0.7 : Math.max(0, hold - dt * 4);
    if (hold !== held)
      off.style.setProperty("--hold", String(Math.min(1, (held = hold))));
    if (hold >= 1 && holding) {
      escape = false;
      void exit();
    }
    const d = new Date(),
      m = d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0");
    if (m !== minute) q(".ma-clock").textContent = minute = m;
    if (!on) return;
    // Quieto y sin mando no hace falta mirar en cada cuadro.
    if (hold || escape) raf = requestAnimationFrame(tick);
    else
      timer = window.setTimeout(
        () => (raf = requestAnimationFrame(tick)),
        some ? 16 : 250,
      );
  }
  const wake = () => {
    if (!on) return;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  };
  const ways: Record<string, Way> = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };
  const key = (e: KeyboardEvent) => {
    if (!on || playing || hushed || e.ctrlKey || e.metaKey || e.altKey) return;
    const way = ways[e.key];
    if (e.key === "Escape") {
      if (!escape) {
        escape = true;
        last = performance.now();
        wake();
      }
      e.preventDefault();
    } else if (way) {
      // Mantener pulsado no recorre las consolas de un tirón.
      if (!e.repeat) move(way);
      else if (way[0] && here() && e.timeStamp > again) {
        again = e.timeStamp + 90;
        if (here()!.step(way[0])) (chosen(), sing("step"));
      }
      e.preventDefault();
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      if (!e.repeat) leap(e.key === "PageUp" ? -1 : 1);
      e.preventDefault();
    } else if (
      e.key === "Enter" &&
      !e.repeat &&
      !root.contains(document.activeElement)
    )
      play();
    else if (!e.repeat && e.key.toLowerCase() === "x") options();
    else if (!e.repeat && e.key.toLowerCase() === "y" && here())
      opt.onAdd(scenes[cur].id);
  };
  const up = (e: KeyboardEvent) => {
      if (e.key === "Escape") escape = false;
    },
    blur = () => (escape = false);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  const watch = new ResizeObserver(layout);
  watch.observe(inner);
  prev.onclick = () => move([0, -1]);
  next.onclick = () => move([0, 1]);
  for (const [e, by] of [
    [left, -1],
    [right, 1],
  ] as const)
    e.onclick = (click) => {
      move([by, 0]);
      // Con ratón o dedo, Enter y A siguen siendo jugar.
      if (click.detail) ready();
    };
  go.onclick = play;
  more.onclick = options;
  add.onclick = () => deaf() || opt.onAdd(scenes[cur].id);
  off.onclick = () => void exit();
  const swiped = swiping(q(".ma-scenes"), move),
    wheel = wheeling(move);
  root.addEventListener("wheel", (e) => wheel(e, e.timeStamp), {
    passive: true,
  });
  for (const d of devs) {
    d.ondragstart = () => false;
    d.onclick = () => void (swiped() || play());
  }
  const list = (i: number) => {
    const s = scenes[i],
      first = !rows[i]?.size();
    rows[i]?.set(s.games || []);
    if (first) rows[i]?.pick(remember("last-" + s.id) || "");
  };
  scenes.forEach((_, i) => list(i));
  layout();
  return {
    el: root,
    logo: q(".ma-logo"),
    mark: root.querySelector<SVGElement>(".ma-logo svg")!,
    show,
    hide,
    screen,
    place,
    settle,
    go(id) {
      const i = scenes.findIndex((s) => s.id === id);
      if (i < 0 || i === cur || playing) return;
      cur = i;
      layout();
    },
    hush(on) {
      hushed = on;
      kept = true;
      before = undefined;
      root.classList.toggle("hushed", on);
      if (on) return;
      wake();
      if (!playing) ready();
    },
    update(id, data) {
      const i = scenes.findIndex((s) => s.id === id);
      if (i < 0) return;
      Object.assign(scenes[i], data);
      paint(i);
      if (data.games) list(i);
      layout();
    },
    off: (sure) => void exit(sure),
    destroy() {
      hide();
      watch.disconnect();
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      root.remove();
    },
  };
}

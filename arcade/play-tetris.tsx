import "@fontsource/press-start-2p/latin-400.css";
import React, { useEffect, useRef, useState } from "react";
import * as old from "./classic";
import {
  field,
  launch,
  levels,
  modern,
  modes,
  plate,
  title,
  type Mode,
  type Trail,
} from "./gameboy";
import {
  calm,
  play,
  remember,
  seconds,
  useInterruption,
  useKeys,
  useRecords,
  useSetting,
} from "./kit";
import {
  box,
  HEIGHT,
  lines,
  palettes,
  screen,
  text,
  WIDTH,
  type Palette,
  type Spot,
} from "./lcd";
import {
  leave,
  portrait,
  Room,
  Spots,
  useFit,
  useGamepad,
  useLook,
  useMenu,
  type Row,
} from "./room";
import { snap, stash, stashed, useSession } from "./session";
import * as now from "./tetris";
import { music } from "./tune";

type Phase =
  | "title"
  | "options"
  | "controls"
  | "play"
  | "pause"
  | "fall"
  | "rocket"
  | "over";
type Button =
  | "up"
  | "down"
  | "left"
  | "right"
  | "a"
  | "b"
  | "start"
  | "select"
  | "hold"
  | "slam";
const shared: Record<string, Button> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
  x: "a",
  z: "b",
  p: "start",
  Escape: "start",
};
const keys: Record<"classic" | "modern", Record<string, Button>> = {
  classic: { ...shared, " ": "a", Enter: "start", Shift: "select" },
  modern: { ...shared, " ": "slam", c: "hold", Shift: "hold", Enter: "start" },
};
const helps: Record<"classic" | "modern", [string, string][]> = {
  classic: [
    ["FLECHAS", "MOVER"],
    ["X", "GIRAR"],
    ["Z", "AL REVES"],
    ["ESC", "PAUSA"],
    ["SHIFT", "COLOR"],
  ],
  modern: [
    ["FLECHAS", "MOVER"],
    ["ARRIBA X", "GIRAR"],
    ["Z", "AL REVES"],
    ["ESPACIO", "SOLTAR"],
    ["C", "GUARDAR"],
    ["ESC", "PAUSA"],
  ],
};
const tints: Palette[] = ["green", "pocket", "unlit"];
const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f¡]/g, "")
    .toUpperCase();
const stored = () => {
  const mode = (remember("tetris-mode") as Mode) || "classic",
    tint = remember("tetris-lcd") as Palette;
  return {
    mode: modes[mode] ? mode : ("classic" as Mode),
    tint: tints.includes(tint) ? tint : ("green" as Palette),
  };
};
const firstLevel = (mode: Mode) =>
  mode === "classic"
    ? Math.min(9, Math.max(0, Number(remember("tetris-gb-level")) || 0))
    : [1, 5, 10].find((n) => String(n) === remember("tetris-level")) || 1;
const markOf = (mode: Mode, best: (id: string) => number | undefined) => {
  const n = best(ids[mode]);
  return mode === "sprint" ? (n ? seconds(n) : "-") : String(n ?? 0);
};
const ids: Record<Mode, string> = {
  classic: "tetris-classic",
  marathon: "tetris",
  sprint: "sprint-40",
};
// La portada del estante es este mismo menú.
export function coverTetris(best: (id: string) => number | undefined) {
  const canvas = document.createElement("canvas"),
    lcd = screen(canvas),
    { mode, tint } = stored();
  const draw = () => {
    title(lcd.c, {
      mode,
      level: firstLevel(mode),
      record: markOf(mode, best),
      cursor: levels(mode).length ? "level" : "mode",
      blink: true,
    });
    lcd.show(tint, 6, remember("tetris-glass") !== "off", true);
  };
  draw();
  void document.fonts.load('8px "Press Start 2P"').then(draw);
  return canvas;
}

export default function TetrisGame({
  active,
  leaving,
}: {
  active: boolean;
  leaving: boolean;
}) {
  const { best, submit } = useRecords(),
    look = useLook("tetris");
  const [mode, setMode] = useSetting<Mode>("tetris-mode", "classic", [
      "classic",
      "marathon",
      "sprint",
    ]),
    [tint, setTint] = useSetting<Palette>("tetris-lcd", "green", tints),
    [sound, setSound] = useSetting("tetris-music", "on", ["on", "off"]),
    [level, setLevel] = useState(() => firstLevel(mode)),
    [phase, enter] = useState<Phase>("title"),
    [back, from] = useState<Phase>("title"),
    [cursor, point] = useState(() => (levels(mode).length ? "level" : "mode")),
    [record, celebrate] = useState(false),
    [down, press] = useState<Button[]>([]),
    [spots, place] = useState<Spot[]>([]);
  const classic = mode === "classic",
    kind = classic ? "classic" : "modern";
  const one = useRef<old.Classic>(null!),
    two = useRef<now.Tetris>(null!),
    pad = useRef<old.Pad>({}),
    held = useRef<Partial<Record<"left" | "right" | "down", number>>>({}),
    flash = useRef<{ rows: { y: number; row: any[] }[]; left: number }>(
      undefined,
    ),
    trails = useRef<Trail[]>([]),
    cheer = useRef({ text: "", left: 0 }),
    time = useRef(0),
    canvas = useRef<HTMLCanvasElement>(null),
    stage = useRef<HTMLDivElement>(null),
    frame = useRef(0),
    since = useRef(0),
    tune = useRef<ReturnType<typeof music>>(undefined);
  const deal = () => {
    one.current = old.begin(classic ? level : 0);
    two.current = now.begin(
      mode === "sprint" ? { level: 1, goal: 40 } : { level: level || 1 },
    );
  };
  type Half = {
    mode: Mode;
    level: number;
    one: old.Classic;
    two: now.Tetris;
    time: number;
  };
  // Lo que quedó a medias, si es de esta modalidad.
  const [half] = useState(() => {
    const h = stashed<Half>("tetris");
    return h?.mode === mode ? h : undefined;
  });
  if (!one.current && half) {
    one.current = { ...half.one, random: Math.random };
    two.current = { ...half.two, random: Math.random };
    time.current = half.time;
  } else if (!one.current) deal();
  const go = (p: Phase) => {
    since.current = frame.current;
    enter(p);
  };
  const start = () => {
    deal();
    pad.current = {};
    held.current = {};
    flash.current = undefined;
    trails.current = [];
    cheer.current.left = 0;
    time.current = 0;
    celebrate(false);
    stash("tetris", undefined);
    tune.current?.rewind();
    go("play");
    play("tick");
  };
  const choose = (n: number) => {
    setLevel(n);
    remember(classic ? "tetris-gb-level" : "tetris-level", String(n));
    play("turn");
  };
  const swapMode = (by: 1 | -1) => {
    const all = Object.keys(modes) as Mode[],
      next = all[(all.indexOf(mode) + by + 3) % 3];
    setMode(next);
    setLevel(firstLevel(next));
    play("turn");
  };
  const release = () => {
    pad.current = {};
    held.current = {};
    press([]);
  };
  const store = () =>
    stash("tetris", {
      mode,
      level,
      one: one.current,
      two: two.current,
      time: time.current,
    } satisfies Half);
  const rest = () => {
    if (phase !== "play") return;
    store();
    snap("tetris", canvas.current);
    go("pause");
  };
  useInterruption(() => {
    release();
    rest();
  }, active);
  // Al llegar la cámara, la partida a medias espera en pausa.
  useEffect(() => {
    if (active && phase === "title" && half && stashed("tetris")) go("pause");
  }, [active]);
  const under =
      phase === "pause" ||
      ((phase === "options" || phase === "controls") && back === "pause"),
    begun = phase === "play" || under;
  useSession({
    playing: phase === "play",
    live: begun,
    resume: () => begun && go("play"),
    restart: start,
    async save() {
      if (begun && !store()) throw new Error();
    },
    drop: () => void stash("tetris", undefined),
  });
  const home = () => {
    stash("tetris", undefined);
    go("title");
  };
  useEffect(() => {
    if (leaving) enter("title");
  }, [leaving]);
  useEffect(() => {
    if (phase !== "play" || sound !== "on") return;
    const m = (tune.current ??= music());
    m.play();
    return () => m.pause();
  }, [phase, sound]);

  // Menús
  const options: Row[] = [
    {
      id: "tint",
      text: "COLOR",
      value: plain(palettes[tint].name),
      turn: (by) => setTint(tints[(tints.indexOf(tint) + by + 3) % 3]),
    },
    {
      id: "music",
      text: "MUSICA",
      value: sound === "on" ? "SI" : "NO",
      turn: () => setSound(sound === "on" ? "off" : "on"),
    },
    ...look.rows.map((r) => ({
      ...r,
      text: plain(r.text).replace("PANT. ", "PANT."),
      value: plain(r.value!),
    })),
    { id: "controls", text: "CONTROLES", act: () => go("controls") },
    { id: "back", text: "VOLVER", act: () => go(back) },
  ];
  const open = (p: Phase) => {
    from(p);
    setup.point(0);
    go("options");
  };
  const halt: Row[] = [
    { id: "resume", text: "SEGUIR", act: () => go("play") },
    { id: "again", text: "REINICIAR", act: start },
    { id: "options", text: "OPCIONES", act: () => open("pause") },
    { id: "menu", text: "MENU", act: home },
    { id: "leave", text: "SALIR", act: leave },
  ];
  const last: Row[] = [
    { id: "again", text: "OTRA VEZ", act: start },
    { id: "menu", text: "MENU", act: () => go("title") },
    { id: "leave", text: "SALIR", act: leave },
  ];
  const setup = useMenu(options, () => go(back)),
    pause = useMenu(halt, () => go("play")),
    end = useMenu(last);
  const menu =
      phase === "options"
        ? { rows: options, ...setup }
        : phase === "pause"
          ? { rows: halt, ...pause }
          : phase === "over"
            ? { rows: last, ...end }
            : undefined,
    // Con las prisas del final es fácil pulsar de más.
    early = () =>
      frame.current - since.current < (phase === "rocket" ? 200 : 30);
  function titleKey(key: string) {
    const b = keys.classic[key],
      list = levels(mode),
      at = list.indexOf(level),
      order = [...(list.length ? ["level"] : []), "mode", "options"],
      i = order.indexOf(cursor);
    if (key === "Escape" || b === "b") leave();
    else if (b === "left" || b === "right") {
      const by = b === "left" ? -1 : 1;
      if (cursor === "level")
        choose(list[(at + by + list.length) % list.length]);
      else if (cursor === "mode") swapMode(by);
    } else if (b === "up" || b === "down") {
      const by = b === "up" ? -1 : 1;
      if (cursor === "level" && list[at + by * 5] !== undefined)
        choose(list[at + by * 5]);
      else point(order[Math.min(order.length - 1, Math.max(0, i + by))]);
      play("turn");
    } else if (b === "select") {
      setTint(tints[(tints.indexOf(tint) + 1) % 3]);
    } else if (cursor === "options" && b === "a") open("title");
    else if (b === "a" || b === "start") start();
    else return false;
    return true;
  }

  // Partida moderna
  const say = (s: string) => (cheer.current = { text: plain(s), left: 1100 });
  function take(events: now.Event[]) {
    const t = two.current;
    for (const e of events) {
      if (e.type === "lock") play("drop");
      if (e.type === "clear") {
        play(e.rows.length === 4 ? "tetris" : "clear");
        flash.current = { rows: e.rows, left: 1 };
        if (e.label) say(e.label.replace("Combo ×", "Combo "));
      }
    }
    if (events.length && t.over) {
      const won = t.over === "won";
      stash("tetris", undefined);
      play(won ? "win" : "lose");
      celebrate(
        mode === "sprint"
          ? submit(ids.sprint, won ? time.current : undefined, won)
          : submit(ids.marathon, t.score),
      );
      go(won ? "over" : "fall");
    }
  }
  const act = {
    move: (by: 1 | -1) => now.move(two.current, by) && play("turn"),
    spin: (by: 1 | -1) => now.rotate(two.current, by) && play("turn"),
    hold: () => now.swap(two.current) && play("flag"),
    slam: () => {
      const t = two.current;
      if (t.over || flash.current) return;
      const low = now.ghost(t),
        columns = new Map<number, number>();
      for (const [x, y] of now.spots(t.piece))
        columns.set(x, Math.min(columns.get(x) ?? 99, y));
      if (!calm())
        for (const [x, y] of columns)
          trails.current.push({
            x,
            y: Math.max(0, y - now.TOP),
            to: y - now.TOP + (low.y - t.piece.y),
            life: 1,
          });
      take(now.drop(t));
    },
  };
  function hit(b: Button) {
    if (b === "start") return rest();
    if (b === "select")
      return setTint(tints[(tints.indexOf(tint) + 1) % tints.length]);
    if (classic) {
      const g = one.current;
      if (b === "left" || b === "right") {
        pad.current.left = b === "left";
        pad.current.right = b === "right";
        if (old.push(g, b === "left" ? -1 : 1)) play("turn");
      } else if (b === "down") pad.current.down = true;
      // En la consola, arriba no hacía nada; aquí también gira, por comodidad.
      else if (old.rotate(g, b === "b" ? -1 : 1)) play("turn");
      return;
    }
    if (b === "left" || b === "right") {
      held.current = {
        ...(held.current.down !== undefined && { down: 0 }),
        [b]: 0,
      };
      act.move(b === "left" ? -1 : 1);
    } else if (b === "down") held.current.down = 0;
    else if (b === "hold") act.hold();
    else if (b === "slam") act.slam();
    else act.spin(b === "b" ? -1 : 1);
  }
  const hold = (b: Button) => {
    press((l) => (l.includes(b) ? l : [...l, b]));
    if (phase === "play") hit(b);
  };
  const free = (b: Button) => {
    press((l) => l.filter((x) => x !== b));
    if (b === "left" || b === "right" || b === "down") {
      pad.current[b] = false;
      delete held.current[b];
    }
  };
  function key(k: string, repeat = false) {
    if (phase === "play") {
      const b = keys[kind][k];
      if (!b) return false;
      if (!repeat) hold(b);
    } else if (phase === "title") return titleKey(k);
    else if (phase === "controls") {
      if (!repeat) go("options");
    } else if (phase === "rocket") {
      if (!repeat && !early()) go("over");
    } else if (menu && !(phase === "over" && early())) return menu.key(k);
    return true;
  }
  useKeys((k, e) => key(k, e.repeat), active);
  useGamepad(
    phase === "play"
      ? classic
        ? { a: "x", b: "z", start: "Enter", select: "Shift" }
        : {
            a: "x",
            b: "z",
            x: "c",
            y: " ",
            up: " ",
            l: "c",
            start: "Enter",
          }
      : { a: "Enter", b: "Escape", start: "Enter", select: "Shift" },
    active,
  );
  useEffect(() => {
    const up = (e: KeyboardEvent) => {
      const b = keys[kind][e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (b) free(b);
    };
    window.addEventListener("keyup", up);
    return () => window.removeEventListener("keyup", up);
  }, [kind]);

  // Un cuadro
  const zones = useRef("");
  const live = useRef<(c: CanvasRenderingContext2D, ms: number) => void>(null!);
  live.current = (c, ms) => {
    const g = one.current,
      t = two.current,
      age = frame.current++ - since.current;
    let found: Spot[] = [];
    if (phase === "play" && classic)
      for (const b of old.tick(g, pad.current))
        if (b === "move") play("turn");
        else if (b === "lock") play("drop");
        else if (b === "clear" || b === "tetris") play(b);
        else if (b === "level") play("bonus");
        else {
          stash("tetris", undefined);
          play("lose");
          celebrate(submit(ids.classic, g.score));
          go("fall");
        }
    if (phase === "play" && !classic && !t.over) {
      time.current += ms;
      // Mantener pulsado repite el movimiento tras una pequeña espera.
      for (const k of ["left", "right"] as const) {
        const was = held.current[k];
        if (was === undefined) continue;
        const next = (held.current[k] = was + ms);
        for (
          let n = Math.max(0, Math.floor((was - 160) / 36));
          n < Math.floor((next - 160) / 36);
          n++
        )
          now.move(t, k === "left" ? -1 : 1);
      }
      if (!flash.current)
        take(now.advance(t, ms, held.current.down !== undefined));
    }
    if (flash.current && (flash.current.left -= ms / 230) <= 0)
      flash.current = undefined;
    trails.current = trails.current.filter((s) => (s.life -= ms / 200) > 0);
    cheer.current.left -= ms;

    const rows = classic ? old.H : now.H,
      over = classic ? g.over : t.over === "lost",
      bricks =
        phase === "fall"
          ? Math.min(rows, Math.floor(age / 3))
          : (phase === "over" || phase === "options") && over
            ? rows
            : 0;
    if (phase === "title")
      found = title(c, {
        mode,
        level,
        record: markOf(mode, best),
        cursor,
        blink: frame.current % 66 < 43,
      });
    else if (phase === "rocket") launch(c, old.rocket(g.score), age, g.score);
    else if (phase === "options" || phase === "controls") {
      box(c, 0, 0, WIDTH, HEIGHT, 0);
      box(c, 0, 0, WIDTH, 22, 3);
      text(
        c,
        phase === "options" ? "OPCIONES" : "CONTROLES",
        80,
        7,
        "center",
        0,
      );
      if (phase === "options")
        found = lines(c, options, setup.cursor, [4, 30, 152], 12);
      else {
        helps[kind].forEach(([k, what], i) => {
          text(c, k, 8, 34 + i * 15, "left", 2);
          text(c, what, 152, 34 + i * 15, "right");
        });
        text(c, "PULSA UNA TECLA", 80, 130, "center");
      }
    } else {
      const hidden = phase === "pause" && active;
      if (classic) field(c, g, { hidden, bricks });
      else
        found = modern(c, t, {
          hidden,
          bricks,
          flash: flash.current,
          trails: trails.current,
          cheer: cheer.current.left > 0 ? cheer.current.text : "",
          shown: !t.over,
          figures:
            mode === "sprint"
              ? [
                  ["TIEMPO", seconds(time.current)],
                  ["QUEDAN", String(Math.max(0, 40 - t.lines))],
                  ["RECORD", markOf(mode, best)],
                ]
              : [
                  ["PUNTOS", String(t.score)],
                  ["NIVEL", String(t.level)],
                  ["LINEAS", String(t.lines)],
                ],
        });
      // Los menús ocupan el pozo: el marcador sigue a la vista.
      const [x, w] = classic ? [0, 97] : [0, 78];
      // Con el menú guía delante, el juego enseña solo su pozo.
      if (phase === "pause" && active) {
        plate(c, x, 30, w, 93);
        text(c, "PAUSA", x + w / 2, 40, "center");
        found = lines(c, halt, pause.cursor, [x + 4, 57, w - 8], 13);
      }
      if (phase === "over") {
        plate(c, x, 24, w, 94);
        const won = !classic && t.over === "won",
          head = record
            ? ["RECORD", "NUEVO"]
            : won
              ? ["LO", "LOGRASTE"]
              : ["FIN"];
        head.forEach((s, i) =>
          text(c, s, x + w / 2, (head.length > 1 ? 31 : 38) + i * 11, "center"),
        );
        // Lo conseguido, tan grande como quepa.
        const got = classic
            ? String(g.score)
            : mode === "sprint"
              ? won
                ? seconds(time.current)
                : t.lines + "/40"
              : String(t.score),
          size = got.length * 16 <= w - 14 ? 16 : 8;
        text(c, got, x + w / 2, size > 8 ? 53 : 58, "center", 3, size);
        found = lines(c, last, end.cursor, [x + 4, 76, w - 8], 13);
      }
    }
    if (phase === "fall" && age > rows * 3 + 25)
      go(classic && old.rocket(g.score) ? "rocket" : "over");
    if (phase === "rocket" && age === 41) play("boom");
    if (phase === "rocket" && age === 176) play("win");
    if (phase === "rocket" && age > 480) go("over");
    // Las zonas que se tocan solo cambian con la pantalla.
    const sign = found.map((s) => s.id + s.box).join();
    if (zones.current !== sign) {
      zones.current = sign;
      place(found);
    }
  };

  // Tamaño: lo que quepa en múltiplos enteros, con sitio para los mandos en el móvil.
  const tall = portrait(),
    fit = useFit(WIDTH, HEIGHT, (W, H) =>
      tall
        ? [W - 16, H - 330]
        : look.frame === "console"
          ? [(W * 0.97 * 600) / 1182, (H * 0.98 * 540) / 664]
          : [W * 0.9, H],
    );
  const shade = useRef({ tint, k: fit.k, effects: look.effects, active });
  shade.current = { tint, k: fit.k, effects: look.effects, active };
  useEffect(() => {
    const s = screen(canvas.current!);
    let id = 0,
      last = performance.now(),
      due = 0,
      still = 0,
      idle = 0;
    const loop = (at: number) => {
      id = requestAnimationFrame(loop);
      const ms = Math.min(100, at - last);
      due += ms;
      last = at;
      // Mientras viaja la cámara, o con algo delante, la pantalla se queda quieta.
      if (!shade.current.active && still > 3) return void (due = 0);
      still = shade.current.active ? 0 : still + 1;
      // La consola va a 59,73 fotogramas sea cual sea la pantalla.
      let drawn = false;
      while (due >= 1000 / old.FPS) {
        due -= 1000 / old.FPS;
        // Los menús no necesitan sesenta cuadros por segundo.
        if (
          !["play", "fall", "rocket"].includes(
            stage.current?.dataset.phase || "",
          ) &&
          ++idle % 4
        ) {
          frame.current++;
          continue;
        }
        live.current(s.c, 1000 / old.FPS);
        drawn = true;
      }
      const { tint, k, effects } = shade.current;
      if (drawn) s.show(tint, k, effects);
    };
    live.current(s.c, 0);
    s.show(shade.current.tint, shade.current.k, shade.current.effects, true);
    stage.current!.dataset.ready = "";
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);

  // Con el dedo sobre la pantalla: arrastrar mueve, un toque gira y un tirón hacia abajo suelta.
  const finger = useRef<{ x: number; y: number; at: number; moved: boolean }>(
    undefined,
  );
  const lift = () => {
    finger.current = undefined;
    free("down");
  };
  const button = (b: Button, label: string) => ({
    type: "button" as const,
    "aria-label": label,
    tabIndex: -1,
    className: b + (down.includes(b) ? " on" : ""),
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      if (phase === "play") return hold(!classic && b === "up" ? "slam" : b);
      press((l) => [...l, b]);
      key(
        {
          up: "ArrowUp",
          down: "ArrowDown",
          left: "ArrowLeft",
          right: "ArrowRight",
          a: "Enter",
          b: "Escape",
          start: "Enter",
          select: "Shift",
          hold: "",
          slam: "",
        }[b],
      );
    },
    onPointerUp: () => (free(b), press([])),
    onPointerCancel: () => (free(b), press([])),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const names: Record<string, string> = {
    mode: "Modo " + modes[mode].toLowerCase(),
    options: "Opciones",
    start: "Empezar",
    hold: "Guardar pieza",
  };
  for (const n of levels(mode)) names["level-" + n] = "Nivel " + n;
  for (const r of menu?.rows || [])
    names[r.id] = (r.text + (r.value ? ": " + r.value : "")).toLowerCase();
  const tap = (id: string) => {
    if (id.startsWith("level-")) {
      point("level");
      choose(Number(id.slice(6)));
    } else if (id === "mode") {
      point("mode");
      swapMode(1);
    } else if (phase === "title" && id === "options") open("title");
    else if (id === "start") start();
    else if (id === "hold") hit("hold");
    else if (menu) menu.run(menu.rows.findIndex((r) => r.id === id));
  };
  return (
    <Room
      game="tetris"
      name="Tetris"
      frame={look.frame}
      effects={look.effects}
      style={
        {
          "--w": fit.w + "px",
          "--h": fit.h + "px",
          "--glass": palettes[tint].tones[0],
        } as React.CSSProperties
      }
    >
      {look.frame === "subtle" && !tall && (
        // El mismo plástico de la portada, a la misma escala.
        <svg className="plastic" viewBox="0 0 1182 664" aria-hidden="true">
          <defs>
            <linearGradient
              id="boy-shell"
              gradientUnits="userSpaceOnUse"
              gradientTransform="scale(1182 664)"
              x2=".35"
              y2="1"
            >
              <stop stopColor="#7469c6" />
              <stop offset=".45" stopColor="#5349a4" />
              <stop offset="1" stopColor="#3c337f" />
            </linearGradient>
          </defs>
          <rect
            x="-900"
            y="-200"
            width="2982"
            height="1064"
            fill="url(#boy-shell)"
          />
          {/* Rejilla del altavoz. */}
          <path
            d="M1013 584l12 38M1028 580l12 38M1043 575l12 38M1058 571l12 38M1073 566l12 38M1088 561l12 38"
            transform="translate(-6 -44)"
            stroke="#241e55"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </svg>
      )}
      <div className="boy">
        <div className="bezel">
          <div
            className="stage"
            data-screen
            data-phase={phase}
            ref={stage}
            onPointerDown={(e) => {
              if (phase === "controls") return go("options");
              if (phase === "rocket") return void (early() || go("over"));
              if (phase !== "play") return;
              if ((e.target as Element).closest(".spot")) return;
              if (e.pointerType === "mouse") return go("pause");
              e.currentTarget.setPointerCapture(e.pointerId);
              finger.current = {
                x: e.clientX,
                y: e.clientY,
                at: performance.now(),
                moved: false,
              };
            }}
            onPointerMove={(e) => {
              const f = finger.current,
                u = (fit.w / WIDTH) * 8;
              if (!f || phase !== "play") return;
              const dx = e.clientX - f.x,
                dy = e.clientY - f.y;
              if (Math.abs(dx) > u && Math.abs(dx) > Math.abs(dy)) {
                const b = dx > 0 ? "right" : "left";
                hit(b);
                free(b);
                f.x = e.clientX;
                f.y = e.clientY;
                f.moved = true;
              } else if (dy > u * 1.5) {
                f.moved = true;
                if (!classic && dy / (performance.now() - f.at) > 0.7) {
                  finger.current = undefined;
                  act.slam();
                } else hit("down");
              }
            }}
            onPointerUp={() => {
              if (finger.current && !finger.current.moved && phase === "play")
                hit("a");
              lift();
            }}
            onPointerCancel={lift}
          >
            <canvas
              ref={canvas}
              role="img"
              aria-label={
                phase === "pause"
                  ? "En pausa"
                  : phase === "over"
                    ? "Fin de la partida"
                    : "Pantalla de Tetris"
              }
            />
            <Spots
              size={[WIDTH, HEIGHT]}
              spots={spots}
              names={names}
              over={(id) => {
                if (menu) menu.point(menu.rows.findIndex((r) => r.id === id));
              }}
              run={tap}
            />
          </div>
          {(look.frame !== "subtle" ||
            tall ||
            (innerHeight - fit.h) / 2 > fit.w * 0.05) && (
            <span className="brandname" aria-hidden="true">
              megu boy
            </span>
          )}
        </div>
        <div className="dpad">
          <button {...button("up", "Arriba")} />
          <button {...button("left", "Izquierda")} />
          <button {...button("right", "Derecha")} />
          <button {...button("down", "Abajo")} />
          <i />
        </div>
        <div className="buttons">
          <button {...button("b", "Botón B")}>B</button>
          <button {...button("a", "Botón A")}>A</button>
        </div>
        <div className="pills">
          <div>
            <button {...button("select", "Select")} />
            <small>SELECT</small>
          </div>
          <div>
            <button {...button("start", "Start")} />
            <small>START</small>
          </div>
        </div>
        <div className="speaker" aria-hidden="true" />
      </div>
    </Room>
  );
}

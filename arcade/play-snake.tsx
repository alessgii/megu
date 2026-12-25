import "@fontsource/press-start-2p/latin-400.css";
import React, { useEffect, useRef, useState } from "react";
import { field, size, title } from "./fono";
import {
  calm,
  play,
  remember,
  useInterruption,
  useKeys,
  useRecords,
  useSetting,
} from "./kit";
import { box, lines, plate, screen, text, type C, type Spot } from "./lcd";
import {
  leave,
  plain,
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
import {
  begin,
  delay,
  step,
  turn,
  type Pace,
  type Snake,
  type Way,
} from "./snake";

const arrows: Record<string, Way> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
  // Como en el teléfono.
  2: "up",
  8: "down",
  4: "left",
  6: "right",
};
const paces: Record<Pace, string> = {
  calm: "TRANQUILO",
  normal: "NORMAL",
  fast: "VELOZ",
};
type Phase = "title" | "options" | "play" | "pause" | "fall" | "over";
type Edge = "walls" | "open";
const markId = (pace: Pace, edge: Edge) =>
  "snake-" + pace + (edge === "open" ? "-open" : "");
// En vertical, el tablero también lo es.
const shape = (): [number, number] => (portrait() ? [15, 19] : [24, 15]);
const entries = (pace: Pace, edge: Edge): [string, string][] => [
  ["pace", paces[pace]],
  ["edge", edge === "walls" ? "CON PARED" : "SIN PARED"],
  ["options", "OPCIONES"],
];

// La portada del estante es este mismo menú.
export function coverSnake(best: (id: string) => number | undefined) {
  const canvas = document.createElement("canvas"),
    area = size(...shape()),
    lcd = screen(canvas, ...area),
    pace = (remember("snake-pace") as Pace) || "normal",
    edge = (remember("snake-edge") as Edge) || "walls";
  canvas.className = "cristal";
  const draw = () => {
    title(lcd.c, area, {
      rows: entries(paces[pace] ? pace : "normal", edge),
      cursor: 0,
      record: best(markId(pace, edge)) ?? 0,
      blink: true,
      step: 14,
    });
    lcd.show("phone", 5, remember("snake-glass") !== "off", true);
  };
  draw();
  void document.fonts.load('8px "Press Start 2P"').then(draw);
  return canvas;
}

export default function SnakeGame({
  active,
  leaving,
}: {
  active: boolean;
  leaving: boolean;
}) {
  const { best, submit } = useRecords(),
    look = useLook("snake");
  const [pace, setPace] = useSetting<Pace>("snake-pace", "normal", [
      "calm",
      "normal",
      "fast",
    ]),
    [edge, setEdge] = useSetting<Edge>("snake-edge", "walls", [
      "walls",
      "open",
    ]);
  const [[cols, rows]] = useState(shape),
    area = size(cols, rows),
    id = markId(pace, edge);
  const make = () => begin(cols, rows, edge === "walls");
  const game = useRef<Snake>(null!);
  // Lo que quedó a medias, si es de este tablero.
  const [half] = useState(() => {
    const h = stashed<{ id: string; game: Snake }>("snake");
    return h?.id === id && h.game.w === cols && h.game.h === rows
      ? h.game
      : undefined;
  });
  game.current ??= half || make();
  const [phase, enter] = useState<Phase>("title"),
    [back, from] = useState<Phase>("title"),
    [cursor, point] = useState(0),
    [record, celebrate] = useState(false),
    [spots, place] = useState<Spot[]>([]),
    [down, press] = useState("");
  const clock = useRef(0),
    since = useRef(performance.now()),
    fat = useRef(new Set<string>()),
    canvas = useRef<HTMLCanvasElement>(null),
    stage = useRef<HTMLDivElement>(null);
  const go = (p: Phase) => {
    since.current = performance.now();
    enter(p);
  };
  const start = () => {
    game.current = make();
    clock.current = 0;
    fat.current.clear();
    celebrate(false);
    stash("snake", undefined);
    go("play");
    play("tick");
  };
  const rest = () => {
    if (phase !== "play") return;
    stash("snake", { id, game: game.current });
    snap("snake", canvas.current);
    go("pause");
  };
  useInterruption(rest, active);
  // Al llegar la cámara, la partida a medias espera en pausa.
  useEffect(() => {
    if (active && phase === "title" && half && stashed("snake")) go("pause");
  }, [active]);
  const under = phase === "pause" || (phase === "options" && back === "pause");
  useSession({
    playing: phase === "play",
    live: phase === "play" || under,
    resume: () => (phase === "play" || under) && go("play"),
    restart: start,
    async save() {
      if (
        (phase === "play" || under) &&
        !stash("snake", { id, game: game.current })
      )
        throw new Error();
    },
    drop: () => void stash("snake", undefined),
  });
  const home = () => {
    stash("snake", undefined);
    go("title");
  };
  useEffect(() => {
    if (leaving) enter("title");
  }, [leaving]);

  const options: Row[] = [
    ...look.rows.map((r) => ({
      ...r,
      text: plain(r.text),
      value: plain(r.value!),
    })),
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
          : undefined;
  const first = entries(pace, edge);
  function change(which: string, by: 1 | -1) {
    const all = Object.keys(paces) as Pace[];
    if (which === "pace") setPace(all[(all.indexOf(pace) + by + 3) % 3]);
    else if (which === "edge") setEdge(edge === "walls" ? "open" : "walls");
    else return;
    play("turn");
  }
  function key(k: string, repeat = false) {
    if (k === "5" || k === "0") k = "Enter";
    const way = arrows[k];
    if (phase === "play") {
      if (way) turn(game.current, way);
      else if ([" ", "p", "Escape", "Enter"].includes(k)) {
        if (!repeat) rest();
      } else return false;
      return true;
    }
    if (phase === "fall") return true;
    if (phase === "title") {
      if (way === "up" || way === "down") {
        point((cursor + (way === "up" ? -1 : 1) + first.length) % first.length);
        play("turn");
      } else if (way) change(first[cursor][0], way === "left" ? -1 : 1);
      else if (k === "Escape" || k === "z") leave();
      else if (["Enter", " ", "x"].includes(k)) {
        if (first[cursor][0] === "options") open("title");
        else start();
      } else return false;
      return true;
    }
    // Un giro de más al chocar no debe elegir nada.
    if (phase === "over" && performance.now() - since.current < 350)
      return true;
    const named = {
      up: "ArrowUp",
      down: "ArrowDown",
      left: "ArrowLeft",
      right: "ArrowRight",
    };
    return menu?.key(way ? named[way] : k) ?? false;
  }
  useKeys((k, e) => key(k, e.repeat), active);
  useGamepad({ a: "Enter", b: "Escape", start: "Enter" }, active);

  const zones = useRef("");
  const live = useRef<(c: C, ms: number, now: number) => void>(null!);
  live.current = (c, ms, now) => {
    const s = game.current,
      [w, h] = area,
      age = now - since.current,
      top = best(id) ?? 0;
    let found: Spot[] = [];
    if (phase === "play" && !s.over) {
      clock.current += ms;
      for (
        let every = delay(s, pace);
        clock.current >= every && !s.over;
        every = delay(s, pace)
      ) {
        clock.current -= every;
        step(s);
        const { x, y } = s.body[0];
        if (s.ate) {
          play(s.ate === "bonus" ? "bonus" : "eat");
          // El bocado se ve bajar por el cuerpo.
          fat.current.add(x + "," + y);
        }
        for (const f of fat.current)
          if (!s.body.some((b) => b.x + "," + b.y === f)) fat.current.delete(f);
        if (s.over) {
          stash("snake", undefined);
          play(s.over === "won" ? "win" : "lose");
          celebrate(submit(id, s.score, s.over === "won"));
          go("fall");
        }
      }
    }
    if (phase === "title")
      found = title(c, area, {
        rows: first,
        cursor,
        record: top,
        blink: now % 2600 < 1700,
        step: calm() ? 14 : 14 + Math.floor(age / 170),
      });
    else if (phase === "options") {
      box(c, 0, 0, w, h, 0);
      box(c, 0, 0, w, 12, 3);
      text(c, "OPCIONES", w / 2, 2, "center", 0);
      if (w > 120) found = lines(c, options, setup.cursor, [2, 22, w - 4], 13);
      else
        // En la pantalla estrecha, el valor va debajo.
        found = options.map((r, i) => {
          const y = 16 + i * 20,
            on = i === setup.cursor,
            tone = on ? 0 : 3;
          box(c, 1, y - 1, w - 2, r.value ? 19 : 10, on ? 3 : 0);
          text(c, r.text.replace("PANT.", ""), 4, y, "left", tone);
          if (r.value) text(c, r.value, w - 4, y + 9, "right", tone);
          return { id: r.id, box: [1, y - 1, w - 2, r.value ? 19 : 10] };
        });
    } else {
      field(c, area, s, {
        shown: phase !== "fall" || Math.floor(age / 110) % 2 === 1,
        record: Math.max(top, s.score),
        fat: fat.current,
        beat: now % 400 < 200,
      });
      const wide = 90,
        x = Math.round((w - wide) / 2);
      // Con el menú guía delante, el juego enseña solo su tablero.
      if (phase === "pause" && active) {
        const y = Math.round((h - 86) / 2) + 4;
        plate(c, x, y, wide, 86);
        text(c, "PAUSA", w / 2, y + 9, "center");
        found = lines(c, halt, pause.cursor, [x + 4, y + 23, wide - 8], 12);
      }
      if (phase === "over") {
        const y = Math.round((h - 82) / 2) + 4;
        plate(c, x, y, wide, 82);
        text(
          c,
          record ? "RECORD!" : s.over === "won" ? "COMPLETO" : "FIN",
          w / 2,
          y + 9,
          "center",
        );
        text(c, String(s.score), w / 2, y + 21, "center", 3, 16);
        found = lines(c, last, end.cursor, [x + 4, y + 43, wide - 8], 12);
      }
    }
    if (phase === "fall" && age > 750) go("over");
    const sign = found.map((s) => s.id + s.box).join();
    if (zones.current !== sign) {
      zones.current = sign;
      place(found);
    }
  };
  const tall = portrait(),
    fit = useFit(...area, (W, H) =>
      tall
        ? [W - 24, look.frame === "none" ? H - 40 : H * 0.56]
        : look.frame === "console"
          ? [W * 0.6, H * 0.46]
          : [W * 0.92, H],
    ),
    keypad = look.frame === "console" || (tall && look.frame !== "none");
  const shade = useRef({ k: fit.k, effects: look.effects, active });
  shade.current = { k: fit.k, effects: look.effects, active };
  useEffect(() => {
    const s = screen(canvas.current!, ...area);
    let frame = 0,
      last = performance.now(),
      drawn = 0,
      idle = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      // Mientras viaja la cámara, o con algo delante, la pantalla se queda quieta.
      if (!shade.current.active && drawn > 3) return;
      drawn = shade.current.active ? 0 : drawn + 1;
      // La serpiente da ocho o quince pasos por segundo: no hace falta pintar sesenta veces.
      const playing = stage.current?.dataset.phase === "play";
      if (++idle % (playing ? 2 : 4)) return;
      const ms = Math.min(60, Math.max(0, now - last));
      last = now;
      live.current(s.c, ms, now);
      // A menos cuadros, la estela del cristal se haría eterna: solo jugando.
      s.show("phone", shade.current.k, shade.current.effects, !playing);
    };
    live.current(s.c, 0, last);
    s.show("phone", shade.current.k, shade.current.effects, true);
    stage.current!.dataset.ready = "";
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);
  const touch = useRef<[number, number]>(undefined);
  const names: Record<string, string> = {
    pace: "Velocidad: " + paces[pace].toLowerCase(),
    edge: edge === "walls" ? "Bordes: con pared" : "Bordes: sin pared",
    options: "Opciones",
    start: "Empezar",
  };
  for (const r of menu?.rows || [])
    names[r.id] = (r.text + (r.value ? ": " + r.value : "")).toLowerCase();
  const button = (label: string, k: string, className?: string) => (
    <button
      type="button"
      key={label}
      tabIndex={-1}
      className={(className || "") + (down === label ? " on" : "")}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        press(label);
        key(k);
      }}
      onPointerUp={() => press("")}
      onPointerCancel={() => press("")}
      onContextMenu={(e) => e.preventDefault()}
    >
      {className === "up" || className === "down" ? null : className ===
        "call" ? (
        <i />
      ) : (
        label
      )}
    </button>
  );
  return (
    <Room
      game="snake"
      name="Snake"
      frame={look.frame}
      effects={look.effects}
      style={
        { "--w": fit.w + "px", "--h": fit.h + "px" } as React.CSSProperties
      }
    >
      {look.frame === "subtle" && !tall && (
        // La misma carcasa de la portada, a la misma escala.
        <svg className="plastic" viewBox="0 0 384 820" aria-hidden="true">
          <defs>
            <linearGradient
              id="fono-shell"
              gradientUnits="userSpaceOnUse"
              gradientTransform="translate(4 34) scale(376 784)"
              x2="1"
              y2=".25"
            >
              <stop stopColor="#ffd35c" />
              <stop offset=".55" stopColor="#f0ab1f" />
              <stop offset="1" stopColor="#b87708" />
            </linearGradient>
          </defs>
          <rect
            x="-600"
            y="-400"
            width="1584"
            height="1600"
            fill="url(#fono-shell)"
          />
          <path
            d="M66 104H318Q342 104 342 128V356Q342 406 292 406H92Q42 406 42 356V128Q42 104 66 104Z"
            fill="#26221a"
          />
        </svg>
      )}
      <div className="fono">
        <div className="cristalera">
          <div
            className="stage"
            data-screen
            data-phase={phase}
            ref={stage}
            onPointerDown={(e) => {
              if (phase !== "play") return;
              if (e.pointerType === "mouse") return go("pause");
              touch.current = [e.clientX, e.clientY];
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!touch.current || phase !== "play") return;
              const dx = e.clientX - touch.current[0],
                dy = e.clientY - touch.current[1];
              if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
              turn(
                game.current,
                Math.abs(dx) > Math.abs(dy)
                  ? dx > 0
                    ? "right"
                    : "left"
                  : dy > 0
                    ? "down"
                    : "up",
              );
              touch.current = [e.clientX, e.clientY];
            }}
            onPointerUp={() => {
              touch.current = undefined;
            }}
          >
            <canvas
              ref={canvas}
              role="img"
              aria-label={
                phase === "pause"
                  ? "En pausa"
                  : phase === "over"
                    ? "Fin de la partida"
                    : "Pantalla de Snake"
              }
            />
            <Spots
              size={area}
              spots={spots}
              names={names}
              over={(id) => {
                if (menu) menu.point(menu.rows.findIndex((r) => r.id === id));
              }}
              run={(id) => {
                if (menu) menu.run(menu.rows.findIndex((r) => r.id === id));
                else if (id === "start") start();
                else if (id === "options") open("title");
                else {
                  point(first.findIndex(([x]) => x === id));
                  change(id, 1);
                }
              }}
            />
          </div>
          <span className="brandname" aria-hidden="true">
            megu fono
          </span>
        </div>
        {keypad && (
          <div className="keypad">
            {button("Bajar", "ArrowDown", "down")}
            {button("Pausa", phase === "play" ? "p" : "Enter", "call")}
            {button("Subir", "ArrowUp", "up")}
            {"123456789✱0#"
              .split("")
              .map((n) => button(n, /\d/.test(n) ? n : ""))}
          </div>
        )}
        {tall && !keypad && phase === "play" && (
          <button
            type="button"
            className="halt"
            onClick={() => go("pause")}
            aria-label="Pausa"
          />
        )}
      </div>
    </Room>
  );
}

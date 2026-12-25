import "@fontsource/press-start-2p/latin-400.css";
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  calm,
  play,
  seconds,
  useInterruption,
  useKeys,
  useRecords,
  useSetting,
} from "./kit";
import {
  chord,
  field,
  levels,
  mark,
  reveal,
  type Field,
  type Level,
} from "./mines";
import {
  leave,
  portrait,
  Room,
  touchy,
  useGamepad,
  useLook,
  useMenu,
  type Row,
} from "./room";
import { stash, stashed, useSession } from "./session";

// Dibujos de 16 por 16 puntos.
const inks: Record<string, string> = {
  "#": "#111",
  r: "#e0142c",
  w: "#fff",
  y: "#ffd257",
  g: "#7d7d7d",
};
function Pixels({ art }: { art: string[] }) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {art.flatMap((row, y) =>
        [...row.matchAll(/([#rwyg])\1*/g)].map((m) => (
          <path
            key={y + "-" + m.index}
            d={`M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`}
            fill={inks[m[1]]}
          />
        )),
      )}
    </svg>
  );
}
const flag = [
  "",
  "",
  "       rr",
  "     rrrr",
  "   rrrrrr",
  "  rrrrrrr",
  "   rrrrrr",
  "     rrrr",
  "       rr",
  "        #",
  "        #",
  "      ####",
  "    ########",
  "    ########",
];
const mine = [
  "",
  "       #",
  "       #",
  "   # ##### #",
  "    #######",
  "   #########",
  "   ##ww#####",
  "   ##ww#####",
  " #############",
  "   #########",
  "   #########",
  "    #######",
  "   # ##### #",
  "       #",
  "       #",
];
const spade = [
  "",
  "       ##",
  "      ####",
  "      #  #",
  "      ####",
  "       ##",
  "       ##",
  "       ##",
  "    ########",
  "    #gggggg#",
  "    #gggggg#",
  "    #gggggg#",
  "     #gggg#",
  "      #gg#",
  "       ##",
];
type Mood = "fine" | "tense" | "won" | "lost";
function Face({ mood }: { mood: Mood }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle
        cx="20"
        cy="20"
        r="17"
        fill="#ffd23a"
        stroke="#111"
        strokeWidth="2.5"
      />
      <g fill="none" stroke="#111" strokeWidth="2.6">
        {mood === "lost" ? (
          <path d="M10.500 12.500l6 6M16.500 12.500l-6 6M23.500 12.500l6 6M29.500 12.500l-6 6" />
        ) : mood === "won" ? (
          <path
            d="M4 14H36M9.500 14v3q0 4 4 4t4-4v-3ZM22.500 14v3q0 4 4 4t4-4v-3Z"
            fill="#111"
          />
        ) : (
          <g fill="#111" stroke="none">
            <circle cx="13.500" cy="16" r="2.700" />
            <circle cx="26.500" cy="16" r="2.700" />
          </g>
        )}
        {mood === "tense" ? (
          <circle cx="20" cy="27" r="4" />
        ) : mood === "lost" ? (
          <path d="M11 30q9-9 18 0" />
        ) : (
          <path d="M11 24q9 9 18 0" />
        )}
      </g>
    </svg>
  );
}
function Counter({ label, value }: { label: string; value: number }) {
  const n = Math.max(-99, Math.min(999, value));
  return (
    <span className="counter" role="img" aria-label={label + ": " + value}>
      {n < 0 ? "-" + String(-n).padStart(2, "0") : String(n).padStart(3, "0")}
    </span>
  );
}
// Una ventana del escritorio.
function Pane({
  title,
  close,
  className = "",
  children,
}: {
  title: string;
  close?: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={"pane " + className} role="dialog" aria-label={title}>
      <div className="caption">
        <b>{title}</b>
        {close && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Cerrar"
            onClick={close}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" stroke="#111" strokeWidth="2" />
            </svg>
          </button>
        )}
      </div>
      {children}
    </section>
  );
}
function Rows({
  rows,
  menu,
}: {
  rows: Row[];
  menu: ReturnType<typeof useMenu>;
}) {
  return (
    <div className="rows">
      {rows.map((r, i) =>
        r.turn ? (
          <div
            key={r.id}
            className={"pick" + (i === menu.cursor ? " on" : "")}
            onPointerMove={(e) => e.pointerType === "mouse" && menu.point(i)}
          >
            <span>{r.text}</span>
            <button
              type="button"
              tabIndex={-1}
              aria-label={r.text + ": " + r.value}
              onClick={() => menu.run(i)}
            >
              <em>{r.value}</em>
              <i />
            </button>
          </div>
        ) : (
          <button
            type="button"
            key={r.id}
            tabIndex={-1}
            className={"push" + (i === menu.cursor ? " on" : "")}
            aria-current={!!r.value || undefined}
            onPointerMove={(e) => e.pointerType === "mouse" && menu.point(i)}
            onClick={() => menu.run(i)}
          >
            <span>{r.text}</span>
          </button>
        ),
      )}
    </div>
  );
}

const Tile = memo(function Tile({
  i,
  x,
  y,
  look,
  near,
  wait,
  cursor,
}: {
  i: number;
  x: number;
  y: number;
  // Cómo se ve: tapada, abierta, con bandera, mina, mina pisada o bandera equivocada.
  look: "" | "open" | "flag" | "mine" | "hit" | "wrong";
  near: number;
  wait: number;
  cursor: boolean;
}) {
  const text = {
    "": "tapada",
    open: near ? near + (near === 1 ? " mina cerca" : " minas cerca") : "libre",
    flag: "con bandera",
    mine: "mina",
    hit: "mina pisada",
    wrong: "bandera equivocada",
  }[look];
  return (
    <button
      type="button"
      data-i={i}
      data-n={look === "open" && near ? near : undefined}
      className={"tile " + look + (cursor ? " here" : "")}
      style={wait ? { animationDelay: wait + "ms" } : undefined}
      tabIndex={cursor ? 0 : -1}
      aria-label={`Fila ${y + 1}, columna ${x + 1}: ${text}`}
    >
      {look === "open" && near ? (
        near
      ) : look === "flag" ? (
        <Pixels art={flag} />
      ) : look === "mine" || look === "hit" || look === "wrong" ? (
        <Pixels art={mine} />
      ) : null}
    </button>
  );
});
export function look(f: Field, i: number) {
  if (f.over === "lost") {
    if (i === f.hit) return "hit";
    if (f.flag[i]) return f.mine[i] ? "flag" : "wrong";
    if (f.mine[i]) return "mine";
  }
  return f.open[i] ? "open" : f.flag[i] ? "flag" : "";
}

type Panel = "" | "menu" | "pause" | "options" | "times" | "help" | "over";
const all = Object.keys(levels) as Level[];

export default function MinesGame({
  active,
  leaving,
}: {
  active: boolean;
  leaving: boolean;
}) {
  const { book, best, submit } = useRecords(),
    gear = useLook("mines");
  const [level, setLevel] = useSetting<Level>("mines-level", "easy", all);
  const [tall] = useState(portrait),
    [finger] = useState(touchy);
  const make = (l: Level) => {
    const { w, h, mines } = levels[l];
    return tall && w > h ? field(h, w, mines) : field(w, h, mines);
  };
  const game = useRef<Field>(null!);
  const [half] = useState(() => {
    const h = stashed<{ level: Level; field: Field; time: number }>("mines");
    return h?.level === level ? h : undefined;
  });
  game.current ??= half?.field || make(level);
  const f = game.current,
    id = "mines-" + level;
  const [round, again] = useState(0),
    [, redraw] = useState(0),
    [cursor, point] = useState(() => middle(f)),
    [keyed, steer] = useState(false),
    [flagging, plantFlags] = useState(false),
    [panel, show] = useState<Panel>(""),
    [back, from] = useState<Panel>(""),
    [tense, clench] = useState(false),
    [record, celebrate] = useState(false),
    [ms, tick] = useState(half?.time || 0);
  const time = useRef(half?.time || 0),
    since = useRef(0),
    waits = useRef(new Map<number, number>()),
    grid = useRef<HTMLDivElement>(null);
  const covered = !["", "menu", "over"].includes(panel) && !f.over,
    running = f.mine.length > 0 && !f.over && !covered && active;
  useEffect(() => {
    if (!running) return;
    since.current = performance.now();
    const t = setInterval(
      () => tick(time.current + performance.now() - since.current),
      100,
    );
    return () => {
      clearInterval(t);
      time.current += performance.now() - since.current;
      tick(time.current);
    };
  }, [running, round]);
  const begun = f.mine.length > 0 && !f.over,
    store = () =>
      stash("mines", {
        level,
        field: game.current,
        time: time.current + (running ? performance.now() - since.current : 0),
      });
  const rest = () => {
    if (!begun || covered) return;
    store();
    show("pause");
  };
  useInterruption(rest, active);
  // La partida a medias espera en pausa a que llegue la cámara.
  useEffect(() => {
    if (active && half && !panel && begun && game.current === half.field)
      show("pause");
  }, [active]);
  useSession({
    playing: begun && !covered,
    live: begun,
    resume: () => begun && show(""),
    restart: () => start(),
    async save() {
      if (begun && !store()) throw new Error();
    },
    drop: () => void stash("mines", undefined),
  });
  useEffect(() => {
    if (leaving) show("");
  }, [leaving]);
  // Al acabar se ve primero el tablero; el aviso llega después.
  useEffect(() => {
    if (!f.over) return;
    const t = setTimeout(() => {
      ending.point(0);
      show((p) => p || "over");
    }, 1300);
    return () => clearTimeout(t);
  }, [f.over, round]);
  const start = (l = level) => {
    game.current = make(l);
    time.current = 0;
    stash("mines", undefined);
    waits.current.clear();
    tick(0);
    point(middle(game.current));
    show("");
    celebrate(false);
    again((n) => n + 1);
  };
  function done(opened: number[], from: number) {
    const f = game.current;
    if (!opened.length) return;
    // Las casillas se abren en onda desde la pulsada.
    waits.current.clear();
    const far = (i: number) =>
      Math.hypot(
        (i % f.w) - (from % f.w),
        Math.floor(i / f.w) - Math.floor(from / f.w),
      );
    for (const i of opened)
      waits.current.set(i, Math.min(420, Math.round(far(i) * 26)));
    if (f.over) stash("mines", undefined);
    if (f.over === "lost") {
      f.mine.forEach((m, i) => {
        if (m) waits.current.set(i, Math.min(900, Math.round(far(i) * 45)));
      });
      play("boom");
      submit(id);
    } else if (f.over === "won") {
      const total = time.current + performance.now() - since.current;
      play("win");
      celebrate(submit(id, Math.max(1, Math.round(total)), true));
    } else play("open");
  }
  const act = useCallback((i: number, flag: boolean) => {
    const f = game.current;
    if (f.over) return;
    point(i);
    if (f.open[i]) done(chord(f, i), i);
    else if (flag) {
      if (!f.mine.length) return;
      mark(f, i);
      play("flag");
    } else done(reveal(f, i), i);
    redraw((n) => n + 1);
  }, []);
  // Mantener pulsado pone una bandera; el clic que llega después se descarta.
  const press = useRef<{ timer: number; spent: boolean }>({
    timer: 0,
    spent: false,
  });
  const at = (e: React.SyntheticEvent) => {
    const tile = (e.target as Element).closest<HTMLElement>("[data-i]");
    return tile ? Number(tile.dataset.i) : -1;
  };
  const release = () => {
    clearTimeout(press.current.timer);
    clench(false);
  };

  const pick = (l: Level) => {
    setLevel(l);
    start(l);
  };
  const open = (p: Panel) => {
    from(panel === "menu" ? "" : panel);
    (({ options: setup, times: only, help: only })[p as string] ?? halt).point(
      0,
    );
    show(p);
  };
  const close = () => show(back);
  const options: Row[] = [
    {
      id: "level",
      text: "Nivel",
      value: levels[level].name,
      // Cambiar de nivel empieza otro tablero.
      turn: (by) => {
        const l = all[(all.indexOf(level) + by + 3) % 3];
        setLevel(l);
        start(l);
        from("");
        show("options");
      },
    },
    ...gear.rows,
    { id: "back", text: "Aceptar", act: close },
  ];
  const paused: Row[] = [
      { id: "resume", text: "Seguir", act: () => show("") },
      { id: "again", text: "Reiniciar", act: () => start() },
      { id: "options", text: "Opciones", act: () => open("options") },
      { id: "leave", text: "Volver al estante", act: leave },
    ],
    ended: Row[] = [
      { id: "again", text: "Otra vez", act: () => start() },
      { id: "leave", text: "Volver al estante", act: leave },
    ],
    drop: Row[] = [
      { id: "new", text: "Nueva", act: () => start() },
      ...all.map((l) => ({
        id: l,
        text: levels[l].name,
        value: l === level ? "✓" : "",
        act: () => pick(l),
      })),
      { id: "times", text: "Mejores tiempos", act: () => open("times") },
      { id: "leave", text: "Volver al estante", act: leave },
    ],
    accept: Row[] = [{ id: "back", text: "Aceptar", act: close }];
  const halt = useMenu(paused, () => show("")),
    setup = useMenu(options, close),
    ending = useMenu(ended, () => show("")),
    list = useMenu(drop, () => show("")),
    only = useMenu(accept, close);
  const menu = {
    "": undefined,
    menu: list,
    pause: halt,
    options: setup,
    times: only,
    help: only,
    over: ending,
  }[panel];
  useKeys((key) => {
    if (key === "r" && !covered) start();
    else if (menu) {
      if (panel === "menu" && key === "m") show("");
      else return menu.key(key);
    } else if (["Escape", "p", "z"].includes(key)) {
      halt.point(0);
      if (begun) store();
      show("pause");
    } else if (key === "m") {
      list.point(0);
      show("menu");
    } else if (key === "f") {
      steer(true);
      act(cursor, true);
    } else if (key === "Enter" || key === " " || key === "x") {
      if (f.over) start();
      else {
        steer(true);
        act(cursor, false);
      }
    } else if (key.startsWith("Arrow")) {
      const x = cursor % f.w,
        y = Math.floor(cursor / f.w),
        dx = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0,
        dy = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0,
        to =
          Math.min(f.h - 1, Math.max(0, y + dy)) * f.w +
          Math.min(f.w - 1, Math.max(0, x + dx));
      // La primera flecha solo enseña dónde está el cursor.
      if (keyed) point(to);
      steer(true);
      grid
        .current!.querySelector<HTMLElement>(
          `[data-i="${keyed ? to : cursor}"]`,
        )!
        .focus({ preventScroll: !tall });
    } else return false;
    return true;
  }, active);
  useGamepad(
    { a: "Enter", b: "Escape", x: "f", start: "p", select: "m" },
    active,
  );

  const [, resize] = useState(0);
  useEffect(() => {
    const again = () => resize((n) => n + 1);
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);
  // La ventana se hace tan grande como deje la pantalla; la casilla mide puntos enteros.
  const whole = gear.frame === "console" && !tall,
    W = innerWidth * (whole ? 0.66 : 1),
    H = innerHeight * (whole ? 0.72 : 1),
    q = tall ? 1 : Math.max(0.75, H / 768),
    tools = finger || tall,
    chrome = tall ? 216 : 123 * q,
    room = tall ? 16 : 20 * q,
    fit = Math.floor(
      Math.min((W - room - 26 * q) / f.w, (H - room - chrome) / f.h),
    ),
    // Con el dedo hace falta una casilla que se pueda acertar: si no cabe, el tablero se desliza.
    t = tools ? Math.max(30, fit) : Math.max(12, fit);
  const left = f.mines - f.flag.filter(Boolean).length,
    stats = book.stats[id],
    aside = (W - t * f.w) / 2 > 150 * q && !tall,
    mood: Mood = f.over || (tense ? "tense" : "fine");
  const icon = (label: string, run: () => void, art: React.ReactNode) => (
    <button type="button" tabIndex={-1} onClick={run}>
      <svg viewBox="0 0 48 44" aria-hidden="true">
        {art}
      </svg>
      <span>{label}</span>
    </button>
  );
  const desk = (
    <div className="desk" data-screen="cover" data-ready="">
      {aside && (
        <div className="icons">
          {icon(
            "Estante",
            leave,
            <path d="M2 8h16l5 6h23v28H2Z" fill="#ffd257" />,
          )}
          {icon(
            "Ayuda",
            () => open("help"),
            <>
              <path d="M4 2h34l8 8v34H4Z" fill="#fff" />
              <path
                d="M12 18h24M12 26h24M12 34h16"
                stroke="#0f7f80"
                strokeWidth="3"
              />
            </>,
          )}
        </div>
      )}
      <section className="pane main" aria-label="Buscaminas">
        <div className="caption">
          <b>Buscaminas</b>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Volver al estante"
            onClick={leave}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" stroke="#111" strokeWidth="2" />
            </svg>
          </button>
        </div>
        <div className="menubar">
          <button
            type="button"
            tabIndex={-1}
            aria-expanded={panel === "menu"}
            onClick={() => {
              list.point(0);
              show(panel === "menu" ? "" : "menu");
            }}
          >
            Partida
          </button>
          <button type="button" tabIndex={-1} onClick={() => open("options")}>
            Opciones
          </button>
          <button type="button" tabIndex={-1} onClick={() => open("help")}>
            Ayuda
          </button>
          <span>{levels[level].name}</span>
          {panel === "menu" && (
            <div className="drop">
              <Rows rows={drop} menu={list} />
            </div>
          )}
        </div>
        <div className="counters">
          <Counter label="Minas por marcar" value={left} />
          <button
            type="button"
            className="face"
            tabIndex={-1}
            aria-label="Tablero nuevo"
            onClick={() => start()}
          >
            <Face mood={mood} />
          </button>
          <Counter label="Segundos" value={Math.floor(ms / 1000)} />
        </div>
        <div className="pan">
          <div
            key={round}
            ref={grid}
            className={
              "tiles-grid " +
              f.over +
              (covered ? " covered" : "") +
              (keyed ? " keyed" : "") +
              (calm() ? "" : " waves")
            }
            style={{ "--cols": f.w } as React.CSSProperties}
            role="group"
            aria-label={"Tablero de " + f.w + " por " + f.h}
            onPointerDown={(e) => {
              const i = at(e);
              press.current.spent = false;
              steer(false);
              if (i < 0 || f.over) return;
              if (e.button === 0 && !f.flag[i]) clench(true);
              if (e.pointerType === "mouse") return;
              press.current.timer = window.setTimeout(() => {
                press.current.spent = true;
                navigator.vibrate?.(25);
                act(i, true);
                clench(false);
              }, 340);
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onPointerLeave={release}
            onClick={(e) => {
              const i = at(e);
              // Con teclado ya lo hizo la tecla.
              if (i >= 0 && e.detail && !press.current.spent) act(i, flagging);
              press.current.spent = false;
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              const i = at(e);
              if (
                i >= 0 &&
                (e.nativeEvent as PointerEvent).pointerType !== "touch"
              )
                act(i, true);
            }}
          >
            {f.open.map((_, i) => (
              <Tile
                key={i}
                i={i}
                x={i % f.w}
                y={Math.floor(i / f.w)}
                look={look(f, i)}
                near={f.near[i] || 0}
                wait={waits.current.get(i) || 0}
                cursor={i === cursor}
              />
            ))}
          </div>
        </div>
        {tools && (
          <div className="tools">
            <button
              type="button"
              aria-pressed={!flagging}
              onClick={() => plantFlags(false)}
            >
              <Pixels art={spade} /> Destapar
            </button>
            <button
              type="button"
              aria-pressed={flagging}
              onClick={() => plantFlags(true)}
            >
              <Pixels art={flag} /> Bandera
            </button>
          </div>
        )}
      </section>
      {panel === "pause" && active && (
        <Pane title="Pausa" className="dialog" close={() => show("")}>
          <Rows rows={paused} menu={halt} />
        </Pane>
      )}
      {panel === "options" && (
        <Pane title="Opciones" className="dialog" close={close}>
          <Rows rows={options} menu={setup} />
        </Pane>
      )}
      {panel === "times" && (
        <Pane title="Mejores tiempos" className="dialog" close={close}>
          <table>
            <tbody>
              {all.map((l) => {
                const top = best("mines-" + l),
                  s = book.stats["mines-" + l];
                return (
                  <tr key={l}>
                    <th>{levels[l].name}</th>
                    <td>{top === undefined ? "—" : seconds(top)}</td>
                    <td>{s ? s.won + " de " + s.played + " ganadas" : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Rows rows={accept} menu={only} />
        </Pane>
      )}
      {panel === "help" && (
        <Pane title="Ayuda" className="dialog" close={close}>
          <table>
            <tbody>
              {(tools
                ? [
                    ["Tocar", "Destapar"],
                    ["Mantener", "Poner bandera"],
                    ["Tocar un número", "Abrir vecinas"],
                  ]
                : [
                    ["Clic o Intro", "Destapar"],
                    ["Clic derecho o F", "Bandera"],
                    ["Clic en un número", "Abrir vecinas"],
                    ["R", "Tablero nuevo"],
                    ["Esc", "Pausa"],
                  ]
              ).map(([a, b]) => (
                <tr key={a}>
                  <th>{a}</th>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Rows rows={accept} menu={only} />
        </Pane>
      )}
      {panel === "over" && (
        <Pane
          title={f.over === "won" ? "Campo limpio" : "Fin de la partida"}
          className={
            "dialog after" +
            (!tall && (W - t * f.w) / 2 > 365 * q ? " beside" : "")
          }
          close={() => show("")}
        >
          <div className="told" role="status">
            <Face mood={f.over === "won" ? "won" : "lost"} />
            <p>
              <b>
                {f.over === "won"
                  ? record
                    ? "¡Récord nuevo!"
                    : "¡Ganaste!"
                  : "Pisaste una mina"}
              </b>
              <span>
                Tiempo: {seconds(ms)}
                {stats && (
                  <>
                    <br />
                    {stats.won} de {stats.played} ganadas
                  </>
                )}
              </span>
            </p>
          </div>
          <Rows rows={ended} menu={ending} />
        </Pane>
      )}
      <div className="crt" />
    </div>
  );
  return (
    <Room
      game="mines"
      name="Buscaminas"
      frame={gear.frame}
      effects={gear.effects}
      style={
        {
          "--t": t + "px",
          "--cols": f.w,
          "--room": H - room - chrome + 8 * q + "px",
          "--q": q + "px",
          "--digit": 8 * Math.max(1, Math.round((t * 0.62) / 8)) + "px",
        } as React.CSSProperties
      }
    >
      {whole ? (
        <div className="pc">
          <div className="monitor">
            {desk}
            <span className="maker" aria-hidden="true">
              megu pc <i /> <u />
            </span>
          </div>
          <div className="neck" />
          <div className="case" aria-hidden="true">
            <i />
            <u />
            <b />
          </div>
        </div>
      ) : (
        desk
      )}
      {gear.frame === "subtle" && !tall && (
        // Marco beige con los lados algo abombados, como el cristal de un monitor.
        <svg
          className="tube"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="tube" x2=".2" y2="1">
              <stop stopColor="#f4ecd6" />
              <stop offset=".6" stopColor="#ddd2b4" />
              <stop offset="1" stopColor="#b3a684" />
            </linearGradient>
          </defs>
          <path
            d="M0 0H100V100H0ZM1.500 2.500Q1.700 1.900 2.500 1.800Q50 .5 97.500 1.800Q98.300 1.900 98.500 2.500Q99.400 50 98.500 97.500Q98.300 98.100 97.500 98.200Q50 99.500 2.500 98.200Q1.700 98.100 1.500 97.500Q.6 50 1.500 2.500Z"
            fill="url(#tube)"
            fillRule="evenodd"
          />
          <path
            d="M1.500 2.500Q1.700 1.900 2.500 1.800Q50 .5 97.500 1.800Q98.300 1.900 98.500 2.500Q99.400 50 98.500 97.500Q98.300 98.100 97.500 98.200Q50 99.500 2.500 98.200Q1.700 98.100 1.500 97.500Q.6 50 1.500 2.500Z"
            fill="none"
            stroke="#1a1d1b"
            strokeWidth="5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </Room>
  );
}
const middle = (f: Field) => Math.floor(f.h / 2) * f.w + Math.floor(f.w / 2);

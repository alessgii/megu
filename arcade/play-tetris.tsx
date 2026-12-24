import React, { useEffect, useRef, useState } from "react";
import {
  ArrowBigDownDash,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Pause,
  RotateCcw,
  RotateCw,
  SwatchBook,
} from "lucide-react";
import {
  amount,
  burst,
  Cabinet,
  calm,
  Canvas,
  Choice,
  Curtain,
  Keys,
  play,
  seconds,
  sparks,
  Stat,
  useInterruption,
  useKeys,
  useRecords,
  useSetting,
  type Spark,
} from "./kit";
import ClassicTetris from "./play-classic";
import {
  advance,
  begin,
  cells,
  drop,
  fits,
  ghost,
  H,
  move,
  rotate,
  spots,
  swap,
  TOP,
  W,
  type Event,
  type Kind,
  type Tetris,
} from "./tetris";

// Tono, saturación y luz de cada pieza.
const paints: Record<Kind, [number, number, number]> = {
  I: [205, 0.13, 0.8],
  O: [90, 0.16, 0.85],
  T: [315, 0.2, 0.68],
  S: [148, 0.18, 0.78],
  Z: [18, 0.22, 0.65],
  J: [262, 0.19, 0.62],
  L: [55, 0.17, 0.75],
};
const tint = (kind: Kind, light = 0, alpha = 1) => {
  const [hue, chroma, l] = paints[kind];
  return `oklch(${l + light} ${chroma} ${hue} / ${alpha})`;
};
export function block(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  kind: Kind,
) {
  const g = u * 0.045,
    r = u * 0.16;
  c.fillStyle = tint(kind, -0.2);
  c.beginPath();
  c.roundRect(x + g, y + g, u - g * 2, u - g * 2, r);
  c.fill();
  c.fillStyle = tint(kind);
  c.beginPath();
  c.roundRect(x + g, y + g, u - g * 2, u - g * 2 - u * 0.1, r);
  c.fill();
  c.fillStyle = tint(kind, 0.1, 0.75);
  c.beginPath();
  c.roundRect(x + u * 0.17, y + u * 0.14, u * 0.66, u * 0.13, u * 0.06);
  c.fill();
}
export function paintTetris(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: Tetris,
  // Mientras se borran filas se enseña el tablero anterior.
  flash?: { rows: { y: number; row: (Kind | "")[] }[]; left: number },
  shown = true,
) {
  const u = Math.min(w / W, h / H),
    ox = (w - u * W) / 2;
  c.save();
  c.translate(ox, (h - u * H) / 2);
  c.fillStyle = "#13111f";
  c.fillRect(0, 0, u * W, u * H);
  c.strokeStyle = "#ffffff0b";
  c.lineWidth = 1;
  c.beginPath();
  for (let x = 1; x < W; x++) {
    c.moveTo(x * u, 0);
    c.lineTo(x * u, H * u);
  }
  for (let y = 1; y < H; y++) {
    c.moveTo(0, y * u);
    c.lineTo(W * u, y * u);
  }
  c.stroke();
  let rows = t.rows;
  if (flash) {
    rows = t.rows.slice(flash.rows.length);
    for (const { y, row } of flash.rows) rows.splice(y, 0, row);
  }
  rows.forEach((row, y) =>
    row.forEach((kind, x) => {
      if (kind && y >= TOP) block(c, x * u, (y - TOP) * u, u, kind);
    }),
  );
  if (flash)
    for (const { y } of flash.rows) {
      const p = 1 - flash.left;
      c.fillStyle = `rgb(255 255 255 / ${0.95 - p * 0.3})`;
      const wide = W * u * (1 - p * p);
      c.fillStyle = "#13111f";
      if (p > 0.35) c.fillRect(0, (y - TOP) * u, W * u, u);
      c.fillStyle = `rgb(255 255 255 / ${1 - p * 0.4})`;
      c.fillRect(
        (W * u - wide) / 2,
        (y - TOP) * u + (u * p) / 2,
        wide,
        u * (1 - p),
      );
    }
  else if (shown) {
    const low = ghost(t);
    if (low.y !== t.piece.y)
      for (const [x, y] of spots(low)) {
        if (y < TOP) continue;
        c.strokeStyle = tint(t.piece.kind, 0, 0.75);
        c.fillStyle = tint(t.piece.kind, 0, 0.12);
        c.lineWidth = Math.max(1.5, u * 0.06);
        c.beginPath();
        c.roundRect(
          x * u + u * 0.1,
          (y - TOP) * u + u * 0.1,
          u * 0.8,
          u * 0.8,
          u * 0.14,
        );
        c.fill();
        c.stroke();
      }
    for (const [x, y] of spots(t.piece))
      if (y >= TOP) block(c, x * u, (y - TOP) * u, u, t.piece.kind);
  }
  c.restore();
  return { u, ox };
}
function Mini({ kind, dim }: { kind: Kind | ""; dim?: boolean }) {
  const list = kind ? cells(kind) : [],
    xs = list.map(([x]) => x),
    ys = list.map(([, y]) => y),
    w = Math.max(...xs, 0) - Math.min(...xs, 0) + 1,
    h = Math.max(...ys, 0) - Math.min(...ys, 9) + 1;
  return (
    <svg
      className={dim ? "mini dim" : "mini"}
      viewBox="0 0 4 2.4"
      role="img"
      aria-label={kind ? "Pieza " + kind : "Vacío"}
    >
      {kind &&
        list.map(([x, y], i) => (
          <g
            key={i}
            transform={`translate(${x - Math.min(...xs) + (4 - w) / 2} ${y - Math.min(...ys) + (2.4 - h) / 2})`}
          >
            <rect
              x=".05"
              y=".05"
              width=".9"
              height=".9"
              rx=".16"
              fill={tint(kind, -0.2)}
            />
            <rect
              x=".05"
              y=".05"
              width=".9"
              height=".8"
              rx=".16"
              fill={tint(kind)}
            />
            <rect
              x=".17"
              y=".14"
              width=".66"
              height=".13"
              rx=".06"
              fill={tint(kind, 0.1, 0.75)}
            />
          </g>
        ))}
    </svg>
  );
}

type Phase = "ready" | "play" | "pause" | "over";
type Mode = "marathon" | "sprint" | "classic";
type Held = "left" | "right" | "down";

// El clásico es otro juego: otras reglas y otra pantalla.
export default function TetrisGame({ active }: { active: boolean }) {
  const [mode, setMode] = useSetting<Mode>("tetris-mode", "classic", [
    "classic",
    "marathon",
    "sprint",
  ]);
  const modes = (
    <Choice
      label="Modo"
      value={mode}
      choose={setMode}
      options={[
        ["classic", "Clásico"],
        ["marathon", "Maratón"],
        ["sprint", "40 líneas"],
      ]}
    />
  );
  return mode === "classic" ? (
    <ClassicTetris active={active} modes={modes} />
  ) : (
    <ModernTetris active={active} mode={mode} modes={modes} />
  );
}
function ModernTetris({
  active,
  mode,
  modes,
}: {
  active: boolean;
  mode: Mode;
  modes: React.ReactNode;
}) {
  const { best, submit } = useRecords();
  const [level, setLevel] = useSetting("tetris-level", "1", ["1", "5", "10"]);
  const id = mode === "sprint" ? "sprint-40" : "tetris";
  const game = useRef<Tetris>(null!);
  const make = () =>
    begin(
      mode === "sprint" ? { level: 1, goal: 40 } : { level: Number(level) },
    );
  game.current ??= make();
  const [phase, enter] = useState<Phase>("ready"),
    [, redraw] = useState(0),
    [record, celebrate] = useState(false),
    [cheer, say] = useState<{ text: string; n: number }>();
  const held = useRef<Partial<Record<Held, number>>>({}),
    flash = useRef<{ rows: any[]; left: number }>(undefined),
    bits = useRef<Spark[]>([]),
    trail = useRef<
      { x: number; y: number; to: number; life: number; kind: Kind }[]
    >([]),
    nudge = useRef(0),
    time = useRef(0),
    unit = useRef({ u: 20, ox: 0 });
  const refresh = () => redraw((n) => n + 1);
  const start = () => {
    game.current = make();
    held.current = {};
    flash.current = undefined;
    time.current = 0;
    celebrate(false);
    say(undefined);
    enter("play");
    play("tick");
  };
  const pause = () => {
    held.current = {};
    if (phase === "play") enter("pause");
  };
  useInterruption(pause, active);
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => say(undefined), 1100);
    return () => clearTimeout(t);
  }, [cheer]);
  function take(events: Event[]) {
    const t = game.current,
      { u, ox } = unit.current;
    for (const e of events) {
      if (e.type === "lock") play("drop");
      if (e.type === "clear") {
        const four = e.rows.length === 4;
        play(four ? "tetris" : "clear");
        flash.current = { rows: e.rows, left: 1 };
        for (const { y, row } of e.rows)
          row.forEach((kind, x) =>
            burst(
              bits.current,
              ox + (x + 0.5) * u,
              (y - TOP + 0.5) * u,
              tint(kind as Kind),
              four ? 4 : 2,
              0.2,
            ),
          );
        if (e.label) say({ text: e.label, n: Date.now() });
      }
    }
    if (!events.length) return;
    refresh();
    if (t.over) {
      const won = t.over === "won";
      play(won ? "win" : "lose");
      celebrate(
        mode === "sprint"
          ? submit(id, won ? time.current : undefined, won)
          : submit(id, t.score),
      );
      setTimeout(() => enter("over"), 700);
    }
  }
  const act = {
    left: () => move(game.current, -1) && play("turn"),
    right: () => move(game.current, 1) && play("turn"),
    spin: (by: 1 | -1 = 1) => rotate(game.current, by) && play("turn"),
    hold: () => {
      if (swap(game.current)) {
        play("flag");
        refresh();
      }
    },
    slam: () => {
      const t = game.current,
        low = ghost(t);
      if (t.over || flash.current) return;
      const columns = new Map<number, number>();
      for (const [x, y] of spots(t.piece))
        columns.set(x, Math.min(columns.get(x) ?? 99, y));
      for (const [x, y] of columns)
        trail.current.push({
          x,
          y: y - TOP,
          to: y - TOP + (low.y - t.piece.y),
          life: 1,
          kind: t.piece.kind,
        });
      nudge.current = calm() ? 0 : 1;
      take(drop(t));
    },
  };
  const press = (k: Held) => {
    if (held.current[k] !== undefined) return;
    held.current[k] = 0;
    if (k === "left") {
      delete held.current.right;
      act.left();
    }
    if (k === "right") {
      delete held.current.left;
      act.right();
    }
  };
  const names: Record<string, Held> = {
    ArrowLeft: "left",
    ArrowRight: "right",
    ArrowDown: "down",
    a: "left",
    d: "right",
    s: "down",
  };
  useKeys((key, e) => {
    if (phase === "pause" && (key === "p" || key === "Escape")) {
      enter("play");
      return true;
    }
    if (phase !== "play") return false;
    if (names[key]) press(names[key]);
    else if (key === "p" || key === "Escape") pause();
    else if (["ArrowUp", "x", "w", "z", " ", "c", "Shift"].includes(key)) {
      if (e.repeat) return true;
      if (key === " ") act.slam();
      else if (key === "c" || key === "Shift") act.hold();
      else act.spin(key === "z" ? -1 : 1);
    } else return false;
    return true;
  }, active);
  useEffect(() => {
    const up = (e: KeyboardEvent) => {
      const k = names[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (k) delete held.current[k];
    };
    window.addEventListener("keyup", up);
    return () => window.removeEventListener("keyup", up);
  }, []);
  const seen = useRef("");
  const paint = (
    c: CanvasRenderingContext2D,
    w: number,
    h: number,
    ms: number,
  ) => {
    const t = game.current;
    if (phase === "play" && !t.over) {
      time.current += ms;
      // Mantener pulsado repite el movimiento tras una pequeña espera.
      for (const k of ["left", "right"] as const) {
        const old = held.current[k];
        if (old === undefined) continue;
        const now = (held.current[k] = old + ms);
        for (
          let n = Math.max(0, Math.floor((old - 160) / 36));
          n < Math.floor((now - 160) / 36);
          n++
        )
          move(t, k === "left" ? -1 : 1);
      }
      if (flash.current) {
        flash.current.left -= ms / 230;
        if (flash.current.left <= 0) flash.current = undefined;
      } else take(advance(t, ms, held.current.down !== undefined));
      // El marcador se actualiza sin redibujar React en cada fotograma.
      const now = t.score + "·" + Math.floor(time.current / 100);
      if (seen.current !== now) {
        seen.current = now;
        refresh();
      }
    } else if (flash.current) {
      flash.current.left -= ms / 230;
      if (flash.current.left <= 0) flash.current = undefined;
    }
    nudge.current = Math.max(0, nudge.current - ms / 130);
    c.translate(0, Math.sin(nudge.current * Math.PI) * 5);
    unit.current = paintTetris(
      c,
      w,
      h,
      t,
      flash.current,
      phase !== "ready" && (!t.over || t.over === "lost") && fits(t, t.piece),
    );
    const { u, ox } = unit.current;
    for (const s of [...trail.current]) {
      s.life -= ms / 240;
      if (s.life <= 0) {
        trail.current.splice(trail.current.indexOf(s), 1);
        continue;
      }
      const g = c.createLinearGradient(0, s.y * u, 0, s.to * u);
      g.addColorStop(0, tint(s.kind, 0.1, 0));
      g.addColorStop(1, tint(s.kind, 0.1, 0.45 * s.life));
      c.fillStyle = g;
      c.fillRect(ox + s.x * u, s.y * u, u, Math.max(0, s.to - s.y) * u);
    }
    sparks(c, bits.current, ms);
  };
  // En táctil: arrastrar mueve, un toque gira y un tirón hacia abajo suelta.
  const finger = useRef<{ x: number; y: number; at: number; moved: boolean }>(
    undefined,
  );
  const t = game.current,
    top = best(id),
    hidden = phase === "pause" || phase === "ready";
  const options = (
    <>
      {modes}
      {mode === "marathon" ? (
        <Choice
          label="Nivel inicial"
          value={level}
          choose={setLevel}
          options={[
            ["1", "1"],
            ["5", "5"],
            ["10", "10"],
          ]}
        />
      ) : (
        <p>Completa 40 líneas lo más rápido que puedas.</p>
      )}
    </>
  );
  const pad = (k: Held) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      press(k);
    },
    onPointerUp: () => delete held.current[k],
    onPointerCancel: () => delete held.current[k],
  });
  return (
    <Cabinet
      name="Tetris"
      hue={300}
      tools={
        phase === "play" && (
          <button aria-label="Pausa" title="Pausa (P)" onClick={pause}>
            <Pause />
          </button>
        )
      }
    >
      <div className="well">
        <div className="wing left">
          <button
            className="tray"
            aria-label="Guardar pieza"
            disabled={phase !== "play" || t.held}
            onClick={act.hold}
          >
            <small>Guardada</small>
            <Mini kind={hidden ? "" : t.hold} dim={t.held} />
          </button>
          <div className="scores">
            {mode === "sprint" ? (
              <>
                <Stat label="Tiempo">{seconds(time.current)}</Stat>
                <Stat label="Quedan">{Math.max(0, 40 - t.lines)}</Stat>
                <Stat label="Récord">
                  {top === undefined ? "—" : seconds(top)}
                </Stat>
              </>
            ) : (
              <>
                <Stat label="Puntos" lit={t.score > (top ?? Infinity)}>
                  {amount(t.score)}
                </Stat>
                <Stat label="Nivel">{t.level}</Stat>
                <Stat label="Líneas">{t.lines}</Stat>
                <Stat label="Récord">{top ? amount(top) : "—"}</Stat>
              </>
            )}
          </div>
        </div>
        <div
          className="screen"
          style={{ "--cols": W, "--rows": H } as React.CSSProperties}
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse")
              finger.current = {
                x: e.clientX,
                y: e.clientY,
                at: performance.now(),
                moved: false,
              };
          }}
          onPointerMove={(e) => {
            const f = finger.current;
            if (!f || phase !== "play") return;
            const dx = e.clientX - f.x,
              dy = e.clientY - f.y,
              { u } = unit.current;
            if (Math.abs(dx) > u && Math.abs(dx) > Math.abs(dy)) {
              if (dx > 0) act.right();
              else act.left();
              f.x = e.clientX;
              f.y = e.clientY;
              f.moved = true;
            } else if (dy > u * 1.5) {
              f.moved = true;
              if (dy / (performance.now() - f.at) > 0.7) {
                finger.current = undefined;
                act.slam();
              } else held.current.down = 0;
            }
          }}
          onPointerUp={() => {
            if (finger.current && !finger.current.moved && phase === "play")
              act.spin();
            finger.current = undefined;
            delete held.current.down;
          }}
          onPointerCancel={() => {
            finger.current = undefined;
            delete held.current.down;
          }}
        >
          <Canvas
            paint={paint}
            label={"Tablero de Tetris, " + t.lines + " líneas"}
          />
          {cheer && (
            <div className="cheer" key={cheer.n} role="status">
              {cheer.text}
            </div>
          )}
          {phase === "ready" && (
            <Curtain
              eyebrow="テトリス"
              title="Tetris"
              action="Jugar"
              run={start}
            >
              {options}
            </Curtain>
          )}
          {phase === "pause" && (
            <Curtain
              tone="solid"
              title="En pausa"
              action="Seguir"
              run={() => enter("play")}
            >
              <button
                className="quiet"
                onClick={() => {
                  game.current = make();
                  enter("ready");
                }}
              >
                <RotateCcw /> Empezar otra
              </button>
            </Curtain>
          )}
          {phase === "over" && (
            <Curtain
              record={record}
              eyebrow={
                t.over === "won"
                  ? "¡40 líneas!"
                  : t.lines + (t.lines === 1 ? " línea" : " líneas")
              }
              title={
                mode === "marathon"
                  ? amount(t.score) + " puntos"
                  : t.over === "won"
                    ? seconds(time.current)
                    : "Faltaron " + (40 - t.lines)
              }
              action="Otra vez"
              run={start}
            >
              {options}
            </Curtain>
          )}
        </div>
        <div className="wing right">
          <div className="tray next">
            <small>Siguientes</small>
            {t.next.slice(0, 5).map((kind, i) => (
              <Mini key={i} kind={hidden ? "" : kind} />
            ))}
          </div>
          <div className="tip keyboard">
            <Keys
              rows={[
                ["← →", "Mover"],
                ["↑ X", "Girar"],
                ["Z", "Al revés"],
                ["↓", "Bajar"],
                ["Espacio", "Soltar"],
                ["C", "Guardar"],
                ["P", "Pausa"],
              ]}
            />
          </div>
        </div>
      </div>
      <div className="pad" aria-label="Mandos táctiles">
        <button aria-label="Izquierda" {...pad("left")}>
          <ArrowLeft />
        </button>
        <button aria-label="Derecha" {...pad("right")}>
          <ArrowRight />
        </button>
        <button aria-label="Bajar" {...pad("down")}>
          <ArrowDown />
        </button>
        <button aria-label="Guardar" onPointerDown={act.hold}>
          <SwatchBook />
        </button>
        <button aria-label="Soltar" onPointerDown={act.slam}>
          <ArrowBigDownDash />
        </button>
        <button
          className="main"
          aria-label="Girar"
          onPointerDown={() => act.spin()}
        >
          <RotateCw />
        </button>
      </div>
    </Cabinet>
  );
}

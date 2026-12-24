import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { Bomb, Flag, Pickaxe, RotateCcw, Trophy } from "lucide-react";
import {
  Cabinet,
  Choice,
  Confetti,
  Curtain,
  Keys,
  play,
  seconds,
  Stat,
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

export const Tile = memo(function Tile({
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
      data-i={i}
      data-n={look === "open" && near ? near : undefined}
      className={"tile " + look + ((x + y) % 2 ? " odd" : "")}
      style={wait ? { animationDelay: wait + "ms" } : undefined}
      tabIndex={cursor ? 0 : -1}
      aria-label={`Fila ${y + 1}, columna ${x + 1}: ${text}`}
    >
      {look === "open" && near ? (
        near
      ) : look === "flag" || look === "wrong" ? (
        <Flag fill="currentColor" />
      ) : look === "mine" || look === "hit" ? (
        <Bomb fill="currentColor" />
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

export default function MinesGame({ active }: { active: boolean }) {
  const { book, best, submit } = useRecords();
  const [level, setLevel] = useSetting<Level>("mines-level", "easy", [
    "easy",
    "medium",
    "hard",
  ]);
  const [tall] = useState(() => innerWidth < innerHeight);
  const make = (l: Level) => {
    const { w, h, mines } = levels[l];
    return tall && w > h ? field(h, w, mines) : field(w, h, mines);
  };
  const game = useRef<Field>(null!);
  game.current ??= make(level);
  const f = game.current,
    id = "mines-" + level;
  const [round, again] = useState(0),
    [, redraw] = useState(0),
    [cursor, point] = useState(0),
    [flagging, plantFlags] = useState(false),
    [paused, hold] = useState(false),
    [record, celebrate] = useState(false),
    [ms, tick] = useState(0);
  const time = useRef(0),
    since = useRef(0),
    waits = useRef(new Map<number, number>()),
    grid = useRef<HTMLDivElement>(null);
  const running = f.mine.length > 0 && !f.over && !paused;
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
  useInterruption(() => {
    if (game.current.mine.length && !game.current.over) hold(true);
  }, active);
  const start = (l = level) => {
    game.current = make(l);
    time.current = 0;
    waits.current.clear();
    tick(0);
    point(0);
    hold(false);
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
  useKeys((key) => {
    const focus = document.activeElement as HTMLElement | null,
      inside = grid.current?.contains(focus),
      cursor = Number(focus?.dataset.i);
    if (key === "p" && f.mine.length && !f.over) hold(!paused);
    else if (key === "r") start();
    else if (paused || !inside) return false;
    else if (key === "f") act(cursor, true);
    else if (key.startsWith("Arrow")) {
      const x = cursor % f.w,
        y = Math.floor(cursor / f.w),
        dx = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0,
        dy = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0,
        to =
          Math.min(f.h - 1, Math.max(0, y + dy)) * f.w +
          Math.min(f.w - 1, Math.max(0, x + dx));
      // Arriba del todo, la flecha sale del tablero hacia los botones.
      if (to === cursor) return dy >= 0;
      point(to);
      grid.current!.querySelector<HTMLElement>(`[data-i="${to}"]`)!.focus();
    } else return false;
    return true;
  }, active);
  const left = f.mines - f.flag.filter(Boolean).length,
    top = best(id),
    stats = book.stats[id];
  return (
    <Cabinet name="Buscaminas" hue={250}>
      <div className="scores">
        <Stat label="Minas">{left}</Stat>
        <Stat label="Tiempo">{seconds(ms)}</Stat>
        <Stat label="Récord">{top === undefined ? "—" : seconds(top)}</Stat>
      </div>
      <div className="controls-row">
        <Choice
          label="Nivel"
          value={level}
          choose={(l) => {
            setLevel(l);
            start(l);
          }}
          options={(Object.keys(levels) as Level[]).map(
            (k) => [k, levels[k].name] as const,
          )}
        />
        <button
          className="secondary dig"
          aria-pressed={flagging}
          onClick={() => plantFlags(!flagging)}
        >
          {flagging ? <Flag fill="currentColor" /> : <Pickaxe />}
          {flagging ? "Poner banderas" : "Destapar"}
        </button>
        <button
          className="secondary fresh"
          aria-label="Tablero nuevo"
          onClick={() => start()}
        >
          <RotateCcw /> <span>Tablero nuevo</span>
        </button>
      </div>
      <div
        className="screen minefield"
        style={{ "--cols": f.w, "--rows": f.h } as React.CSSProperties}
      >
        <div className="pan" key={round}>
          <div
            ref={grid}
            className={"tiles-grid " + f.over + (paused ? " covered" : "")}
            role="group"
            aria-label={"Tablero de " + f.w + " por " + f.h}
            inert={paused}
            onPointerDown={(e) => {
              const i = at(e);
              press.current.spent = false;
              if (e.pointerType === "mouse" || i < 0) return;
              press.current.timer = window.setTimeout(() => {
                press.current.spent = true;
                navigator.vibrate?.(25);
                act(i, true);
              }, 340);
            }}
            onPointerUp={() => clearTimeout(press.current.timer)}
            onPointerCancel={() => clearTimeout(press.current.timer)}
            onPointerLeave={() => clearTimeout(press.current.timer)}
            onClick={(e) => {
              const i = at(e);
              if (i >= 0 && !press.current.spent) act(i, flagging);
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
        {paused && (
          <Curtain
            tone="solid"
            title="En pausa"
            action="Seguir"
            run={() => hold(false)}
          />
        )}
        {f.over === "won" && record && <Confetti />}
      </div>
      {f.over ? (
        <div className={"verdict " + f.over} role="status">
          {f.over === "won" ? <Trophy /> : <Bomb />}
          <div>
            <b>
              {f.over === "won"
                ? record
                  ? "¡Récord nuevo!"
                  : "¡Campo limpio!"
                : "Pisaste una mina"}
            </b>
            <small>
              {seconds(ms)}
              {stats && ` · ${stats.won} de ${stats.played} ganadas`}
            </small>
          </div>
          <button className="primary" autoFocus onClick={() => start()}>
            <RotateCcw /> Otra vez
          </button>
        </div>
      ) : (
        <>
          <p className="tip touch">
            Mantén pulsada una casilla para poner una bandera.
          </p>
          <div className="tip keyboard">
            <Keys
              rows={[
                ["Clic", "Destapar"],
                ["Clic derecho", "Bandera"],
                ["Clic en un número", "Abrir vecinas"],
                ["R", "Nuevo"],
                ["P", "Pausa"],
              ]}
            />
          </div>
        </>
      )}
    </Cabinet>
  );
}

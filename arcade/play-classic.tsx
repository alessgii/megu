import "@fontsource/press-start-2p/latin-400.css";
import React, { useEffect, useRef, useState } from "react";
import {
  begin,
  FPS,
  H,
  push,
  rocket,
  rotate,
  tick,
  type Beat,
  type Classic,
  type Pad,
} from "./classic";
import {
  Cabinet,
  Choice,
  Keys,
  play,
  remember,
  useInterruption,
  useKeys,
  useRecords,
  useSetting,
} from "./kit";
import { field, launch, palettes, screen, type Palette } from "./lcd";
import { music } from "./tune";

type Phase = "menu" | "play" | "pause" | "fall" | "rocket" | "over";
type Button = "up" | "down" | "left" | "right" | "a" | "b" | "start" | "select";
const keys: Record<string, Button> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
  x: "a",
  " ": "a",
  z: "b",
  Enter: "start",
  p: "start",
  Escape: "start",
  Shift: "select",
};

export default function ClassicTetris({
  active,
  modes,
}: {
  active: boolean;
  modes: React.ReactNode;
}) {
  const { best, submit } = useRecords();
  const [level, setLevel] = useState(() =>
      Math.min(9, Math.max(0, Number(remember("tetris-gb-level")) || 0)),
    ),
    [tint, setTint] = useSetting<Palette>("tetris-lcd", "green", [
      "green",
      "pocket",
      "unlit",
    ]),
    [sound, setSound] = useSetting("tetris-music", "on", ["on", "off"]),
    [phase, enter] = useState<Phase>("menu"),
    [record, celebrate] = useState(false),
    [down, press] = useState<Button[]>([]);
  const game = useRef<Classic>(null!),
    pad = useRef<Pad>({}),
    canvas = useRef<HTMLCanvasElement>(null),
    frame = useRef(0),
    since = useRef(0),
    tune = useRef<ReturnType<typeof music>>(undefined);
  game.current ??= begin(level);
  const go = (p: Phase) => {
    since.current = frame.current;
    enter(p);
  };
  const start = () => {
    game.current = begin(level);
    pad.current = {};
    celebrate(false);
    tune.current?.rewind();
    go("play");
    play("tick");
  };
  const choose = (n: number) => {
    setLevel(n);
    remember("tetris-gb-level", String(n));
    play("turn");
  };
  useInterruption(() => {
    pad.current = {};
    press([]);
    if (phase === "play") go("pause");
  }, active);
  useEffect(() => {
    if (phase !== "play" || sound !== "on") return;
    const m = (tune.current ??= music());
    m.play();
    return () => m.pause();
  }, [phase, sound]);
  function hit(b: Button) {
    if (b === "select") {
      const all = Object.keys(palettes) as Palette[];
      setTint(all[(all.indexOf(tint) + 1) % all.length]);
      return;
    }
    if (phase === "menu") {
      if (b === "left") choose((level + 9) % 10);
      else if (b === "right") choose((level + 1) % 10);
      else if (b === "up" || b === "down") choose((level + 5) % 10);
      else start();
    } else if (phase === "play") {
      const g = game.current;
      if (b === "left" || b === "right") {
        pad.current.left = b === "left";
        pad.current.right = b === "right";
        if (push(g, b === "left" ? -1 : 1)) play("turn");
      } else if (b === "down") pad.current.down = true;
      else if (b === "start") go("pause");
      // En la consola, arriba no hacía nada; aquí también gira, por comodidad.
      else if (rotate(g, b === "b" ? -1 : 1)) play("turn");
    } else if (phase === "pause") {
      if (b === "start" || b === "a") go("play");
      else if (b === "b") go("menu");
    } else if (["a", "b", "start"].includes(b)) {
      // Con las prisas del final es fácil pulsar de más: el cohete no se salta sin querer.
      const age = frame.current - since.current;
      if (phase === "rocket" && age > 200) go("over");
      else if (phase === "over" && age > 40) go("menu");
    }
  }
  const hold = (b: Button) => {
    press((l) => (l.includes(b) ? l : [...l, b]));
    hit(b);
  };
  const release = (b: Button) => {
    press((l) => l.filter((x) => x !== b));
    if (b === "left" || b === "right" || b === "down") pad.current[b] = false;
  };
  useKeys((key, e) => {
    const b = keys[key];
    // Fuera de la consola, Intro y espacio pulsan el botón que tenga el foco.
    if (
      !b ||
      (phase !== "play" &&
        document.activeElement?.closest("button:not(.lcd *)"))
    )
      return false;
    if (!e.repeat) hold(b);
    return true;
  }, active);
  useEffect(() => {
    const up = (e: KeyboardEvent) => {
      const b = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (b) release(b);
    };
    window.addEventListener("keyup", up);
    return () => window.removeEventListener("keyup", up);
  }, []);
  const live = useRef<(c: CanvasRenderingContext2D) => void>(null!);
  live.current = (c) => {
    const g = game.current,
      age = frame.current++ - since.current;
    let beats: Beat[] = [];
    if (phase === "play") beats = tick(g, pad.current);
    for (const b of beats)
      if (b === "move") play("turn");
      else if (b === "lock") play("drop");
      else if (b === "clear" || b === "tetris") play(b);
      else if (b === "level") play("bonus");
      else {
        play("lose");
        celebrate(submit("tetris-classic", g.score));
        go("fall");
      }
    if (phase === "rocket") launch(c, rocket(g.score), age, g.score);
    else
      field(c, g, {
        frame: frame.current,
        hidden: phase === "pause",
        bricks:
          phase === "fall" && !g.over
            ? 0
            : phase === "fall"
              ? Math.min(H, Math.floor(age / 3))
              : phase === "over"
                ? H
                : 0,
      });
    if (phase === "fall" && age > H * 3 + 25)
      go(rocket(g.score) ? "rocket" : "over");
    if (phase === "rocket" && age === 41) play("boom");
    if (phase === "rocket" && age === 176) play("win");
    if (phase === "rocket" && age > 480) go("over");
  };
  const shade = useRef(tint);
  shade.current = tint;
  useEffect(() => {
    const s = screen(canvas.current!);
    let id = 0,
      last = performance.now(),
      due = 0;
    const loop = (now: number) => {
      due += Math.min(100, now - last);
      last = now;
      // La consola va a 59,73 fotogramas sea cual sea la pantalla.
      let drawn = false;
      while (due >= 1000 / FPS) {
        due -= 1000 / FPS;
        live.current(s.c);
        drawn = true;
      }
      if (drawn) s.show(shade.current);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
  const button = (b: Button, label: string) => ({
    "aria-label": label,
    tabIndex: -1,
    className: b + (down.includes(b) ? " on" : ""),
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      hold(b);
    },
    onPointerUp: () => release(b),
    onPointerCancel: () => release(b),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const g = game.current,
    top = best("tetris-classic"),
    [t0, t1, t2, t3] = palettes[tint].tones;
  return (
    <Cabinet name="Tetris" hue={275}>
      <div className="handheld">
        <div className="dpad">
          <button {...button("up", "Arriba")} />
          <button {...button("left", "Izquierda")} />
          <button {...button("right", "Derecha")} />
          <button {...button("down", "Abajo")} />
          <i />
        </div>
        <div className="glass-frame">
          <div
            className={"lcd " + tint}
            style={
              {
                "--t0": t0,
                "--t1": t1,
                "--t2": t2,
                "--t3": t3,
              } as React.CSSProperties
            }
          >
            <canvas
              ref={canvas}
              width={160}
              height={144}
              role="img"
              aria-label="Pantalla de Tetris clásico"
            />
            {phase === "menu" && (
              // Sin tildes: esta letra las encoge, y los cartuchos tampoco las llevaban.
              <div className="cartridge">
                <strong>TETRIS</strong>
                <span>NIVEL</span>
                <div className="digits" role="group" aria-label="Nivel inicial">
                  {Array.from({ length: 10 }, (_, n) => (
                    <button
                      key={n}
                      tabIndex={n === level ? 0 : -1}
                      aria-pressed={n === level}
                      onClick={() => choose(n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <button
                  className="entry"
                  aria-pressed={sound === "on"}
                  tabIndex={-1}
                  onClick={() => setSound(sound === "on" ? "off" : "on")}
                >
                  MUSICA {sound === "on" ? "SI" : "NO"}
                </button>
                <span>RECORD {top ?? 0}</span>
                <button
                  className="entry blinking"
                  tabIndex={-1}
                  onClick={start}
                >
                  PULSA START
                </button>
              </div>
            )}
            {phase === "over" && (
              <div className="notice" role="status">
                <b>{record ? "¡RECORD!" : "FIN"}</b>
                <span>{g.score}</span>
                <span>
                  {g.lines} {g.lines === 1 ? "LINEA" : "LINEAS"}
                </span>
                <span>PULSA START</span>
              </div>
            )}
            {phase === "pause" && (
              <span className="sr" role="status">
                En pausa
              </span>
            )}
          </div>
          <small>megu boy</small>
        </div>
        <div className="buttons">
          <button {...button("b", "B: girar a la izquierda")}>B</button>
          <button {...button("a", "A: girar a la derecha")}>A</button>
        </div>
        <div className="pills">
          <div>
            <button {...button("select", "Select: cambiar la pantalla")} />
            <small>SELECT</small>
          </div>
          <div>
            <button {...button("start", "Start: empezar o pausar")} />
            <small>START</small>
          </div>
        </div>
        <div className="speaker" aria-hidden="true" />
      </div>
      {phase === "play" || phase === "pause" ? (
        <div className="tip keyboard">
          <Keys
            rows={[
              ["← →", "Mover"],
              ["↓", "Bajar"],
              ["X", "Botón A"],
              ["Z", "Botón B"],
              ["Intro", "Pausa"],
              ...(phase === "pause"
                ? ([["Z", "Al menú"]] as [string, string][])
                : []),
            ]}
          />
        </div>
      ) : (
        <div className="controls-row below">
          {modes}
          <Choice
            label="Pantalla"
            value={tint}
            choose={setTint}
            options={(Object.keys(palettes) as Palette[]).map(
              (k) => [k, palettes[k].name] as const,
            )}
          />
        </div>
      )}
    </Cabinet>
  );
}

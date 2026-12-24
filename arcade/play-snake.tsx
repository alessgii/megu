import React, { useRef, useState } from "react";
import { Pause, RotateCcw } from "lucide-react";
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
  sparks,
  Stat,
  useInterruption,
  useKeys,
  useRecords,
  useSetting,
  type Spark,
} from "./kit";
import {
  begin,
  delay,
  paces,
  step,
  turn,
  ways,
  type Cell,
  type Pace,
  type Snake,
  type Way,
} from "./snake";

// Dibuja la partida; `t` va de 0 a 1 entre un paso y el siguiente para que se deslice.
export function paintSnake(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: Snake,
  t: number,
  now: number,
) {
  const u = Math.min(w / s.w, h / s.h),
    ox = (w - u * s.w) / 2,
    oy = (h - u * s.h) / 2;
  c.save();
  c.translate(ox, oy);
  c.beginPath();
  c.rect(0, 0, u * s.w, u * s.h);
  c.clip();
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      c.fillStyle = (x + y) % 2 ? "#12241d" : "#152b22";
      c.fillRect(x * u, y * u, u + 0.5, u + 0.5);
    }
  const mid = (p: Cell) => [(p.x + 0.5) * u, (p.y + 0.5) * u] as const;
  // Comida: una manzana que late.
  {
    const [x, y] = mid(s.food),
      r = u * (0.32 + Math.sin(now / 220) * 0.025);
    const glow = c.createRadialGradient(x, y, 0, x, y, u * 1.5);
    glow.addColorStop(0, "#ff405966");
    glow.addColorStop(1, "#ff405900");
    c.fillStyle = glow;
    c.fillRect(x - u * 1.5, y - u * 1.5, u * 3, u * 3);
    c.fillStyle = "#ff4059";
    c.beginPath();
    c.arc(x - r * 0.32, y + u * 0.04, r * 0.82, 0, 7);
    c.arc(x + r * 0.32, y + u * 0.04, r * 0.82, 0, 7);
    c.fill();
    c.fillStyle = "#ffffff90";
    c.beginPath();
    c.arc(x - r * 0.5, y - r * 0.25, r * 0.2, 0, 7);
    c.fill();
    c.strokeStyle = "#8a5a35";
    c.lineWidth = u * 0.07;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x, y - r * 0.55);
    c.lineTo(x + u * 0.05, y - r * 1.15);
    c.stroke();
    c.fillStyle = "#6fe28f";
    c.beginPath();
    c.ellipse(x + u * 0.16, y - r * 1.05, u * 0.13, u * 0.065, -0.5, 0, 7);
    c.fill();
  }
  if (s.bonus) {
    const [x, y] = mid(s.bonus),
      full = s.w + s.h;
    c.strokeStyle = "#ffcd62";
    c.lineWidth = u * 0.08;
    c.beginPath();
    c.arc(
      x,
      y,
      u * 0.46,
      -Math.PI / 2,
      -Math.PI / 2 + (Math.PI * 2 * Math.max(0, s.bonus.left - t)) / full,
    );
    c.stroke();
    c.save();
    c.translate(x, y);
    c.rotate(now / 700);
    c.fillStyle = "#ffcd62";
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = u * (i % 2 ? 0.13 : 0.31),
        a = (i * Math.PI) / 5;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fill();
    c.restore();
  }
  // El cuerpo es una línea continua: la cabeza y la cola avanzan entre casillas.
  const d = ways[s.way],
    [head] = s.body,
    last = s.body.at(-1)!,
    jump = (a: Cell, b: Cell) =>
      Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1;
  const from = { x: head.x - d.x, y: head.y - d.y };
  const front = { x: from.x + d.x * t, y: from.y + d.y * t };
  const back = jump(s.tail, last)
    ? last
    : {
        x: s.tail.x + (last.x - s.tail.x) * t,
        y: s.tail.y + (last.y - s.tail.y) * t,
      };
  const line: Cell[] = [front, ...s.body.slice(1), back],
    n = line.length;
  c.lineCap = c.lineJoin = "round";
  const stroke = (a: Cell, b: Cell) => {
    c.beginPath();
    c.moveTo(...mid(a));
    c.lineTo(...mid(b));
    c.stroke();
  };
  for (const pass of [0, 1, 2]) {
    c.lineCap = pass === 2 ? "butt" : "round";
    for (let i = n - 1; i > 0; i--) {
      const near = 1 - i / n,
        thick = u * (0.5 + Math.min(0.26, near * 0.5 + 0.06));
      if (pass === 0) {
        c.strokeStyle = "#0006";
        c.lineWidth = thick + u * 0.1;
      } else if (pass === 1) {
        c.strokeStyle = `oklch(${0.62 + near * 0.2} 0.19 ${165 - near * 22})`;
        c.lineWidth = thick;
      } else {
        c.strokeStyle = "#ffffff24";
        c.lineWidth = thick * 0.3;
      }
      const a = line[i],
        b = line[i - 1];
      if (!jump(a, b)) stroke(a, b);
      else {
        // Al cruzar un borde sin paredes se dibujan los dos extremos.
        const x = Math.abs(a.x - b.x) > 1 ? Math.sign(a.x - b.x) : 0,
          y = Math.abs(a.y - b.y) > 1 ? Math.sign(a.y - b.y) : 0;
        stroke(a, { x: a.x + x, y: a.y + y });
        stroke(b, { x: b.x - x, y: b.y - y });
      }
    }
  }
  const [x, y] = mid(front);
  c.fillStyle = "oklch(0.84 0.19 143)";
  c.beginPath();
  c.arc(x, y, u * 0.44, 0, 7);
  c.fill();
  const blink = now % 3600 < 110;
  for (const side of [-1, 1]) {
    const ex = x + d.x * u * 0.14 - d.y * side * u * 0.2,
      ey = y + d.y * u * 0.14 + d.x * side * u * 0.2;
    c.fillStyle = s.over === "dead" || blink ? "#0c1a14" : "white";
    c.beginPath();
    c.arc(ex, ey, u * (blink ? 0.05 : 0.125), 0, 7);
    c.fill();
    if (s.over !== "dead" && !blink) {
      c.fillStyle = "#0c1a14";
      c.beginPath();
      c.arc(ex + d.x * u * 0.045, ey + d.y * u * 0.045, u * 0.07, 0, 7);
      c.fill();
    }
  }
  c.restore();
  return { u, ox, oy };
}

const arrows: Record<string, Way> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};
type Phase = "ready" | "play" | "pause" | "over";

export default function SnakeGame({ active }: { active: boolean }) {
  const { best, submit } = useRecords();
  const [pace, setPace] = useSetting<Pace>("snake-pace", "normal", [
      "calm",
      "normal",
      "fast",
    ]),
    [edge, setEdge] = useSetting("snake-edge", "walls", ["walls", "open"]);
  // En vertical, el tablero también lo es.
  const [tall] = useState(() => innerWidth < innerHeight);
  const [cols, rows] = tall ? [15, 19] : [24, 15];
  const id = "snake-" + pace + (edge === "open" ? "-open" : "");
  const make = () => begin(cols, rows, edge === "walls");
  const game = useRef<Snake>(null!);
  game.current ??= make();
  const [phase, enter] = useState<Phase>("ready"),
    [score, tally] = useState(0),
    [record, celebrate] = useState(false);
  const clock = useRef(0),
    shake = useRef(0),
    bits = useRef<Spark[]>([]),
    texts = useRef<{ x: number; y: number; life: number; text: string }[]>([]);
  const start = (way?: Way) => {
    game.current = make();
    if (way) turn(game.current, way);
    clock.current = 0;
    tally(0);
    celebrate(false);
    enter("play");
    play("tick");
  };
  const pause = () => phase === "play" && enter("pause");
  useInterruption(pause, active);
  useKeys((key) => {
    const way = arrows[key];
    if (phase === "play") {
      if (way) turn(game.current, way);
      else if (key === " " || key === "p" || key === "Escape") enter("pause");
      else return false;
      return true;
    }
    if (phase === "pause" && (key === "p" || key === "Escape")) {
      enter("play");
      return true;
    }
    // Una flecha también empieza, pero con las opciones se navega.
    if (
      phase === "ready" &&
      way &&
      !document.activeElement?.closest(".choice")
    ) {
      start(way);
      return true;
    }
    return false;
  }, active);
  const touch = useRef<[number, number]>(undefined);
  const paint = (
    c: CanvasRenderingContext2D,
    w: number,
    h: number,
    ms: number,
    now: number,
  ) => {
    const s = game.current,
      every = delay(s, pace);
    if (phase === "play" && !s.over) {
      clock.current += ms;
      while (clock.current >= every && !s.over) {
        clock.current -= every;
        step(s);
        const u = Math.min(w / s.w, h / s.h),
          x = (w - u * s.w) / 2 + (s.body[0].x + 0.5) * u,
          y = (h - u * s.h) / 2 + (s.body[0].y + 0.5) * u;
        if (s.ate) {
          const gold = s.ate === "bonus";
          play(gold ? "bonus" : "eat");
          burst(
            bits.current,
            x,
            y,
            gold ? "#ffcd62" : "#ff6d80",
            gold ? 26 : 12,
          );
          texts.current.push({ x, y, life: 1, text: gold ? "+50" : "+10" });
          tally(s.score);
        }
        if (s.over) {
          play(s.over === "won" ? "win" : "lose");
          shake.current = calm() ? 0 : 1;
          burst(bits.current, x, y, "#50df87", 30, 0.24);
          celebrate(submit(id, s.score, s.over === "won"));
          clock.current = every;
          setTimeout(() => enter("over"), 650);
        }
      }
    }
    if (shake.current > 0) {
      shake.current = Math.max(0, shake.current - ms / 400);
      c.translate(
        Math.sin(now / 14) * 7 * shake.current,
        Math.cos(now / 17) * 5 * shake.current,
      );
    }
    paintSnake(c, w, h, s, Math.min(1, clock.current / every), now);
    sparks(c, bits.current, ms);
    c.textAlign = "center";
    for (const t of [...texts.current]) {
      t.life -= ms / 800;
      t.y -= ms * 0.04;
      if (t.life <= 0) texts.current.splice(texts.current.indexOf(t), 1);
      c.globalAlpha = Math.max(0, t.life);
      c.fillStyle = "white";
      c.font = "22px Anton";
      c.fillText(t.text, t.x, t.y - 14);
    }
    c.globalAlpha = 1;
  };
  const top = best(id);
  const options = (
    <>
      <Choice
        label="Velocidad"
        value={pace}
        choose={setPace}
        options={(Object.keys(paces) as Pace[]).map(
          (k) => [k, paces[k].name] as const,
        )}
      />
      <Choice
        label="Bordes"
        value={edge}
        choose={setEdge}
        options={[
          ["walls", "Con paredes"],
          ["open", "Se cruzan"],
        ]}
      />
    </>
  );
  return (
    <Cabinet
      name="Snake"
      hue={155}
      tools={
        phase === "play" && (
          <button aria-label="Pausa" title="Pausa (P)" onClick={pause}>
            <Pause />
          </button>
        )
      }
    >
      <div className="scores">
        <Stat label="Puntos" lit={score > (top ?? Infinity)}>
          {amount(score)}
        </Stat>
        <Stat label="Récord">{top ? amount(Math.max(top, score)) : "—"}</Stat>
        <Stat label="Largo">{game.current.body.length}</Stat>
      </div>
      <div
        className="screen"
        style={{ "--cols": cols, "--rows": rows } as React.CSSProperties}
        onPointerDown={(e) => {
          touch.current = [e.clientX, e.clientY];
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
        onPointerUp={() => (touch.current = undefined)}
      >
        <Canvas
          paint={paint}
          label={"Tablero de Snake, " + score + " puntos"}
        />
        {phase === "ready" && (
          <Curtain
            eyebrow="スネーク"
            title="Snake"
            action="Jugar"
            run={() => start()}
          >
            {options}
          </Curtain>
        )}
        {phase === "pause" && (
          <Curtain title="En pausa" action="Seguir" run={() => enter("play")}>
            <button className="quiet" onClick={() => enter("ready")}>
              <RotateCcw /> Empezar otra
            </button>
          </Curtain>
        )}
        {phase === "over" && (
          <Curtain
            record={record}
            eyebrow={
              game.current.over === "won" ? "¡Tablero completo!" : "Se acabó"
            }
            title={amount(score) + " puntos"}
            action="Otra vez"
            run={() => start()}
          >
            {options}
          </Curtain>
        )}
      </div>
      <p className="tip touch">Desliza el dedo sobre el tablero para girar.</p>
      <div className="tip keyboard">
        <Keys
          rows={[
            ["← ↑ ↓ →", "Girar"],
            ["P", "Pausa"],
          ]}
        />
      </div>
    </Cabinet>
  );
}

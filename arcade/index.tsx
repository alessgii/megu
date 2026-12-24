import "./arcade.css";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { navigate } from "../route";
import { Men } from "./board";
import { trace } from "./position";
import { levels as rivals } from "./engine";
import {
  amount,
  calm,
  Canvas,
  remember,
  seconds,
  useRecords,
  type Paint,
} from "./kit";
import * as mines from "./mines";
import MinesGame, { look, Tile } from "./play-mines";
import SnakeGame, { paintSnake } from "./play-snake";
import TetrisGame, { paintTetris } from "./play-tetris";
import * as snake from "./snake";
import * as tetris from "./tetris";

const ChessGame = lazy(() => import("./play-chess"));

// Un reloj que se detiene cuando la portada no se ve.
function useBeat(run: () => void, every: number, active: boolean) {
  const live = useRef(run);
  live.current = run;
  useEffect(() => {
    if (!active || calm()) return;
    const t = setInterval(() => document.hidden || live.current(), every);
    return () => clearInterval(t);
  }, [active, every]);
}
function SnakeDemo({ active }: { active: boolean }) {
  const game = useRef<snake.Snake>(null!),
    clock = useRef(0);
  if (!game.current) {
    game.current = snake.begin(12, 12, true);
    for (let i = 0; i < 90; i++) lead(game.current);
  }
  function lead(s: snake.Snake) {
    const way = snake.autopilot(s);
    if (way) snake.turn(s, way);
    snake.step(s);
  }
  const paint: Paint = (c, w, h, ms, now) => {
    if (active && !calm()) clock.current += ms;
    while (clock.current > 130) {
      clock.current -= 130;
      if (game.current.over || game.current.body.length > 40)
        game.current = snake.begin(12, 12, true);
      lead(game.current);
    }
    paintSnake(c, w, h, game.current, clock.current / 130, calm() ? 900 : now);
  };
  return <Canvas paint={paint} still={!active || calm()} />;
}
function TetrisDemo({ active }: { active: boolean }) {
  const game = useRef<tetris.Tetris>(null!),
    goal = useRef<tetris.Piece>(null!),
    clock = useRef(0),
    flash = useRef<{ rows: any[]; left: number }>(undefined);
  if (!game.current) {
    game.current = tetris.begin();
    for (let i = 0; i < 24; i++) {
      game.current.piece = tetris.best(game.current);
      tetris.drop(game.current);
    }
    goal.current = tetris.best(game.current);
  }
  const paint: Paint = (c, w, h, ms) => {
    if (active && !calm()) clock.current += ms;
    if (flash.current && (flash.current.left -= ms / 260) <= 0)
      flash.current = undefined;
    while (clock.current > 85) {
      clock.current -= 85;
      const t = game.current,
        p = t.piece,
        to = goal.current;
      if (flash.current) break;
      if (p.turn !== to.turn && tetris.rotate(t, 1)) continue;
      if (p.x !== to.x && tetris.move(t, Math.sign(to.x - p.x))) continue;
      if (tetris.fits(t, { ...p, y: p.y + 1 })) {
        t.piece = { ...p, y: p.y + 1 };
        continue;
      }
      for (const e of tetris.drop(t))
        if (e.type === "clear") flash.current = { rows: e.rows, left: 1 };
      if (t.over) game.current = tetris.begin();
      goal.current = tetris.best(game.current);
    }
    paintTetris(c, w, h, game.current, flash.current);
  };
  return <Canvas paint={paint} still={!active || calm()} />;
}
function MinesDemo({ active }: { active: boolean }) {
  const make = () => {
    const f = mines.field(8, 8, 9);
    mines.reveal(f, 18 + Math.floor(Math.random() * 3));
    // Ya empezada: con una sola casilla la portada diría poco.
    return f;
  };
  const game = useRef<mines.Field>(null!),
    [, redraw] = useState(0),
    rest = useRef(0);
  game.current ??= make();
  useBeat(
    () => {
      const f = game.current;
      if (f.over) {
        if (++rest.current > 4) {
          rest.current = 0;
          game.current = make();
        }
      } else {
        const edge = f.open
          .map((_, i) => i)
          .filter(
            (i) =>
              !f.open[i] &&
              !f.flag[i] &&
              mines.around(f, i).some((j) => f.open[j]),
          );
        const i = edge[Math.floor(Math.random() * edge.length)];
        if (i === undefined) game.current = make();
        else if (f.mine[i]) mines.mark(f, i);
        else mines.reveal(f, i);
      }
      redraw((n) => n + 1);
    },
    700,
    active,
  );
  const f = game.current;
  return (
    <div
      className="minefield"
      inert
      style={{ "--cols": 8, "--rows": 8 } as React.CSSProperties}
    >
      <div className={"tiles-grid " + f.over}>
        {f.open.map((_, i) => (
          <Tile
            key={i}
            i={i}
            x={i % 8}
            y={Math.floor(i / 8)}
            look={look(f, i)}
            near={f.near[i] || 0}
            wait={0}
            cursor={false}
          />
        ))}
      </div>
    </div>
  );
}
// La «partida de la Ópera»: Morphy, París, 1858.
const opera =
  "e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7 e1c1 a8d8 d1d7 d8d7 h1d1 e7e6 b5d7 f6d7 b3b8 d7b8 d1d8".split(
    " ",
  );
function ChessDemo({ active }: { active: boolean }) {
  const [n, set] = useState(11);
  useBeat(() => set((n) => (n > opera.length + 3 ? 0 : n + 1)), 1100, active);
  const last = opera[Math.min(n, opera.length) - 1];
  return (
    <div className="checkers demo" inert>
      {Array.from({ length: 64 }, (_, i) => {
        const s = "abcdefgh"[i % 8] + (8 - Math.floor(i / 8));
        return (
          <i
            key={i}
            className={
              "square " +
              (((i % 8) + Math.floor(i / 8)) % 2 ? "dark" : "light") +
              (last && (last.startsWith(s) || last.endsWith(s)) ? " last" : "")
            }
          />
        );
      })}
      <Men men={trace(opera.slice(0, n))} />
    </div>
  );
}

function Home({ active }: { active: boolean }) {
  const { book, best } = useRecords();
  const top = (ids: string[], pick: (...n: number[]) => number) => {
    const all = ids.map(best).filter((n) => n !== undefined);
    return all.length ? pick(...all) : undefined;
  };
  const crawl = top(
      Object.keys(book.best).filter((k) => k.startsWith("snake")),
      Math.max,
    ),
    fastest = (["hard", "medium", "easy"] as const).find(
      (l) => best("mines-" + l) !== undefined,
    ),
    classic = best("tetris-classic"),
    old = (remember("tetris-mode") ?? "classic") === "classic",
    blocks = best("tetris"),
    beaten = best("chess"),
    saved = book.chess;
  const games: {
    id: string;
    name: string;
    hue: number;
    demo: React.ReactNode;
    record: [string, string];
    keep?: boolean;
  }[] = [
    {
      id: "snake",
      name: "Snake",
      hue: 155,
      demo: <SnakeDemo active={active} />,
      record: crawl ? ["Récord", amount(crawl)] : ["Récord", "Sin estrenar"],
    },
    {
      id: "tetris",
      name: "Tetris",
      hue: 300,
      demo: <TetrisDemo active={active} />,
      record:
        classic && (old || !blocks)
          ? ["Récord clásico", amount(classic)]
          : blocks
            ? ["Récord", amount(blocks)]
            : best("sprint-40")
              ? ["40 líneas", seconds(best("sprint-40")!)]
              : ["Récord", "Sin estrenar"],
    },
    {
      id: "buscaminas",
      name: "Buscaminas",
      hue: 250,
      demo: <MinesDemo active={active} />,
      record: fastest
        ? [mines.levels[fastest].name, seconds(best("mines-" + fastest)!)]
        : ["Récord", "Sin estrenar"],
    },
    {
      id: "ajedrez",
      name: "Ajedrez",
      hue: 65,
      demo: <ChessDemo active={active} />,
      record: saved
        ? [
            saved.rival === "friend"
              ? "Dos personas"
              : "Contra " +
                (rivals[saved.level - 1]?.name || "Stockfish a medida"),
            "Jugada " +
              (Math.floor(saved.moves.split(" ").filter(Boolean).length / 2) +
                1),
          ]
        : beaten
          ? ["Mayor nivel vencido", rivals[beaten - 1]?.name || "—"]
          : ["Mayor nivel vencido", "Ninguno aún"],
      keep: !!saved,
    },
  ];
  return (
    <main className="arcade lobby">
      <div className="heading">
        <h1>Megu Arcade</h1>
        <p>Para el rato entre un capítulo y otro.</p>
      </div>
      <div className="machines">
        {games.map((g) => (
          <button
            key={g.id}
            className="machine"
            style={{ "--hue": g.hue } as React.CSSProperties}
            onClick={() => navigate({ page: "Arcade", game: g.id })}
          >
            <span className={"glass " + g.id} aria-hidden="true">
              {g.demo}
            </span>
            <strong>{g.name}</strong>
            <span className="plate">
              <span>
                <small>{g.record[0]}</small>
                <b>{g.record[1]}</b>
              </span>
              <em>
                {g.keep ? "Seguir" : "Jugar"} <ArrowRight />
              </em>
            </span>
          </button>
        ))}
      </div>
    </main>
  );
}

export default function Arcade({
  game,
  active,
}: {
  game: string;
  active: boolean;
}) {
  // El protector tapa la portada: las demostraciones descansan.
  const [idle, rest] = useState(false);
  useEffect(() => {
    const sleep = () => rest(true),
      wake = () => rest(false);
    window.addEventListener("megu-idle", sleep);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("pointermove", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.removeEventListener("megu-idle", sleep);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("keydown", wake);
    };
  }, []);
  if (game === "snake") return <SnakeGame active={active} />;
  if (game === "tetris") return <TetrisGame active={active} />;
  if (game === "buscaminas") return <MinesGame active={active} />;
  if (game === "ajedrez")
    return (
      <Suspense
        fallback={
          <main className="boot" role="status">
            <LoaderCircle className="spin" />
          </main>
        }
      >
        <ChessGame active={active} />
      </Suspense>
    );
  return <Home active={active && !idle} />;
}

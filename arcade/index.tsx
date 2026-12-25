import "./arcade.css";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { isSystem, type System } from "./consolas";
import ConsoleGame from "./play-console";
import MinesGame from "./play-mines";
import SnakeGame from "./play-snake";
import TetrisGame from "./play-tetris";
import ShelfPage from "./shelf";

export { greet } from "./boot";
const chess = () => import("./play-chess");
const ChessGame = lazy(chess);
const consola =
  (system: System) =>
  (p: { active: boolean; leaving: boolean; rom?: string }) => (
    <ConsoleGame system={system} {...p} rom={p.rom || ""} />
  );
const games: Record<
  string,
  React.ComponentType<{ active: boolean; leaving: boolean; rom?: string }>
> = {
  tetris: TetrisGame,
  snake: SnakeGame,
  buscaminas: MinesGame,
  ajedrez: ChessGame,
  super: consola("super"),
  advance: consola("advance"),
  neo: consola("neo"),
};

export default function Arcade({
  game,
  rom,
  active,
}: {
  game: string;
  rom: string;
  active: boolean;
}) {
  // Una consola sin juego puesto es el estante, abierto por ella. Con uno, «neo/kof98.zip».
  const at = games[game] ? game : "";
  game = !isSystem(at) ? at : rom ? at + "/" + rom : "";
  // El juego sigue montado mientras la cámara sale de él.
  const [{ shown, flight }, show] = useState<{
      shown: string;
      flight: "" | "in" | "out";
    }>({ shown: game, flight: "" }),
    room = useRef<HTMLDivElement>(null),
    [name, ...file] = shown.split("/"),
    Game = games[name];
  // El ajedrez pesa más: se trae mientras se mira el estante.
  useEffect(() => {
    const t = setTimeout(() => void chess().catch(() => {}), 1200);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      <ShelfPage
        {...{ game, at, active, room }}
        change={(shown, flight) => show({ shown, flight })}
      />
      <div ref={room} className={flight === "in" ? "arriving" : undefined}>
        {Game && (
          <Suspense fallback={<main className="room" />}>
            <Game
              key={shown}
              rom={file.join("/")}
              active={active && !flight}
              leaving={flight === "out"}
            />
          </Suspense>
        )}
      </div>
    </>
  );
}

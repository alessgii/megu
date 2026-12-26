import "./arcade.css";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { isSystem, useRoms, type System } from "./sistemas-arcade";
import Guide, { about, visit } from "./guide";
import { outside } from "./outside";
import { coverUrl } from "./covers";
import { Outside, tell } from "./shell";
import Swap from "./swap";
import ConsoleGame from "./play-console";
import MinesGame from "./play-mines";
import SnakeGame from "./play-snake";
import TetrisGame from "./play-tetris";
import { isNative } from "./native";
import { navigate } from "../shared/route";
import { hurry, played, session } from "./session";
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
  const at = games[game] || isSystem(game) ? game : "",
    disc = isNative(at) ? rom : "";
  game = !isSystem(at) ? at : rom && !disc ? at + "/" + rom : "";
  // Un juego nativo no es un sitio de Megu: se pide al estante y la dirección se queda en él.
  const [wanted, want] = useState("");
  useEffect(() => {
    if (!disc) return;
    want(at + "/" + disc);
    navigate({ page: "Arcade", game: at }, true);
  }, [disc]);
  // El juego sigue montado mientras la cámara sale de él.
  const [{ shown, flight }, show] = useState<{
      shown: string;
      flight: "" | "in" | "out";
    }>({ shown: game, flight: "" }),
    room = useRef<HTMLDivElement>(null),
    [name, ...file] = shown.split("/"),
    Game = games[name];
  // La guía detiene lo que haya y abre su menú; otra pulsación lo cierra y todo sigue.
  const [guide, open] = useState(false),
    was = useRef(false),
    // Lo que se ve ahora mismo: una pulsación justo al cerrar no se pierde.
    seen = useRef(false);
  seen.current = guide;
  // El juego al que se está cambiando sin pasar por el estante.
  const [swap, turn] = useState(""),
    [covering, cover] = useState(false);
  const close = (go = was.current) => {
    open(false);
    if (go) session()?.resume();
  };
  useEffect(() => {
    if (!active || flight || swap) return;
    const toggle = () => {
      if (seen.current) return close();
      was.current = !!session()?.playing;
      open(true);
    };
    window.addEventListener("megu-guide", toggle);
    return () => window.removeEventListener("megu-guide", toggle);
  }, [active, flight, swap]);
  // Si la dirección cambia por debajo, el menú ya no habla de lo que hay.
  useEffect(() => {
    // Deslizar de lado con dos dedos es del arcade: sin esto, el navegador lo toma como «atrás».
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      // Lo que sí se desplaza de lado, como las pestañas de la guía en una ventana estrecha.
      for (let at = e.target as Element | null; at; at = at.parentElement)
        if (
          at.scrollWidth > at.clientWidth &&
          /auto|scroll/.test(getComputedStyle(at).overflowX)
        )
          return;
      e.preventDefault();
    };
    window.addEventListener("wheel", wheel, { passive: false });
    return () => window.removeEventListener("wheel", wheel);
  }, []);
  useEffect(() => open(false), [game]);
  useEffect(() => {
    if (!shown || flight === "out") return;
    played(shown);
    // Cuenta cuándo se dejó, no solo cuándo se abrió.
    return () => played(shown);
  }, [shown]);
  // Lo elegido en la guía sigue solo en cuanto se ve, si quedó a medias.
  useEffect(() => {
    if (!active || flight || swap || guide || !shown || hurry() !== shown)
      return;
    const end = performance.now() + 3000,
      t = setInterval(() => {
        const s = session();
        if (s?.live && !s.playing) s.resume();
        else if (!s?.playing && performance.now() < end) return;
        hurry("");
        clearInterval(t);
      }, 50);
    return () => clearInterval(t);
  }, [active, flight, swap, guide, shown]);
  // El ajedrez pesa más: se trae mientras se mira el estante.
  useEffect(() => {
    const t = setTimeout(() => void chess().catch(() => {}), 1200);
    return () => clearTimeout(t);
  }, []);
  // Qué hay en pantalla, para la guía de Shell.
  useRoms();
  const { title, rom: chosen } = game
      ? about(game)
      : { title: undefined, rom: undefined },
    art = chosen && coverUrl(chosen);
  useEffect(() => {
    if (active)
      tell({
        app: "arcade",
        titulo: title || "Megu Arcade",
        ...(art && { imagen: art }),
      });
  }, [active, title, art]);
  // En la consola la dibuja Megu Shell, por encima de todo.
  const Menu = outside() ? Outside : Guide;
  return (
    <>
      <ShelfPage
        {...{ game, at, active, room, wanted }}
        took={() => want("")}
        guided={guide}
        change={(shown, flight) => show({ shown, flight })}
      />
      <div ref={room} className={flight === "in" ? "arriving" : undefined}>
        {Game && (
          <Suspense fallback={<main className="room" />}>
            <Game
              key={shown}
              rom={file.join("/")}
              active={active && !flight && !guide && !covering}
              leaving={flight === "out"}
            />
          </Suspense>
        )}
      </div>
      {guide && (
        <Menu
          {...{ shown, at, active, close }}
          ran={was.current}
          swap={(id) => {
            open(false);
            if (isNative(id.split("/")[0])) return visit(id);
            hurry(id);
            cover(true);
            turn(id);
          }}
        />
      )}
      {swap && (
        <Swap
          to={swap}
          go={() => {
            visit(swap);
            cover(false);
          }}
          ready={() => {
            const stage = room.current?.querySelector<HTMLElement>(
              "[data-screen][data-ready]",
            );
            return !!stage && stage.dataset.phase !== "load";
          }}
          done={() => turn("")}
        />
      )}
    </>
  );
}

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { navigate } from "../shared/route";
import {
  hushed,
  light,
  lighten,
  play,
  silence,
  useChange,
  useKeys,
  useSetting,
} from "./kit";
import type { Line, Spot } from "./lcd";

// Lo que hay alrededor de la pantalla del juego.
export type Frame = "none" | "subtle" | "console";
const frames: Record<Frame, string> = {
  none: "Nada",
  subtle: "Sutil",
  console: "Consola",
};
export type Row = Line & {
  act?: () => void;
  turn?: (by: 1 | -1) => void;
};
// Las pantallas de los aparatos escriben en mayúsculas y sin acentos.
export const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f¡]/g, "")
    .toUpperCase()
    .replace("PANT. ", "PANT.");
export const leave = () => navigate({ page: "Arcade" });

// Opciones que comparten los cuatro: marco y efectos, por juego; sonido y pantalla completa.
export function useLook(game: string) {
  const [frame, setFrame] = useSetting<Frame>(game + "-frame", "subtle", [
      "none",
      "subtle",
      "console",
    ]),
    [glass, setGlass] = useSetting(game + "-glass", "on", ["on", "off"]),
    [silent, hush] = useState(hushed),
    [lean, thin] = useState(light),
    [full, fill] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const change = () => fill(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useChange(() => {
    hush(hushed());
    thin(light());
  });
  const order = Object.keys(frames) as Frame[];
  const rows: Row[] = [
    {
      id: "frame",
      text: "Marco",
      value: frames[frame],
      turn: (by) => setFrame(order[(order.indexOf(frame) + by + 3) % 3]),
    },
    {
      id: "glass",
      text: "Efectos",
      value: glass === "on" ? "Sí" : "No",
      turn: () => setGlass(glass === "on" ? "off" : "on"),
    },
    {
      id: "light",
      text: "Modo ligero",
      value: lean ? "Sí" : "No",
      turn: () => {
        lighten(!lean);
        thin(!lean);
      },
    },
    {
      id: "sound",
      text: "Sonido",
      value: silent ? "No" : "Sí",
      turn: () => {
        silence(!silent);
        hush(!silent);
      },
    },
    {
      id: "full",
      text: "Pant. completa",
      value: full ? "Sí" : "No",
      turn: () => {
        if (document.fullscreenElement) void document.exitFullscreen();
        // Toda la página, para que el estante siga igual al salir del juego.
        else
          void document.documentElement.requestFullscreen?.().catch(() => {});
      },
    },
  ];
  return { frame, effects: glass === "on", rows };
}

// Tras una tecla o un botón del mando, el ratón no elige hasta que se mueve a propósito:
// un roce de un píxel le quitaba la selección a quien navega.
let rest: [number, number] | "new" | undefined;
window.addEventListener("keydown", () => (rest = "new"), true);
export function pointed(e: React.PointerEvent) {
  if (e.pointerType !== "mouse") return false;
  if (rest === "new") rest = [e.clientX, e.clientY];
  if (rest && Math.hypot(e.clientX - rest[0], e.clientY - rest[1]) < 12)
    return false;
  rest = undefined;
  return true;
}

// Un menú con teclado, mando, ratón y dedo. Cada juego lo dibuja a su manera.
export function useMenu(rows: Row[], close?: () => void) {
  const [cursor, point] = useState(0),
    at = Math.min(cursor, Math.max(0, rows.length - 1));
  const run = (i: number, by: 1 | -1 = 1) => {
    const r = rows[i];
    if (!r) return;
    point(i);
    play("tick");
    if (r.turn) r.turn(by);
    else r.act?.();
  };
  return {
    cursor: at,
    point,
    run,
    key(key: string) {
      const step = { ArrowUp: -1, w: -1, ArrowDown: 1, s: 1 }[key];
      if (step) {
        point((at + step + rows.length) % rows.length);
        play("turn");
      } else if (key === "ArrowLeft" || key === "a") {
        if (rows[at]?.turn) run(at, -1);
      } else if (key === "ArrowRight" || key === "d") {
        if (rows[at]?.turn) run(at, 1);
      } else if (key === "Enter" || key === " " || key === "x") run(at);
      else if (close && ["Escape", "z", "p", "Backspace"].includes(key)) {
        play("turn");
        close();
      } else return false;
      return true;
    },
  };
}

// Zonas que se pueden tocar sobre algo dibujado en un lienzo, con su nombre para lectores de pantalla.
export function Spots({
  size: [w, h],
  spots,
  names,
  over,
  run,
}: {
  size: [number, number];
  spots: Spot[];
  names: Record<string, string>;
  over?: (id: string) => void;
  run: (id: string) => void;
}) {
  return (
    <>
      {spots.map(({ id, box }) => (
        <button
          key={id}
          type="button"
          className="spot"
          tabIndex={-1}
          aria-label={names[id]}
          style={{
            left: (box[0] / w) * 100 + "%",
            top: (box[1] / h) * 100 + "%",
            width: (box[2] / w) * 100 + "%",
            height: (box[3] / h) * 100 + "%",
          }}
          onPointerMove={(e) => pointed(e) && over?.(id)}
          onClick={() => run(id)}
        />
      ))}
    </>
  );
}

// Tamaño entero de un píxel del juego, en puntos reales de la pantalla.
// `room` dice cuánto ocupa el aparato alrededor, en proporción a la pantalla del juego.
export function useFit(
  w: number,
  h: number,
  room: (W: number, H: number) => [number, number],
) {
  const measure = () => {
    const ratio = devicePixelRatio || 1,
      [W, H] = room(innerWidth, innerHeight),
      most = Math.floor(Math.min((W * ratio) / w, (H * ratio) / h)),
      // Si encaja sin aire arriba y abajo se baja un punto, mientras siga llenando la ventana.
      tight = h * most > innerHeight * ratio * 0.97,
      k = Math.max(
        1,
        tight && h * (most - 1) > innerHeight * ratio * 0.84 ? most - 1 : most,
      );
    return { k, w: (w * k) / ratio, h: (h * k) / ratio };
  };
  const [, redo] = useState(0);
  useLayoutEffect(() => {
    const again = () => redo((n) => n + 1);
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);
  return measure();
}
export const portrait = () => innerWidth < innerHeight;
export const touchy = () => matchMedia("(pointer: coarse)").matches;

export function Room({
  game,
  name,
  frame,
  effects,
  style,
  children,
}: {
  game: string;
  name: string;
  frame: Frame;
  effects: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <main
      className={`arcade room ${game} ${frame}${effects ? " effects" : ""}`}
      aria-label={name}
      style={style}
    >
      <h1 className="sr">{name}</h1>
      {children}
    </main>
  );
}
export { useKeys };
export { useGamepad } from "./gamepad";

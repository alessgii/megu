import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { navigate } from "../route";
import {
  hushed,
  light,
  lighten,
  play,
  silence,
  useKeys,
  useSetting,
} from "./kit";
import { pads } from "./pads";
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
          onPointerMove={(e) => e.pointerType === "mouse" && over?.(id)}
          onClick={() => run(id)}
        />
      ))}
    </>
  );
}

const buttons: Record<number, string> = {
  0: "a",
  1: "b",
  2: "x",
  3: "y",
  4: "l",
  5: "r",
  8: "select",
  9: "start",
  12: "up",
  13: "down",
  14: "left",
  15: "right",
};
const arrows: Record<string, string> = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
};
// El mando pulsa teclas: así cada juego se controla igual con uno que con otro.
export function useGamepad(map: Record<string, string>, enabled: boolean) {
  const live = useRef(map);
  live.current = map;
  useEffect(() => {
    if (!enabled) return;
    const down = new Map<
      string,
      { key: string; since: number; next: number }
    >();
    // Lo que ya estaba pulsado al llegar no cuenta hasta soltarlo.
    let stale: Set<string> | undefined,
      frame = 0;
    const send = (type: string, key: string, repeat = false) =>
      window.dispatchEvent(
        new KeyboardEvent(type, { key, repeat, cancelable: true }),
      );
    const loop = () => {
      const now = performance.now(),
        all = pads();
      // Sin mando conectado basta con mirar de vez en cuando.
      frame = window.setTimeout(loop, all.length ? 12 : 500);
      const held = new Set<string>();
      for (const p of all) {
        for (const [i, name] of Object.entries(buttons))
          if (p.pressed(+i)) held.add(name);
        const { x, y } = p;
        if (x < -0.6) held.add("left");
        if (x > 0.6) held.add("right");
        if (y < -0.6) held.add("up");
        if (y > 0.6) held.add("down");
      }
      stale ??= new Set(held);
      for (const name of stale) if (!held.has(name)) stale.delete(name);
      for (const name of held) {
        if (stale.has(name)) continue;
        const old = down.get(name);
        if (!old) {
          const key = live.current[name] || arrows[name];
          if (!key) continue;
          down.set(name, { key, since: now, next: now + 340 });
          send("keydown", key);
        } else if (arrows[name] && now > old.next) {
          old.next = now + 90;
          send("keydown", old.key, true);
        }
      }
      for (const [name, { key }] of down)
        if (!held.has(name)) {
          down.delete(name);
          send("keyup", key);
        }
    };
    loop();
    return () => {
      clearTimeout(frame);
      for (const { key } of down.values()) send("keyup", key);
    };
  }, [enabled]);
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

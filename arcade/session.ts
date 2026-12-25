// La partida abierta, tal como la ve el menú guía, y lo que queda a medias de los juegos propios.
import { useEffect, useRef } from "react";
import { remember } from "./kit";

export type Session = {
  // En marcha ahora mismo, y con algo que se pueda perder.
  playing: boolean;
  live: boolean;
  resume: () => void;
  restart: () => void;
  // Falla si no se ha podido guardar.
  save: () => Promise<void>;
  // Olvida lo que quedó a medias.
  drop: () => Promise<void> | void;
};
let current: { current: Session } | undefined;
export const session = () => current?.current;
export function useSession(s: Session) {
  const live = useRef(s);
  live.current = s;
  useEffect(() => {
    current = live;
    return () => {
      if (current === live) current = undefined;
    };
  }, []);
}

// Tetris, Snake y Buscaminas caben en un texto. El azar es una función: se pone otra al volver.
export const stash = (game: string, data: object | undefined) =>
  data
    ? remember("half-" + game, JSON.stringify(data)) === kept("half-" + game)
    : (forget("half-" + game), true);
export function stashed<T>(game: string): T | undefined {
  try {
    return JSON.parse(kept("half-" + game) || "") as T;
  } catch {}
}
const kept = (key: string) => {
  try {
    return localStorage.getItem("arcade-" + key);
  } catch {
    return null;
  }
};
const forget = (key: string) => {
  try {
    localStorage.removeItem("arcade-" + key);
  } catch {}
};

// Lo último a lo que se ha jugado, lo más nuevo primero: «snake» o «neo/kof98.zip».
export type Played = { id: string; at: number };
export function recent(): Played[] {
  try {
    const list = JSON.parse(remember("recent") || "[]");
    return Array.isArray(list)
      ? list.filter((r) => typeof r?.id === "string" && r.at > 0)
      : [];
  } catch {
    return [];
  }
}
export const played = (id: string) =>
  remember(
    "recent",
    JSON.stringify(
      [{ id, at: Date.now() }, ...recent().filter((r) => r.id !== id)].slice(
        0,
        24,
      ),
    ),
  );

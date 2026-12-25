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

// El juego que se acaba de elegir en la guía: se abre jugando, no en su pausa.
let wanted = "";
export const hurry = (id?: string) => {
  if (id !== undefined) wanted = id;
  return wanted;
};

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

// Una imagen pequeña de cómo se dejó cada juego.
export function moment(id: string, picture?: string) {
  if (picture === undefined) return kept("moment-" + id) || undefined;
  if (!remember("moment-" + id, picture)) return;
  return picture;
}
// Reduce lo que se ve en un lienzo.
export function snap(id: string, from: HTMLCanvasElement | null | undefined) {
  if (!from?.width) return;
  const to = document.createElement("canvas"),
    k = Math.min(1, 480 / from.width);
  to.width = Math.round(from.width * k);
  to.height = Math.round(from.height * k);
  to.getContext("2d")!.drawImage(from, 0, 0, to.width, to.height);
  moment(id, to.toDataURL("image/webp", 0.8));
}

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
export function played(id: string) {
  const list = [{ id, at: Date.now() }, ...recent().filter((r) => r.id !== id)];
  // Con el que sale de la lista se va su imagen.
  for (const old of list.splice(12)) forget("moment-" + old.id);
  remember("recent", JSON.stringify(list));
}

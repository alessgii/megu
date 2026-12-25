// El lado de la página: con Megu Shell en marcha, la guía se dibuja fuera, encima de todo,
// y aquí solo se cuenta qué hay abierto y se hace lo que ella pida.
import { useEffect, useRef } from "react";
import { useApp } from "../app";
import { navigate, type Place } from "../route";
import { reload } from "./kit";
import { outside, shellIs } from "./outside";
import type { News } from "./pads";
import { session } from "./session";

// Lo que la guía necesita saber de la página, y lo que le puede pedir.
export type Photo = {
  shown: string;
  at: string;
  anime: boolean;
  live: boolean;
  playing: boolean;
  store: Record<string, string>;
  book: unknown;
};
export type Wish =
  | { type: "cerrar"; go?: boolean }
  | { type: "cambiar"; id: string }
  | { type: "ir"; hash: string }
  | { type: "entrar" }
  | { type: "suceso"; name: "megu-off" | "megu-learn" }
  | { type: "reiniciar" }
  | { type: "ajustes"; store: Record<string, string> }
  | { type: "guardar" | "olvidar"; n: number };
export const say = (what: object) =>
  fetch("/shell/pagina", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(what),
  }).catch(() => {});
export const kept = () =>
  Object.fromEntries(
    Object.entries({ ...localStorage }).filter(([k]) =>
      k.startsWith("arcade-"),
    ),
  ) as Record<string, string>;

// Se escucha solo en la consola. Los pasos de la guía llegan como sucesos de la página.
export function useShell(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const line = new EventSource("/shell/pagina");
    line.onmessage = (e) => {
      const what = JSON.parse(e.data);
      if (what.type === "shell") {
        shellIs(what.on);
      } else if (what.type === "ajustes") {
        for (const [k, v] of Object.entries(what.store as object))
          if (k.startsWith("arcade-")) localStorage.setItem(k, String(v));
        reload();
      } else if (what.type === "copia") {
        void say({ type: "copia", store: kept() });
      } else if (what.type === "guia") {
        window.dispatchEvent(new Event("megu-wake"));
        window.dispatchEvent(new Event("megu-guide"));
      } else
        window.dispatchEvent(new CustomEvent("megu-wish", { detail: what }));
    };
    line.onerror = () => shellIs(false);
    // Los avisos del mando también salen por encima.
    const news = (e: Event) =>
      outside() &&
      void say({ type: "aviso", pad: (e as CustomEvent<News>).detail });
    window.addEventListener("megu-pad", news);
    // Las teclas de volumen del teclado o del mando de la tele.
    const keys = (e: KeyboardEvent) => {
      const by = { AudioVolumeUp: 5, AudioVolumeDown: -5 }[e.key];
      if (!by && e.key !== "AudioVolumeMute") return;
      e.preventDefault();
      void (async () => {
        const now = await (await fetch("/volumen")).json();
        if (now.level === null) return;
        await fetch("/volumen", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            by
              ? {
                  level: Math.min(100, Math.max(0, now.level + by)),
                  muted: false,
                }
              : { muted: !now.muted },
          ),
        });
      })().catch(() => {});
    };
    window.addEventListener("keydown", keys, true);
    return () => {
      line.close();
      shellIs(false);
      window.removeEventListener("megu-pad", news);
      window.removeEventListener("keydown", keys, true);
    };
  }, [on]);
}

// Ocupa el sitio de la guía mientras ella está abierta fuera.
export function Outside({
  shown = "",
  at = "",
  close,
  swap,
  enter,
}: {
  shown?: string;
  at?: string;
  close: (go?: boolean) => void;
  swap?: (id: string) => void;
  // Desde el anime: entrar al arcade.
  enter?: (place?: Place) => void;
}) {
  const { d } = useApp(),
    live = useRef({ close, swap, enter });
  live.current = { close, swap, enter };
  useEffect(() => {
    const s = shown ? session() : undefined,
      photo: Photo = {
        shown,
        at,
        anime: !!enter,
        live: !!s?.live,
        playing: !!s?.playing,
        store: kept(),
        book: d.p.arcade,
      };
    void say({ type: "abrir", photo });
    const heard = (e: Event) => {
      const w = (e as CustomEvent<Wish>).detail,
        now = live.current;
      if (w.type === "cerrar") now.close(w.go);
      else if (w.type === "cambiar") now.swap?.(w.id);
      else if (w.type === "entrar") now.enter?.();
      else if (w.type === "ir") {
        const [, slug, game, rom] = w.hash.split("/"),
          place: Place =
            slug === "arcade"
              ? { page: "Arcade", game, rom: rom && decodeURIComponent(rom) }
              : {};
        if (now.enter) return now.enter(place);
        now.close(false);
        navigate(place);
      } else if (w.type === "suceso") {
        now.close(false);
        window.dispatchEvent(new Event(w.name));
      } else if (w.type === "reiniciar") {
        now.close(false);
        session()?.restart();
      } else if (w.type === "guardar" || w.type === "olvidar")
        void (async () => {
          let ok = true;
          try {
            await (w.type === "guardar"
              ? session()?.save()
              : session()?.drop());
          } catch {
            ok = false;
          }
          void say({ type: "hecho", n: w.n, ok, store: kept() });
        })();
    };
    // Sin Shell no hay guía que mirar: todo sigue como estaba.
    const lost = () => !outside() && live.current.close();
    window.addEventListener("megu-wish", heard);
    window.addEventListener("megu-shell", lost);
    return () => {
      window.removeEventListener("megu-wish", heard);
      window.removeEventListener("megu-shell", lost);
      void say({ type: "fuera" });
    };
  }, []);
  return null;
}

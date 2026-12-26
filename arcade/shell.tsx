// El lado de la página: con Megu Shell en marcha, la guía se dibuja fuera, encima de todo,
// y aquí solo se cuenta qué hay abierto y se hace lo que ella pida.
import { useEffect, useRef } from "react";
import { useApp } from "../shared/app";
import { navigate, type Place } from "../shared/route";
import { reload } from "./kit";
import { outside, shellIs } from "./outside";
import { rest, type News } from "./pads";
import type { Context } from "../kiosko/kiosko-shell";
import { hurry, session } from "./session";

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
  | { type: "larga" }
  | { type: "suceso"; name: "megu-off" | "megu-learn" }
  | { type: "reiniciar" }
  | { type: "ajustes"; store: Record<string, string> }
  | { type: "guardar" | "olvidar"; n: number }
  | { type: "accion"; id: string; n: number };
// Cada página es una sesión. La de la consola lo lleva escrito en la dirección con la que se abre.
const own =
  "/shell/pagina?" +
  new URLSearchParams({
    sesion: crypto.randomUUID(),
    ...(new URLSearchParams(location.search).get("pantalla") === "consola" && {
      pantalla: "consola",
    }),
  });
export const say = (what: object) =>
  fetch(own, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(what),
  }).catch(() => {});
// Qué hay en esta pantalla. Se manda al cambiar, y otra vez si el canal se abre de nuevo.
let here: Context | undefined,
  told = "",
  line = false,
  queue = Promise.resolve<unknown>(undefined),
  // La guía está abierta fuera.
  up = false;
function pass() {
  const now = JSON.stringify(here);
  if (!line || !here || now === told) return;
  told = now;
  const what = { type: "contexto", context: here };
  // De uno en uno: el último que se manda es el último que llega.
  queue = queue.then(() => say(what));
}
export function tell(what: Context) {
  here = { ...what, titulo: what.titulo.trim().slice(0, 200) || "Megu" };
  pass();
}
const again = () => {
  told = "";
  pass();
};
export const kept = () =>
  Object.fromEntries(
    Object.entries({ ...localStorage }).filter(([k]) =>
      k.startsWith("arcade-"),
    ),
  ) as Record<string, string>;

// Un juego elegido en la guía no espera en pausa.
function chosen(hash: string): Place {
  const [, slug, game, file] = hash.split("/"),
    rom = file && decodeURIComponent(file);
  if (game) hurry(rom ? game + "/" + rom : game);
  return slug === "arcade" ? { page: "Arcade", game, rom } : {};
}

// Empieza o termina un juego nativo. El estante lo espera.
function native(on: boolean) {
  rest(on);
  window.dispatchEvent(new CustomEvent("megu-native", { detail: on }));
}

// Se escucha solo en la consola. Los pasos de la guía llegan como sucesos de la página.
export function useShell(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const ear = new EventSource(own);
    ear.onmessage = (e) => {
      const what = JSON.parse(e.data);
      if (what.type === "shell") {
        shellIs(what.on);
        line = true;
        again();
      } else if (what.type === "nativo") {
        // Hay un juego delante: esta página no debe moverse con sus botones.
        native(what.on);
      } else if (what.type === "preparando") {
        window.dispatchEvent(new Event("megu-preparing"));
      } else if (what.type === "ajustes") {
        for (const [k, v] of Object.entries(what.store as object))
          if (k.startsWith("arcade-")) localStorage.setItem(k, String(v));
        reload();
      } else if (what.type === "copia") {
        void say({ type: "copia", store: kept() });
      } else if (what.type === "guia") {
        window.dispatchEvent(new Event("megu-wake"));
        window.dispatchEvent(new Event("megu-guide"));
        // A medio camino entre dos pantallas no se abre, pero Megu sigue ahí.
        setTimeout(() => up || void say({ type: "ocupada" }), 400);
      } else if (what.type === "larga") {
        window.dispatchEvent(new Event("megu-hold", { cancelable: true }));
      } else if (what.type === "ir" && !up) {
        // Viene de un juego nativo: aquí la guía no estaba abierta.
        navigate(chosen(what.hash));
      } else
        window.dispatchEvent(new CustomEvent("megu-wish", { detail: what }));
    };
    ear.onerror = () => {
      line = false;
      native(false);
      shellIs(false);
    };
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
      ear.close();
      line = false;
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
  ran,
  close,
  swap,
  enter,
  act,
}: {
  shown?: string;
  at?: string;
  // La guía ha detenido la partida: antes estaba en marcha.
  ran?: boolean;
  close: (go?: boolean) => void;
  swap?: (id: string) => void;
  // Desde el anime: entrar al arcade.
  enter?: (place?: Place) => void;
  // Hace una de las acciones que se han contado. Si no puede, dice por qué.
  act?: (id: string) => Promise<string | undefined>;
}) {
  const { d } = useApp(),
    live = useRef({ close, swap, enter, act });
  live.current = { close, swap, enter, act };
  useEffect(() => {
    up = true;
    const s = shown ? session() : undefined,
      photo: Photo = {
        shown,
        at,
        anime: !!enter,
        live: !!s?.live,
        playing: !!ran,
        store: kept(),
        book: d.p.arcade,
      };
    // Si Shell la dio por muda, después de contestar vuelve a contar qué hay.
    // Va detrás de lo último que se ha contado: así se abre ya con el avance y sus acciones.
    queue = queue.then(() => say({ type: "abrir", photo }));
    void queue.then(again);
    const heard = (e: Event) => {
      const w = (e as CustomEvent<Wish>).detail,
        now = live.current;
      if (w.type === "cerrar") now.close(w.go);
      else if (w.type === "cambiar") now.swap?.(w.id);
      else if (w.type === "entrar") now.enter?.();
      else if (w.type === "ir") {
        const place = chosen(w.hash);
        if (now.enter) return now.enter(place);
        now.close(false);
        navigate(place);
      } else if (w.type === "suceso") {
        now.close(false);
        window.dispatchEvent(new Event(w.name));
      } else if (w.type === "reiniciar") {
        now.close(false);
        session()?.restart();
      } else if (w.type === "accion")
        void (async () => {
          const error = now.act
            ? await now.act(w.id).catch(() => "No se pudo abrir")
            : "Eso ya no está disponible";
          void say({ type: "hecho", n: w.n, ok: !error, error, store: kept() });
        })();
      else if (w.type === "guardar" || w.type === "olvidar")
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
      up = false;
      void say({ type: "fuera" });
    };
  }, []);
  return null;
}

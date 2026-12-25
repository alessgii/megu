// Lo que Megu Shell dibuja por encima de todo: el mismo menú guía del arcade y los avisos.
// Aquí no hay partida ni ajustes propios: se copian de la página al abrir y se le devuelven.
import "@fontsource-variable/manrope";
import "@fontsource/anton/latin.css";
import "@fontsource/dm-serif-display/latin-400.css";
import "@fontsource/exo-2/latin-600-italic.css";
import "@fontsource/exo-2/latin-800-italic.css";
import "@fontsource/fredoka/latin-600.css";
import "@fontsource/fredoka/latin-700.css";
import "@fontsource/press-start-2p/latin-400.css";
import "@fontsource/righteous/latin-400.css";
import "@fontsource/vt323/latin-400.css";
import "./style.css";
// Las portadas de Recientes y la vista previa del arranque usan los estilos del arcade.
import "./arcade/arcade.css";
import "./arcade/stand.css";
import "./arcade/row.css";
import "./arcade/covers.css";
import "./encima.css";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { SkipForward, Volume2, VolumeX } from "lucide-react";
import { Context, type App } from "./app";
import { PadNews } from "./arcade/door";
import Guide from "./arcade/guide";
import { refreshRoms } from "./arcade/consolas";
import { reload } from "./arcade/kit";
import type { Photo, Wish } from "./arcade/shell";
import { useSession } from "./arcade/session";

// Lo que Shell sabe hacer: enseñar la ventana, quedarse con el mando y devolverlo todo.
const shell = (what: object) =>
  (window as any).webkit?.messageHandlers?.megu?.postMessage(
    JSON.stringify(what),
  );
const post = async (what: object) => {
  const r = await fetch("/shell/encima", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(what),
  });
  return r.ok && ((await r.json()).heard as boolean);
};
const wish = (w: Wish) => void post(w).catch(() => {});

// Los mandos los lee Shell, siempre en el orden estándar.
// Quién juega lo sabe la página: aquí solo se enseña lo que ella cuenta.
let told = false;
window.addEventListener(
  "megu-pad",
  (e) => told || e.stopImmediatePropagation(),
  true,
);
let pads: { index: number; buttons: number[]; axes: number[] }[] = [];
navigator.getGamepads = () =>
  pads.map((p) => ({
    id: "Megu Shell",
    index: p.index,
    connected: true,
    mapping: "standard",
    axes: p.axes,
    timestamp: performance.now(),
    buttons: Array.from({ length: 17 }, (_, i) => ({
      pressed: p.buttons.includes(i),
      touched: false,
      value: +p.buttons.includes(i),
    })),
  })) as any;

// La guía cambia los ajustes de siempre; lo que cambie vuelve a la página.
let known = "";
const store = () =>
  Object.fromEntries(
    Object.entries({ ...localStorage }).filter(([k]) =>
      k.startsWith("arcade-"),
    ),
  ) as Record<string, string>;
function take(all: Record<string, string>) {
  for (const k of Object.keys(store()))
    if (!(k in all)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v);
  known = JSON.stringify(store());
  reload();
}
window.addEventListener("megu-setting", () => {
  const now = store();
  if (!known || JSON.stringify(now) === known) return;
  known = JSON.stringify(now);
  wish({ type: "ajustes", store: now });
});

// Guardar lo hace la página, que tiene la partida; aquí se espera su respuesta.
const waiting = new Map<number, (ok: boolean) => void>();
history.replaceState(null, "", "#/encima");
let turn = 0;
const request = (type: "guardar" | "olvidar") =>
  new Promise<void>((done, fail) => {
    const n = ++turn,
      late = setTimeout(() => end(false), 15000),
      end = (ok: boolean) => {
        clearTimeout(late);
        waiting.delete(n);
        if (ok) done();
        else fail(new Error("No se guardó"));
      };
    waiting.set(n, end);
    wish({ type, n });
  });

function Menu({
  photo,
  app,
  padded,
  close,
}: Open & { close: (w?: Wish) => void }) {
  const left = useRef(close);
  left.current = close;
  useSession({
    live: photo.live,
    playing: photo.playing,
    resume: () => {},
    restart: () => left.current({ type: "reiniciar" }),
    save: () => (photo.shown && !app ? request("guardar") : Promise.resolve()),
    drop: () => request("olvidar"),
  });
  useEffect(() => {
    // La guía cambia de sitio como siempre: escribiendo la dirección. Aquí se le pasa a la página.
    const push = history.pushState.bind(history);
    history.pushState = (_, __, url) =>
      left.current({ type: "ir", hash: String(url) });
    const off = () => left.current({ type: "suceso", name: "megu-off" }),
      learn = () => left.current({ type: "suceso", name: "megu-learn" }),
      ring = () => left.current({ type: "cerrar" });
    window.addEventListener("megu-off", off);
    window.addEventListener("megu-learn", learn);
    window.addEventListener("megu-guide", ring);
    return () => {
      history.pushState = push;
      window.removeEventListener("megu-off", off);
      window.removeEventListener("megu-learn", learn);
      window.removeEventListener("megu-guide", ring);
    };
  }, []);
  return (
    <Guide
      shown={photo.shown}
      at={photo.at}
      active
      place={{
        padded,
        ...(app
          ? { title: app, quit: () => shell({ type: "cerrar-app" }) }
          : photo.anime && {
              title: "Megu anime",
              enter: () => close({ type: "entrar" }),
            }),
      }}
      close={(go) => {
        // Con «false», lo que venga detrás dice qué hacer; si no viene nada, solo se cierra.
        if (go === false)
          setTimeout(() => left.current({ type: "cerrar", go: false }));
        else left.current({ type: "cerrar", go });
      }}
      swap={(id) => left.current({ type: "cambiar", id })}
    />
  );
}

type Open = { photo: Photo; app?: string; padded: boolean; turn: number };
type Sound = { level: number; muted: boolean };
const blank: Photo = {
  shown: "",
  at: "",
  anime: true,
  live: false,
  playing: false,
  store: {},
  book: undefined,
};
function Over() {
  const [open, set] = useState<Open>(),
    [sound, hear] = useState<Sound & { turn: number }>(),
    [next, tell] = useState(""),
    now = useRef<Open>(undefined),
    asked = useRef(0),
    rung = useRef(0),
    over = useRef<string>(undefined);
  now.current = open;
  const show = (o: Omit<Open, "turn" | "padded">) => {
    clearTimeout(asked.current);
    if (now.current) return;
    if (Object.keys(o.photo.store).length) take(o.photo.store);
    void refreshRoms();
    if ((window as any).webkit) document.documentElement.dataset.hold = "";
    now.current = {
      ...o,
      padded: performance.now() - rung.current < 2000,
      turn: ++turn,
    };
    set(now.current);
  };
  useEffect(() => {
    if (!open) return;
    // Cuando ya está dibujada, Shell enseña la ventana y se queda con el mando.
    shell({ type: "abierta" });
    const beat = setInterval(() => shell({ type: "vivo" }), 1000);
    return () => clearInterval(beat);
  }, [open?.turn]);
  useEffect(() => {
    // La llama Shell al pulsar la guía. «app» es el programa nativo que haya delante.
    (window as any).guia = (app?: string) => {
      if (now.current) return window.dispatchEvent(new Event("megu-guide"));
      // Aún se está devolviendo el mando de la vez anterior.
      if ((window as any).suelto) return;
      rung.current = performance.now();
      clearTimeout(asked.current);
      over.current = app;
      // Si la página no contesta, la guía sale igual: sirve para el sonido y para salir.
      asked.current = window.setTimeout(
        () => show({ photo: { ...blank, anime: !app }, app }),
        app ? 400 : 900,
      );
      void post({ type: app ? "copia" : "guia" }).catch(() => {});
    };
    // La ventana acaba de salir, aún transparente: guarda el último dibujo de la otra vez.
    // Se pinta uno nuevo, se enseña, y solo entonces empieza la animación.
    (window as any).pintar = () =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          shell({ type: "pintada" });
          delete document.documentElement.dataset.hold;
        }),
      );
    (window as any).mandos = (all: typeof pads) => (pads = all);
    const line = new EventSource("/shell/encima");
    line.onmessage = (e) => {
      const what = JSON.parse(e.data);
      if (what.type === "abrir") show({ photo: what.photo });
      else if (what.type === "copia") {
        // Los ajustes son los de siempre, aunque lo de debajo no sea Megu.
        const { ["arcade-recent"]: _, ...store } = what.store;
        if (over.current)
          show({ photo: { ...blank, anime: false, store }, app: over.current });
      } else if (what.type === "fuera") {
        // La página se fue a otra cosa por su cuenta.
        if (now.current && !now.current.app) shut();
      } else if (what.type === "hecho") {
        if (now.current) take(what.store);
        waiting.get(what.n)?.(what.ok);
      } else if (what.type === "aviso" && !now.current) {
        if (what.sound) hear({ ...what.sound, turn: ++turn });
        else if (what.next) {
          hear(undefined);
          tell(what.next);
        } else {
          hear(undefined);
          told = true;
          window.dispatchEvent(
            new CustomEvent("megu-pad", { detail: what.pad }),
          );
          told = false;
        }
        shell({ type: "aviso" });
      }
    };
    shell({ type: "lista" });
    return () => line.close();
  }, []);
  useEffect(() => {
    if (!sound) return;
    const t = setTimeout(() => hear(undefined), 1800);
    return () => clearTimeout(t);
  }, [sound]);
  useEffect(() => {
    if (!next) return;
    const t = setTimeout(() => tell(""), 3600);
    return () => clearTimeout(t);
  }, [next]);
  const shut = (w?: Wish) => {
    if (!now.current) return;
    const { app } = now.current;
    now.current = undefined;
    set(undefined);
    // Primero se suelta el mando y después sigue el juego: así no le llega el botón que cerró.
    (window as any).suelto = () => {
      (window as any).suelto = undefined;
      if (w && !app) wish(w);
    };
    if (!(window as any).webkit) return (window as any).suelto();
    shell({ type: "cerrada" });
  };
  const book = open?.photo.book;
  return (
    <Context
      value={
        {
          d: { p: { arcade: book } },
          items: {},
          post: async () => false,
        } as unknown as App
      }
    >
      {open && <Menu key={open.turn} {...open} close={shut} />}
      <PadNews />
      {next && !sound && (
        <p className="sound-news next" role="status">
          <SkipForward />
          <span>
            <small>Siguiente episodio</small>
            {next}
          </span>
        </p>
      )}
      {sound && (
        <p className="sound-news" role="status" key="sound">
          {sound.muted ? <VolumeX /> : <Volume2 />}
          <i style={{ "--v": (sound.muted ? 0 : sound.level) + "%" } as any} />
          <b>{sound.muted ? "Mudo" : sound.level}</b>
        </p>
      )}
    </Context>
  );
}
createRoot(document.getElementById("root")!).render(<Over />);

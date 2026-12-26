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
import "../styles/style.css";
// Las portadas de Recientes y la vista previa del arranque usan los estilos del arcade.
import "../arcade/arcade.css";
import "../arcade/stand.css";
import "../arcade/row.css";
import "../arcade/covers.css";
import "./kiosko-overlay.css";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { SkipForward, Volume2, VolumeX } from "lucide-react";
import { Context, type App } from "../shared/app";
import { PadNews } from "../arcade/door";
import Guide from "../arcade/guide";
import { refreshRoms } from "../arcade/sistemas-arcade";
import { reload } from "../arcade/kit";
import type { Photo, Wish } from "../arcade/shell";
import type { Context as Here } from "./kiosko-shell";
import { useSession } from "../arcade/session";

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

// Lo que hace la página, que es quien tiene la partida o el episodio; aquí se espera su respuesta.
const waiting = new Map<number, (error?: string) => void>();
history.replaceState(null, "", "#/encima");
let turn = 0;
const request = (
  what: { type: "guardar" | "olvidar" } | { type: "accion"; id: string },
  patience = 15000,
) =>
  new Promise<void>((done, fail) => {
    const n = ++turn,
      late = setTimeout(() => end("Megu no responde"), patience),
      end = (error?: string) => {
        clearTimeout(late);
        waiting.delete(n);
        if (error) fail(new Error(error));
        else done();
      };
    waiting.set(n, end);
    void post({ ...what, n }).then(
      (heard) => heard || end("Eso ya no está disponible"),
      () => end("Megu no responde"),
    );
  });

// Lo que Shell sabe del juego nativo que tiene abierto.
type Native = {
  titulo: string;
  minutos: number;
  acciones: { id: string; texto: string }[];
  aviso: string;
  // Lo dejó en pausa quien juega.
  pausado: boolean;
};
// Al juego nativo le habla Shell, no la página.
const engine = (id: string) =>
  new Promise<void>((done, fail) => {
    const n = ++turn,
      late = setTimeout(() => end("El juego no contesta"), 12000),
      end = (error?: string) => {
        clearTimeout(late);
        waiting.delete(n);
        if (error) fail(new Error(error));
        else done();
      };
    waiting.set(n, end);
    shell({ type: "motor", id, n });
  });
(window as any).hecho = (n: number, error: string) =>
  waiting.get(n)?.(error || undefined);

function Menu({
  photo,
  app,
  native,
  lost,
  here,
  padded,
  close,
}: Open & {
  here?: Partial<Here>;
  close: (w?: Wish) => void;
}) {
  const left = useRef(close);
  left.current = close;
  useSession({
    live: photo.live,
    playing: photo.playing,
    resume: () => {},
    restart: () => left.current({ type: "reiniciar" }),
    save: () =>
      native
        ? native.acciones.some((a) => a.id === "guardar")
          ? engine("guardar")
          : Promise.resolve()
        : photo.shown && !app
          ? request({ type: "guardar" })
          : Promise.resolve(),
    drop: () => request({ type: "olvidar" }),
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
      ran={photo.playing}
      place={{
        padded,
        // Lo que no se sabe no se inventa.
        title: app || lost || here?.titulo || "Megu",
        ...(app
          ? native
            ? {
                note:
                  native.aviso ||
                  (!native.pausado
                    ? "Llevas " + spent(native.minutos)
                    : "En pausa" +
                      (native.minutos ? " · " + spent(native.minutos) : "")),
                halted: native.pausado,
                image: here?.imagen,
                resume: "Seguir jugando",
                other: true,
                id: (here as { id?: string })?.id,
                actions: native.acciones,
                act: engine,
                quit: () => void engine("cerrar"),
              }
            : {
                note: "",
                other: true,
                quit: () => shell({ type: "cerrar-app" }),
              }
          : lost
            ? { note: "", other: true }
            : {
                image: here?.imagen,
                ...(photo.anime && {
                  note: here?.detalle || "Megu anime",
                  resume: here?.detalle ? "Seguir viendo" : "Seguir",
                  other: true,
                  enter: () => close({ type: "entrar" }),
                  at: here?.posicion,
                  of: here?.duracion,
                  actions: here?.acciones,
                  recents: here?.recientes,
                  // Buscar una fuente puede llevar un rato.
                  act: (id: string) => request({ type: "accion", id }, 60000),
                }),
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

const spent = (n: number) =>
  n < 1
    ? "menos de un minuto"
    : n < 60
      ? n + " min"
      : Math.floor(n / 60) + " h " + (n % 60) + " min";
type Open = {
  photo: Photo;
  app?: string;
  native?: Native;
  // Por qué no se sabe qué hay debajo.
  lost?: string;
  padded: boolean;
  turn: number;
};
const closed = "Megu no está abierto",
  mute = "Megu no responde";
type Sound = { level: number; muted: boolean };
const blank: Photo = {
  shown: "",
  at: "",
  anime: false,
  live: false,
  playing: false,
  store: {},
  book: undefined,
};
function Over() {
  const [open, set] = useState<Open>(),
    [sound, hear] = useState<Sound & { turn: number }>(),
    [next, tell] = useState(""),
    // Lo que cuenta la página de esta pantalla, siempre lo último.
    [here, place] = useState<Here>(),
    now = useRef<Open>(undefined),
    asked = useRef(0),
    rung = useRef(0),
    over = useRef<string>(undefined),
    game = useRef<Native>(undefined);
  now.current = open;
  const show = (o: Omit<Open, "turn" | "padded">) => {
    clearTimeout(asked.current);
    // La página ha tardado, pero ha contestado.
    const late = now.current?.lost && !o.lost && !o.app;
    if (now.current && !late) return;
    if (Object.keys(o.photo.store).length) take(o.photo.store);
    void refreshRoms();
    now.current = {
      ...o,
      padded: late
        ? now.current!.padded
        : performance.now() - rung.current < 2000,
      turn: ++turn,
    };
    set(now.current);
  };
  // La página de debajo se ha ido o no contesta: la guía deja de hablar de ella.
  const lose = (why: string) => {
    place(undefined);
    for (const end of [...waiting.values()]) end(why);
    const o = now.current;
    if (!o || o.app || o.lost === why) return;
    now.current = { ...o, photo: blank, lost: why };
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
    (window as any).adios = () => {
      // El juego nativo ya no está: la guía no sigue hablando de él.
      game.current = undefined;
      // Quien lo cerró desde la guía puede querer ir a otro sitio: va antes.
      const o = now.current;
      if (o?.native) setTimeout(() => now.current === o && shut());
    };
    (window as any).guia = (app?: string, native?: Native) => {
      if (now.current) return window.dispatchEvent(new Event("megu-guide"));
      // Aún se está devolviendo el mando de la vez anterior.
      if ((window as any).suelto) return;
      rung.current = performance.now();
      clearTimeout(asked.current);
      over.current = app;
      game.current = native;
      // Si la página no contesta, la guía sale igual: sirve para el sonido y para salir.
      asked.current = window.setTimeout(
        () => {
          show({ photo: blank, app, native, ...(!app && { lost: mute }) });
          if (!app) void post({ type: "callada" }).catch(() => {});
        },
        app ? 400 : 900,
      );
      void post({ type: app ? "copia" : "guia" }).then(
        (heard) => heard || app || show({ photo: blank, lost: closed }),
        () => app || show({ photo: blank, lost: mute }),
      );
    };
    // Se ha mantenido la guía en el anime. La pregunta la hace la página.
    (window as any).larga = () => now.current || wish({ type: "larga" });
    (window as any).mandos = (all: typeof pads) => (pads = all);
    const line = new EventSource("/shell/encima");
    line.onmessage = (e) => {
      const what = JSON.parse(e.data);
      if (what.type === "contexto") {
        if (what.context) {
          place(what.context);
          // Ha vuelto con la guía abierta: se le pregunta otra vez qué hay.
          if (now.current?.lost) void post({ type: "guia" }).catch(() => {});
        } else lose(what.open ? mute : closed);
      } else if (what.type === "abrir") show({ photo: what.photo });
      else if (what.type === "ocupada") clearTimeout(asked.current);
      else if (what.type === "copia") {
        // Los ajustes son los de siempre, aunque lo de debajo no sea Megu.
        // De un programa ajeno no se salta a un juego; de un juego nativo, sí.
        const { ["arcade-recent"]: played, ...store } = what.store;
        if (game.current && played) store["arcade-recent"] = played;
        const o = now.current;
        // La página contestó tarde y la guía ya está puesta: se completa sin moverla.
        if (o?.app && o.app === over.current) {
          if (Object.keys(store).length) take(store);
          set((now.current = { ...o, photo: { ...o.photo, store } }));
        } else if (over.current)
          show({
            photo: { ...blank, store },
            app: over.current,
            native: game.current,
          });
      } else if (what.type === "fuera") {
        // La página se fue a otra cosa por su cuenta.
        if (now.current && !now.current.app) shut();
      } else if (what.type === "hecho") {
        if (now.current) take(what.store);
        waiting.get(what.n)?.(
          what.ok ? undefined : what.error || "No se pudo hacer",
        );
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
    line.onerror = () => lose(mute);
    // De un mando que entra a mitad de un juego nativo solo sabe Shell.
    // Mientras el juego se abre otra vez, un fondo negro tapa lo que hay detrás.
    (window as any).mando = (detail: object, hide = false) => {
      document.body.classList.toggle("curtain", hide);
      if (now.current) return;
      hear(undefined);
      told = true;
      window.dispatchEvent(new CustomEvent("megu-pad", { detail }));
      told = false;
      shell({ type: "aviso" });
      // Con la ventana escondida no hay cuadros: llegan cuando ya se ve.
      if (hide)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => shell({ type: "tapado" })),
        );
    };
    shell({ type: "lista" });
    return () => line.close();
  }, []);
  // En el anime, Shell espera a que se suelte la guía por si se mantiene.
  const anime = here?.app === "anime";
  useEffect(() => void shell({ type: "anime", on: anime }), [anime]);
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
    const { app, native } = now.current;
    now.current = undefined;
    set(undefined);
    // Primero se suelta el mando y después sigue el juego: así no le llega el botón que cerró.
    (window as any).suelto = () => {
      (window as any).suelto = undefined;
      // Desde un juego nativo solo se va a otro sitio cuando ya se ha cerrado.
      if (w && (!app || (native && w.type === "ir"))) wish(w);
    };
    if (!(window as any).webkit) return (window as any).suelto();
    // Al esconderse, la ventana guarda su último dibujo y lo enseña al volver.
    // Antes se vacía; si el motor no pinta, se cierra igual.
    let done = false;
    const gone = () => {
      if (done) return;
      done = true;
      shell({ type: "cerrada" });
    };
    requestAnimationFrame(() => requestAnimationFrame(gone));
    setTimeout(gone, 120);
  };
  const book = open?.photo.book;
  return (
    <Context
      value={
        {
          // Shell solo dibuja en la consola.
          d: { p: { arcade: book }, kiosk: "real" },
          items: {},
          post: async () => false,
        } as unknown as App
      }
    >
      {open && <Menu key={open.turn} {...open} here={here} close={shut} />}
      {!open && <PadNews />}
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

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../shared/app";
import { navigate } from "../shared/route";
import { boot } from "./boot";
import { fade, fly } from "./camera";
import {
  coverConsole,
  gamesOf,
  refreshRoms,
  shell,
  systems,
  titleOf,
  useRoms,
  type System,
} from "./sistemas-arcade";
import { levels as rivals } from "./engine";
import { amount, calm, light, remember, seconds, useRecords } from "./kit";
import Learn from "./learn";
import { levels } from "./mines";
import { doubtful, first } from "./pads";
import { isNative, launch } from "./native";
import { note, place, trace } from "./position";
import { coverSnake } from "./play-snake";
import { coverTetris } from "./play-tetris";
import { PowerAsk } from "./power";
import { recent } from "./session";
import Sheet, { add, allowed, howto, pointless } from "./sheet";
import { mountStand, type Shelf, type Some } from "./stand";

// De arriba abajo: las consolas y, al final, los clásicos.
const order: System[] = ["neo", "ps1", "n64", "advance", "super"];

function useScenes(): Some[] {
  const { book, best } = useRecords();
  useRoms();
  const crawl = Math.max(
      0,
      ...Object.keys(book.best)
        .filter((k) => k.startsWith("snake"))
        .map((k) => book.best[k]),
    ),
    fastest = (["hard", "medium", "easy"] as const).find(
      (l) => best("mines-" + l) !== undefined,
    ),
    classic = best("tetris-classic"),
    blocks = best("tetris"),
    old =
      !!classic &&
      (!blocks || (remember("tetris-mode") ?? "classic") === "classic"),
    lines = best("sprint-40"),
    beaten = best("chess"),
    saved = book.chess;
  const move = saved
    ? Math.floor(saved.moves.split(" ").filter(Boolean).length / 2) + 1
    : undefined;
  // El tablero de la portada es el de la partida guardada, visto desde tu lado.
  const plies = saved?.moves.split(" ").filter(Boolean) || [],
    black = plies.length % 2 === 1,
    flipped =
      saved?.rival === "friend"
        ? black && remember("chess-follow") !== "off"
        : saved?.side === "b",
    last = plies.at(-1);
  const men = trace(plies).map((m) => {
    const [x, y] = place(m.at, flipped);
    return { x, y, src: `/chess/${m.color}${m.type}.svg` };
  });
  const own: Some[] = [
    {
      id: "tetris",
      record: old ? classic : blocks,
      info: old
        ? "Récord clásico " + amount(classic)
        : blocks
          ? "Récord " + amount(blocks)
          : lines
            ? "40 líneas en " + seconds(lines)
            : "Sin estrenar",
    },
    {
      id: "snake",
      record: crawl || undefined,
      info: crawl ? "Récord " + amount(crawl) : "Sin estrenar",
    },
    {
      id: "buscaminas",
      info: fastest
        ? levels[fastest].name + " en " + seconds(best("mines-" + fastest)!)
        : "Sin estrenar",
    },
    {
      id: "ajedrez",
      men,
      last: last
        ? [last.slice(2, 4), last.slice(0, 2)].map((s) => place(s, flipped))
        : [],
      flipped,
      skin: remember("chess-skin") || undefined,
      turn:
        saved && saved.rival !== "friend"
          ? "TE TOCA"
          : black
            ? "VAN NEGRAS"
            : "VAN BLANCAS",
      played: last && note(plies),
      foe: saved?.rival === "friend" ? "DOS PERSONAS" : "STOCKFISH",
      info: saved
        ? (saved.rival === "friend"
            ? "Dos personas"
            : "Contra " +
              (rivals[saved.level - 1]?.name || "Stockfish a medida")) +
          ", jugada " +
          move
        : beaten
          ? "Mayor nivel vencido: " + (rivals[beaten - 1]?.name || "—")
          : "Ningún nivel vencido aún",
      action: saved ? "Seguir" : "Jugar",
    },
  ];
  return [
    ...order.map((id) => {
      const it = systems[id];
      return {
        id,
        name: it.name,
        w: it.w,
        h: it.h,
        size: it.size,
        screen: it.hole,
        device: () => shell(id),
        games: gamesOf(id),
        info: isNative(id)
          ? howto(id)
          : "Pon tus juegos " + it.kinds.toLowerCase().replaceAll(" ", ", "),
      };
    }),
    ...own,
  ];
}

// La consola que se veía al salir, para volver a ella mientras no se recargue Megu.
let seen = "";

export default function ShelfPage({
  game,
  at,
  active,
  room,
  change,
  guided,
  wanted,
  took,
}: {
  // El juego abierto y la consola en la que está la dirección.
  game: string;
  at: string;
  active: boolean;
  room: React.RefObject<HTMLDivElement | null>;
  // El juego que hay montado, y si la cámara está entrando o saliendo de él.
  change: (shown: string, flight: "" | "in" | "out") => void;
  // El menú guía está abierto: el estante no atiende a nada.
  guided: boolean;
  // Un juego nativo que se ha pedido desde otro sitio, y cómo decir que ya se atiende.
  wanted: string;
  took: () => void;
}) {
  const { kiosk } = useApp().d,
    scenes = useScenes(),
    { best } = useRecords(),
    shelf = useRef<Shelf>(undefined),
    // Con la animación, un episodio o el protector delante no atiende teclas ni mando.
    state = useRef({
      active,
      open: !!game,
      idle: false,
      shown: game,
      flying: false,
    }),
    [sheet, open] = useState<{ system: System; file?: string }>(),
    [learning, teach] = useState(false),
    [asking, ask] = useState(false),
    [notice, tell] = useState(""),
    [over, hover] = useState(false),
    input = useRef<HTMLInputElement>(null),
    intro = useRef<{ skip: () => void }>(undefined),
    now = useRef({ game, best, change });
  const power = useRef(false),
    shut = () => {
      if (!power.current) return;
      power.current = false;
      shelf.current?.off();
    };
  state.current.active = active;
  now.current = { game, best, change };
  const settle = () => {
    const { active, open, idle, shown, flying } = state.current;
    if (flying) return;
    if (active && open && !idle && !shown) shelf.current?.show();
    else shelf.current?.hide();
  };
  // Lo que se ve en cada pantalla lo dibuja el propio juego.
  const refresh = () => {
    shelf.current?.update("tetris", { glass: coverTetris(now.current.best) });
    shelf.current?.update("snake", { glass: coverSnake(now.current.best) });
    for (const id of Object.keys(systems) as System[])
      shelf.current?.update(id, { glass: coverConsole(id) });
  };
  // Los juegos nativos se abren encima de Megu. El estante espera quieto, con ese juego elegido.
  const away = useRef(false);
  async function send(system: System, file: string, fresh = false) {
    if (away.current) return;
    away.current = true;
    const made = shelf.current!;
    made.place(system, file);
    const title = titleOf({ system, file }),
      // La primera vez hay que sacar los datos del cartucho.
      slow = () =>
        tell("Abriendo " + title + " por primera vez: tarda unos minutos…");
    tell("Abriendo " + title + "…");
    window.addEventListener("megu-preparing", slow);
    const error = await launch(system + "/" + file, fresh);
    window.removeEventListener("megu-preparing", slow);
    if (!error) return tell("");
    tell(error);
    back();
  }
  const back = () => {
    if (!away.current) return;
    away.current = false;
    void refreshRoms();
    if (state.current.active && !state.current.idle) shelf.current?.settle();
  };
  useEffect(() => {
    const heard = (e: Event) => (e as CustomEvent<boolean>).detail || back();
    window.addEventListener("megu-native", heard);
    return () => window.removeEventListener("megu-native", heard);
  }, []);
  useEffect(() => {
    if (!wanted || !active) return;
    // Primero se termina de salir del juego que hubiera.
    const t = setInterval(() => {
      const s = state.current;
      if (!s.open) return intro.current?.skip();
      if (s.shown || s.flying || now.current.game) return;
      clearInterval(t);
      took();
      const [system, file] = split(wanted);
      void send(system as System, file!);
    }, 60);
    return () => clearInterval(t);
  }, [wanted, active]);
  // La cámara sigue a la dirección: sirve igual para los botones, el mando y «atrás» del navegador.
  async function travel() {
    const s = state.current;
    if (s.flying || now.current.game === s.shown) return;
    const to = now.current.game,
      made = shelf.current!;
    s.flying = true;
    try {
      if (to && !s.shown) {
        now.current.change(to, "in");
        const current = () => shelf.current === made && now.current.game === to;
        const stage = await waitFor(room, "[data-screen][data-ready]", current);
        if (shelf.current !== made) return;
        if (!current()) {
          // La ruta ya pidió otro destino mientras se cargaba el juego.
          now.current.change("", "");
        } else {
          const e = stage?.closest<HTMLElement>(".room");
          if (e && s.open && s.active && !calm())
            await (light() ? fade(e, false) : fly(made, e, false));
          if (shelf.current !== made) return;
          s.shown = to;
          now.current.change(to, "");
        }
      } else if (s.shown) {
        const e = room.current?.querySelector<HTMLElement>(".room");
        // La pantalla provisional de Suspense no tiene una superficie desde la que volver.
        if (
          !to &&
          e?.querySelector("[data-screen][data-ready]") &&
          s.active &&
          !s.idle &&
          !calm()
        ) {
          now.current.change(s.shown, "out");
          refresh();
          made.place(...split(s.shown));
          await saved(e);
          // Un cuadro para que el juego enseñe su menú, que es lo que hay en la portada.
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          await (light() ? fade(e, true) : fly(made, e, true));
          s.shown = "";
          now.current.change("", "");
          s.flying = false;
          if (s.active && !s.idle) {
            made.settle();
            return shut();
          }
        } else {
          // De un juego a otro, el que se deja también se detiene y se guarda.
          if (to && e && s.active) {
            now.current.change(s.shown, "out");
            await saved(e);
          }
          refresh();
          s.shown = to;
          now.current.change(to, "");
        }
      }
    } finally {
      s.flying = false;
    }
    settle();
    if (!s.shown && now.current.game === s.shown) shut();
    void travel();
  }
  useEffect(() => {
    let gone = false,
      leaving = false;
    // Se abre por donde se dejó o, la primera vez, por lo último a lo que se jugó.
    const before = [seen, ...recent().map((r) => split(r.id)[0])].filter(
        Boolean,
      ),
      made = mountStand({
        scenes,
        start: at || before[0],
        classic: before.find((id) => !(id in systems)),
        onPlay(id, rom) {
          if (gone) return;
          if (isNative(id)) return void send(id as System, rom!);
          navigate({ page: "Arcade", game: id, rom });
        },
        onMore: (id, file) => open({ system: id as System, file }),
        onAdd: (id) => (isNative(id) ? tell(howto(id)) : browse()),
        onAsk: kiosk && (() => !gone && ask(true)),
        onExit() {
          if (gone) return;
          leaving = true;
          navigate({});
        },
      });
    shelf.current = made;
    refresh();
    if (!game)
      intro.current = boot(made, () => {
        if (gone) return;
        state.current.open = true;
        settle();
      });
    const sleep = () => {
        state.current.idle = true;
        settle();
      },
      wake = () => {
        state.current.idle = false;
        settle();
      };
    window.addEventListener("megu-idle", sleep);
    window.addEventListener("megu-awake", wake);
    return () => {
      gone = true;
      seen = made.el.dataset.scene || "";
      shelf.current = undefined;
      intro.current?.skip();
      window.removeEventListener("megu-idle", sleep);
      window.removeEventListener("megu-awake", wake);
      // Al apagar, la pantalla termina de desvanecerse sobre el inicio.
      if (leaving) setTimeout(made.destroy, 600);
      else made.destroy();
    };
  }, []);
  useEffect(() => {
    // Un episodio mandado desde el control no espera a la animación.
    if (!active) intro.current?.skip();
    if (state.current.open) settle();
  }, [active]);
  useEffect(() => void travel(), [game]);
  useEffect(() => {
    if (at && !game) shelf.current?.go(at);
  }, [at]);
  useEffect(() => {
    if (!guided) return;
    open(undefined);
    ask(false);
    intro.current?.skip();
  }, [guided]);
  useEffect(
    () => shelf.current?.hush(!!sheet || learning || asking || guided),
    [sheet, learning, asking, guided],
  );
  // Desde el menú guía: apagar en cuanto la cámara esté en el estante, o enseñar la guía a Megu.
  useEffect(() => {
    const off = () => {
        power.current = true;
        if (!state.current.shown && !state.current.flying) shut();
      },
      lesson = () => teach(true);
    window.addEventListener("megu-off", off);
    window.addEventListener("megu-learn", lesson);
    return () => {
      window.removeEventListener("megu-off", off);
      window.removeEventListener("megu-learn", lesson);
    };
  }, []);
  useEffect(() => {
    if (!active || game) {
      open(undefined);
      teach(false);
      ask(false);
    }
  }, [active, game]);
  // A un mando que quizá no entregue la guía se le ofrece aprenderla, una sola vez.
  useEffect(() => {
    if (!active || game) return;
    const offer = () => {
      const p = first();
      if (!p || !doubtful(p) || remember("guide-asked:" + p.id)) return;
      remember("guide-asked:" + p.id, "1");
      open(undefined);
      teach(true);
    };
    offer();
    window.addEventListener("megu-pad", offer);
    return () => window.removeEventListener("megu-pad", offer);
  }, [active, game]);
  // El aviso se va solo, salvo mientras se copia algo.
  useEffect(() => {
    if (!notice || /^(Copiando|Abriendo)/.test(notice)) return;
    const t = setTimeout(() => tell(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  function browse() {
    if (allowed()) input.current?.click();
    else tell(pointless);
  }
  // Los archivos se pueden soltar en cualquier parte: van a la carpeta de su consola.
  useEffect(() => {
    if (game) return;
    const on = (e: DragEvent) => {
        if (!e.dataTransfer?.types.includes("Files")) return;
        e.preventDefault();
        hover(e.type === "dragover");
        if (e.type === "drop") void add(e.dataTransfer.files, tell);
      },
      names = ["dragover", "dragleave", "drop"] as const;
    for (const n of names) window.addEventListener(n, on);
    return () => {
      for (const n of names) window.removeEventListener(n, on);
    };
  }, [game]);
  const data = JSON.stringify(scenes),
    drawn = useRef(data);
  useEffect(() => {
    if (drawn.current === data) return;
    drawn.current = data;
    for (const g of scenes)
      shelf.current?.update(
        g.id,
        g.id in systems ? { ...g, glass: coverConsole(g.id as System) } : g,
      );
  }, [data]);
  return createPortal(
    <>
      {sheet && (
        <Sheet
          {...sheet}
          close={() => open(undefined)}
          tell={tell}
          browse={() => {
            if (!isNative(sheet.system)) return browse();
            open(undefined);
            tell(howto(sheet.system));
          }}
          fresh={(file) => void send(sheet.system, file, true)}
          learn={() => {
            open(undefined);
            teach(true);
          }}
        />
      )}
      {asking && (
        <PowerAsk
          to="Megu anime"
          stay="Seguir en el arcade"
          close={() => ask(false)}
          go={() => {
            ask(false);
            shelf.current?.off(true);
          }}
        />
      )}
      {learning && (
        <Learn
          close={(ok) => {
            teach(false);
            tell(ok ? "Botón guía guardado" : "Select + Start también la abre");
          }}
        />
      )}
      {(notice || over) && (
        <p className="ma-notice" role="status">
          {over ? "Suelta aquí tus juegos" : notice}
        </p>
      )}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Archivos de juego"
        onChange={(e) => {
          const files = [...(e.target.files || [])];
          e.target.value = "";
          open(undefined);
          void add(files, tell);
        }}
      />
    </>,
    document.body,
  );
}
const split = (shown: string): [string, string?] => {
  const [id, ...file] = shown.split("/");
  return [id, file.join("/") || undefined];
};
// Lo que se estuviera guardando termina antes de soltar el juego.
async function saved(e: Element) {
  await frame();
  for (const until = performance.now() + 6000; performance.now() < until;) {
    await frame();
    if (!e.querySelector("[data-saving]")) return;
  }
}
// Con la pestaña escondida no hay cuadros: no se espera por ellos.
const frame = () =>
  Promise.race([
    new Promise(requestAnimationFrame),
    new Promise((r) => setTimeout(r, 100)),
  ]);
async function waitFor(
  room: React.RefObject<HTMLElement | null>,
  what: string,
  current: () => boolean,
) {
  const until = performance.now() + 5000;
  while (current() && performance.now() < until) {
    const e = room.current?.querySelector<HTMLElement>(what);
    if (e) return e;
    await frame();
  }
}

import React, { useEffect, useRef } from "react";
import { navigate } from "../route";
import { boot } from "./boot";
import { fade, fly } from "./camera";
import {
  coverConsole,
  gamesOf,
  shell,
  systems,
  titleOf,
  useRoms,
  type System,
} from "./consolas";
import { levels as rivals } from "./engine";
import {
  amount,
  calm,
  light,
  remember,
  seconds,
  speaker,
  useRecords,
} from "./kit";
import { mountArcade, type Game, type Shelf } from "./megu-arcade.js";
import { levels } from "./mines";
import { note, place, trace } from "./position";
import { coverSnake } from "./play-snake";
import { coverTetris } from "./play-tetris";

// Al volver de un juego, el estante se abre por él.
let last = "";

function useGames(): Game[] {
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
  return [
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
      move,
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
    ...(Object.keys(systems) as System[]).map((id) => {
      const it = systems[id],
        mine = gamesOf(id),
        paused = mine.filter((r) => r.left).sort((a, b) => b.left - a.left)[0];
      return {
        id,
        name: it.name,
        w: it.w,
        h: it.h,
        size: it.size,
        colors: it.colors,
        screen: it.hole,
        device: () => shell(id),
        info: !mine.length
          ? "Pon tus juegos " + it.kinds.toLowerCase().replaceAll(" ", ", ")
          : paused
            ? "A medias: " + titleOf(paused)
            : mine.length + (mine.length > 1 ? " juegos" : " juego"),
        action: mine.length ? "Elegir" : "Abrir",
      };
    }),
  ];
}

export default function ShelfPage({
  game,
  active,
  room,
  change,
}: {
  game: string;
  active: boolean;
  room: React.RefObject<HTMLDivElement | null>;
  // El juego que hay montado, y si la cámara está entrando o saliendo de él.
  change: (shown: string, flight: "" | "in" | "out") => void;
}) {
  const games = useGames(),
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
    intro = useRef<{ skip: () => void }>(undefined),
    now = useRef({ game, best, change });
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
        const stage = await waitFor(room, "[data-screen][data-ready]");
        const e = stage?.closest<HTMLElement>(".room");
        if (e && s.open && s.active && !calm())
          await (light() ? fade(e, false) : fly(made, e, false));
        s.shown = to;
        now.current.change(to, "");
      } else if (s.shown) {
        const e = room.current?.querySelector<HTMLElement>(".room");
        if (!to && e && s.active && !s.idle && !calm()) {
          now.current.change(s.shown, "out");
          refresh();
          made.place(s.shown);
          // Un cuadro para que el juego enseñe su menú, que es lo que hay en la portada.
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          await (light() ? fade(e, true) : fly(made, e, true));
          s.shown = "";
          now.current.change("", "");
          s.flying = false;
          if (s.active && !s.idle) return made.settle();
        } else {
          refresh();
          last = s.shown;
          s.shown = to;
          now.current.change(to, "");
        }
      }
    } finally {
      s.flying = false;
    }
    settle();
    void travel();
  }
  useEffect(() => {
    let gone = false,
      leaving = false;
    const made = mountArcade({
      games,
      start: game || last,
      sound: () => !!speaker(),
      get audioContext() {
        return speaker();
      },
      onPlay(id) {
        if (gone) return;
        last = id;
        navigate({ page: "Arcade", game: id });
      },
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
  const data = JSON.stringify(games),
    drawn = useRef(data);
  useEffect(() => {
    if (drawn.current === data) return;
    drawn.current = data;
    for (const g of games)
      shelf.current?.update(
        g.id,
        g.id in systems ? { ...g, glass: coverConsole(g.id as System) } : g,
      );
  }, [data]);
  return null;
}
async function waitFor(
  room: React.RefObject<HTMLElement | null>,
  what: string,
) {
  for (const until = performance.now() + 5000; performance.now() < until;) {
    const e = room.current?.querySelector<HTMLElement>(what);
    if (e) return e;
    await new Promise(requestAnimationFrame);
  }
}

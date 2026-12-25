import "@fontsource/press-start-2p/latin-400.css";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Chess, type Move } from "chess.js";
import { useApp } from "../app";
import type { ChessGame } from "../model";
import { Men } from "./board";
import { caps } from "./caps";
import { place, setup, trace } from "./position";
import {
  blunder,
  chance,
  custom,
  Engine,
  label,
  levels,
  type Limit,
  type Score,
} from "./engine";
import { play, useKeys, useRecords, useSetting } from "./kit";
import {
  leave,
  plain,
  portrait,
  Room,
  useGamepad,
  useLook,
  useMenu,
  type Row,
} from "./room";
import { useSession } from "./session";

type Setup = Omit<ChessGame, "moves" | "at">;
const pad = (n: number) => String(n).padStart(2, "0");
export function pgn(
  moves: string[],
  g: Setup,
  player: string,
  end?: { winner: string; why: string },
) {
  const c = replay(moves),
    day = new Date(g.began || Date.now()),
    bot =
      g.level === custom
        ? "Stockfish (a medida)"
        : `Stockfish (${levels[g.level - 1].name})`,
    elo = g.level === custom ? g.elo : levels[g.level - 1].elo,
    friend = g.rival === "friend";
  c.setHeader("Event", friend ? "Dos personas" : "Contra Stockfish");
  c.setHeader("Site", "Megu Arcade");
  c.setHeader(
    "Date",
    [day.getFullYear(), pad(day.getMonth() + 1), pad(day.getDate())].join("."),
  );
  c.setHeader("White", friend ? "Blancas" : g.side === "w" ? player : bot);
  c.setHeader("Black", friend ? "Negras" : g.side === "b" ? player : bot);
  c.setHeader(
    "Result",
    !end
      ? "*"
      : end.winner === "w"
        ? "1-0"
        : end.winner === "b"
          ? "0-1"
          : "1/2-1/2",
  );
  if (!friend && elo)
    c.setHeader(g.side === "w" ? "BlackElo" : "WhiteElo", String(elo));
  if (end) c.setHeader("Termination", end.why);
  return c.pgn();
}
const names: Record<string, string> = {
  p: "peón",
  n: "caballo",
  b: "alfil",
  r: "torre",
  q: "dama",
  k: "rey",
};
const worth: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const files = [..."abcdefgh"];
// Iniciales en español: rey, dama, torre, alfil y caballo.
const spanish = (san: string) =>
  san.replace(/[KQRBN]/g, (c) => "RDTAC"["KQRBN".indexOf(c)]);
const lan = (m: Move) => m.from + m.to + (m.promotion || "");
const step = (c: Chess, m: string) =>
  c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
export function replay(moves: string[]) {
  const c = new Chess();
  for (const m of moves) step(c, m);
  return c;
}
function ending(c: Chess, resigned: "" | "w" | "b") {
  if (resigned)
    return { winner: resigned === "w" ? "b" : "w", why: "por abandono" };
  if (c.isCheckmate())
    return { winner: c.turn() === "w" ? "b" : "w", why: "por jaque mate" };
  if (c.isStalemate()) return { winner: "", why: "por ahogado" };
  if (c.isInsufficientMaterial())
    return { winner: "", why: "por falta de piezas" };
  if (c.isThreefoldRepetition()) return { winner: "", why: "por repetición" };
  if (c.isDrawByFiftyMoves())
    return { winner: "", why: "por cincuenta jugadas sin avance" };
}
const strength = (g: Setup): Limit =>
  g.level === custom ? { elo: g.elo, think: g.think } : levels[g.level - 1];
const rivalName = (g: Setup) =>
  g.level === custom ? "A medida · " + g.elo : levels[g.level - 1].name;

// De qué está hecho el panel de al lado.
type Skin = "lcd" | "wood" | "paper";
const skins: Record<Skin, string> = {
  lcd: "Retro",
  wood: "Nogal",
  paper: "Planilla",
};
type Panel = "" | "pause" | "options" | "setup" | "over";
const thoughts = [100, 300, 500, 1000, 2000, 5000, 10000];

// Los menús salen en la pantalla lateral, como en los tableros electrónicos.
function Lines({
  title,
  rows,
  menu,
  note,
  say,
}: {
  say: (s: string) => string;
  title: string;
  rows: Row[];
  menu: ReturnType<typeof useMenu>;
  note?: string;
}) {
  const here = useRef<HTMLButtonElement>(null);
  // Si la lista no cabe entera, sigue a la fila elegida.
  useEffect(() => {
    here.current?.scrollIntoView({ block: "nearest" });
  }, [menu.cursor]);
  return (
    <div
      className={"lines" + (rows.length > 7 ? " many" : "")}
      role="group"
      aria-label={title}
    >
      <h2>{say(title)}</h2>
      {rows.map((r, i) => (
        <button
          type="button"
          key={r.id}
          tabIndex={-1}
          aria-label={
            r.text +
            (!r.value || r.value === "○"
              ? ""
              : ": " + r.value.replace("●", "elegido"))
          }
          ref={i === menu.cursor ? here : undefined}
          className={i === menu.cursor ? "on" : undefined}
          onPointerMove={(e) => e.pointerType === "mouse" && menu.point(i)}
          onClick={(e) => {
            // La mitad izquierda del valor lo baja y la derecha lo sube.
            const v = e.currentTarget
              .querySelector("em")
              ?.getBoundingClientRect();
            menu.run(
              i,
              v &&
                r.turn &&
                e.clientX > v.left &&
                e.clientX < v.left + v.width / 2
                ? -1
                : 1,
            );
          }}
        >
          <span>{say(r.text)}</span>
          {r.value && <em>{say(r.value)}</em>}
        </button>
      ))}
      {note && <p>{say(note)}</p>}
    </div>
  );
}

export default function ChessGameView({
  active,
  leaving,
}: {
  active: boolean;
  leaving: boolean;
}) {
  const { d, post, msg } = useApp(),
    { submit } = useRecords();
  const saved = d.p.arcade?.chess;
  // Una partida guardada que no se pueda leer no debe impedir jugar.
  const [initial] = useState(() => {
    try {
      const moves = saved?.moves.split(" ").filter(Boolean) || [];
      replay(moves);
      return moves;
    } catch {
      return [];
    }
  });
  const [game, setGame] = useState<Setup>(
      () =>
        saved || {
          rival: "engine",
          side: "w",
          level: 3,
          elo: 1500,
          think: 500,
        },
    ),
    [moves, setMoves] = useState(initial),
    [on, begin] = useState(!!saved),
    [panel, show] = useState<Panel>(saved ? "" : "setup"),
    [resigned, resign] = useState<"" | "w" | "b">(""),
    [view, look] = useState<number>(),
    [picked, pick] = useState(""),
    [promoting, promote] = useState(""),
    [turned, flip] = useState(false),
    [thinking, think] = useState(false),
    [trouble, fail] = useState(""),
    [hint, suggest] = useState(""),
    [hinting, consult] = useState(false),
    [meter, setMeter] = useSetting("chess-meter", "off", ["on", "off"]),
    [follow, setFollow] = useSetting("chess-follow", "on", ["on", "off"]),
    [score, rate] = useState<Score & { line: string }>(),
    [cursor, point] = useState("e2");
  const chess = useMemo(() => replay(moves), [moves]),
    history = useMemo(() => chess.history({ verbose: true }), [chess]),
    over = useMemo(() => ending(chess, resigned), [chess, resigned]);
  const at = view ?? moves.length,
    live = at === moves.length,
    men = useMemo(
      () => (on ? trace(moves.slice(0, at)) : setup()),
      [moves, at, on],
    );
  const asking = panel === "setup";
  const turn = chess.turn(),
    friend = game.rival === "friend",
    mine = on && !panel && !over && live && (friend || turn === game.side),
    base = friend
      ? follow === "on" && !over && turn === "b"
      : game.side === "b",
    flipped = base !== turned;
  const helped = useRef(false),
    engine = useRef<Engine>(undefined),
    board = useRef<HTMLDivElement>(null),
    list = useRef<HTMLDivElement>(null);
  const motor = useCallback(() => (engine.current ??= new Engine()), []);
  useEffect(
    () => () => {
      engine.current?.close();
      engine.current = undefined;
    },
    [],
  );
  const save = (g: Setup, m: string[] | null) =>
    post("arcade", {
      chess: m && {
        rival: g.rival,
        side: g.side,
        level: g.level,
        elo: g.elo,
        think: g.think,
        began: g.began,
        moves: m.join(" "),
      },
    });
  function finish(winner: string) {
    const won = winner === game.side;
    play(!winner ? "check" : friend || won ? "win" : "lose");
    if (friend) return;
    // Con pistas la victoria cuenta, pero no como nivel vencido.
    submit(
      "chess",
      won && game.level !== custom && !helped.current ? game.level : undefined,
      won,
    );
  }
  function commit(m: string) {
    const c = replay(moves),
      made = step(c, m),
      list = [...moves, m],
      end = ending(c, "");
    setMoves(list);
    look(undefined);
    pick("");
    promote("");
    suggest("");
    if (end) finish(end.winner);
    else play(c.inCheck() ? "check" : made.captured ? "take" : "move");
    void save(game, end ? null : list);
  }
  function start(g: Setup) {
    g = { ...g, began: Date.now() };
    helped.current = false;
    setGame(g);
    setMoves([]);
    resign("");
    look(undefined);
    pick("");
    suggest("");
    flip(false);
    fail("");
    begin(true);
    show("");
    void save(g, []);
    play("tick");
  }
  // Turno de Stockfish.
  const reply = useRef(commit);
  reply.current = commit;
  const his = on && !panel && !over && !friend && turn !== game.side;
  useEffect(() => {
    if (!his || trouble) return;
    const stop = new AbortController(),
      from = performance.now(),
      limit = strength(game),
      slip = game.level < custom ? levels[game.level - 1].slip : undefined;
    think(true);
    (async () => {
      const position = "position startpos moves " + moves.join(" "),
        last = chess.history({ verbose: true }).at(-1);
      let found;
      if (slip && Math.random() < slip.odds) {
        found = await motor().search(
          position,
          { depth: 6, think: 0, lines: 30 },
          stop.signal,
        );
        if (found)
          found.move =
            blunder(found.lines, slip, {
              recapture: last?.captured && last.to,
              king: chess.findPiece({ type: "k", color: turn })[0],
              early: moves.length < 40,
            }) || found.move;
      } else found = await motor().search(position, limit, stop.signal);
      // Contestar al instante se siente brusco.
      await new Promise((r) =>
        setTimeout(r, Math.max(0, 450 - (performance.now() - from))),
      );
      if (found && !stop.signal.aborted) {
        think(false);
        reply.current(found.move);
      }
    })().catch((e) => {
      if (stop.signal.aborted) return;
      think(false);
      engine.current = undefined;
      fail(e.message);
    });
    return () => {
      stop.abort();
      think(false);
    };
  }, [his, moves, game, trouble]);
  // Valoración de la posición que se está mirando.
  const fen = !on
    ? ""
    : at
      ? history[at - 1].after
      : (history[0]?.before ?? chess.fen());
  useEffect(() => {
    rate(undefined);
    if (meter !== "on" || !fen || (over && live)) return;
    const stop = new AbortController(),
      sign = fen.split(" ")[1] === "w" ? 1 : -1;
    motor()
      .search("position fen " + fen, { think: 900 }, stop.signal, (s, line) =>
        rate({
          depth: s.depth,
          cp: s.cp === undefined ? undefined : s.cp * sign,
          mate: s.mate === undefined ? undefined : s.mate * sign,
          line,
        }),
      )
      .catch(() => {});
    return () => stop.abort();
  }, [fen, meter, !over]);
  async function help() {
    consult(true);
    try {
      const count = moves.length,
        found = await motor().search("position fen " + chess.fen(), {
          think: 900,
        });
      if (found && now.current === count) {
        helped.current = true;
        suggest(found.move);
      }
    } catch (e: any) {
      msg(e.message);
    }
    consult(false);
  }
  const now = useRef(0);
  now.current = moves.length;
  function undo() {
    // Contra el motor se deshacen las dos jugadas, hasta que vuelva a tocarte.
    const back = friend || turn !== game.side ? 1 : 2,
      rest = moves.slice(0, -back);
    setMoves(rest);
    look(undefined);
    pick("");
    suggest("");
    void save(game, rest);
  }
  const canUndo =
    on && !over && moves.length >= (friend || turn !== game.side ? 1 : 2);
  const legal = useMemo(
    () =>
      picked && mine
        ? chess.moves({ square: picked as any, verbose: true })
        : [],
    [picked, mine, chess],
  );
  const own = (s: string) => mine && chess.get(s as any)?.color === turn;
  function go(from: string, to: string) {
    const options = chess
      .moves({ square: from as any, verbose: true })
      .filter((m) => m.to === to);
    if (!options.length) return false;
    if (options.length > 1) promote(from + to);
    else commit(lan(options[0]));
    return true;
  }
  function choose(s: string) {
    if (promoting) return promote("");
    if (picked && picked !== s && go(picked, s)) return;
    pick(own(s) && picked !== s ? s : "");
  }
  // Arrastrar mueve la pieza real; el estado de React solo cambia al soltar.
  const drag = useRef<{ from: string; again: boolean; x: number; y: number }>(
      undefined,
    ),
    [lifted, lift] = useState("");
  const square = (e: { clientX: number; clientY: number }) => {
    const r = board.current!.getBoundingClientRect();
    let x = Math.floor(((e.clientX - r.left) / r.width) * 8),
      y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return "";
    if (flipped) [x, y] = [7 - x, 7 - y];
    return files[x] + (8 - y);
  };
  const ghost = useRef<HTMLImageElement>(null);
  function carry(e: React.PointerEvent) {
    const g = ghost.current,
      r = board.current!.getBoundingClientRect(),
      u = r.width / 8;
    if (g)
      g.style.transform = `translate(${e.clientX - r.left - u / 2}px, ${e.clientY - r.top - u / 2}px) scale(1.12)`;
  }
  const watch = (n: number) =>
    look(n >= moves.length ? undefined : Math.max(0, n));
  const gear = useLook("chess"),
    { best } = useRecords(),
    [back, from] = useState<Panel>(""),
    [steered, steer] = useState(false);
  const [draft, sketch] = useState(game),
    [side, setSide] = useSetting<"w" | "b" | "?">("chess-side", "w", [
      "w",
      "b",
      "?",
    ]);
  const [skin, setSkin] = useSetting<Skin>(
    "chess-skin",
    "lcd",
    Object.keys(skins) as Skin[],
  );
  // La pantalla retro solo sabe de mayúsculas; en madera y papel se escribe normal.
  const say = (s: string) =>
    skin === "lcd" ? plain(s).replace("●", "[X]").replace("○", "[ ]") : s;
  const open = (p: Panel) => {
    from(panel);
    // Quien cambia de rival quiere el otro: tras jugar a dos, sale marcado Stockfish, y al revés no.
    if (p === "setup") sketch({ ...game, rival: "engine" });
    ({ pause: halt, options: opts, setup: fresh, over: end, "": halt })[
      p
    ].point(0);
    pick("");
    promote("");
    show(p);
  };
  const giveUp = () => {
    const loser = friend ? turn : game.side;
    show("");
    resign(loser);
    look(undefined);
    pick("");
    finish(loser === "w" ? "b" : "w");
    void save(game, null);
  };
  const copy: Row = {
    id: "copy",
    text: "Copiar PGN",
    act: () =>
      navigator.clipboard.writeText(pgn(moves, game, d.p.name, over)).then(
        () => msg("Partida copiada en formato PGN."),
        () => msg("El navegador no ha dejado copiar."),
      ),
  };
  const out: Row = { id: "leave", text: "Al estante", act: leave };
  const paused: Row[] = [
      { id: "resume", text: "Seguir", act: () => show("") },
      { id: "again", text: "Reiniciar", act: () => start(game) },
      { id: "new", text: "Cambiar rival", act: () => open("setup") },
      ...(moves.length && !over
        ? [{ id: "resign", text: "Rendirse", act: giveUp }]
        : []),
      ...(moves.length ? [copy] : []),
      { id: "options", text: "Opciones", act: () => open("options") },
      out,
    ],
    options: Row[] = [
      {
        id: "skin",
        text: "Tema",
        value: skins[skin],
        turn: (by) => {
          const all = Object.keys(skins) as Skin[];
          setSkin(all[(all.indexOf(skin) + by + all.length) % all.length]);
        },
      },
      ...gear.rows,
      {
        id: "meter",
        text: "Valoración",
        value: meter === "on" ? "Sí" : "No",
        turn: () => setMeter(meter === "on" ? "off" : "on"),
      },
      {
        id: "follow",
        text: "Girar x turno",
        value: follow === "on" ? "Sí" : "No",
        turn: () => {
          flip(false);
          setFollow(follow === "on" ? "off" : "on");
        },
      },
      { id: "back", text: "Volver", act: () => show(back) },
    ],
    ended: Row[] = [
      { id: "again", text: "Revancha", act: () => start(game) },
      { id: "new", text: "Cambiar rival", act: () => open("setup") },
      copy,
      out,
    ],
    beaten = best("chess") || 0,
    robot = draft.rival === "engine",
    setupRows: Row[] = [
      {
        id: "engine",
        text: "Stockfish",
        value: robot ? "●" : "○",
        act: () => sketch({ ...draft, rival: "engine" }),
      },
      {
        id: "friend",
        text: "Dos personas",
        value: robot ? "○" : "●",
        act: () => sketch({ ...draft, rival: "friend" }),
      },
      ...(robot
        ? ([
            {
              id: "level",
              text: "Nivel",
              value:
                draft.level === custom
                  ? "A medida"
                  : levels[draft.level - 1].name,
              turn: (by) =>
                sketch({
                  ...draft,
                  level: ((draft.level - 1 + by + custom) % custom) + 1,
                }),
            },
            ...(draft.level === custom
              ? [
                  {
                    id: "elo",
                    text: "Elo",
                    value: String(draft.elo),
                    turn: (by: number) =>
                      sketch({
                        ...draft,
                        elo: Math.min(
                          3190,
                          Math.max(1320, draft.elo + by * 10),
                        ),
                      }),
                  },
                  {
                    id: "think",
                    text: "Piensa",
                    value: String(draft.think / 1000).replace(".", ",") + " s",
                    turn: (by: number) =>
                      sketch({
                        ...draft,
                        think:
                          (by > 0
                            ? thoughts.find((t) => t > draft.think)
                            : thoughts.findLast((t) => t < draft.think)) ??
                          draft.think,
                      }),
                  },
                ]
              : []),
            {
              id: "side",
              text: "Juegas",
              value: { w: "Blancas", b: "Negras", "?": "Al azar" }[side],
              turn: (by) => {
                const all = ["w", "b", "?"] as const;
                setSide(all[(all.indexOf(side) + by + 3) % 3]);
              },
            },
          ] as Row[])
        : []),
      {
        id: "start",
        text: "Empezar",
        act: () =>
          start({
            ...draft,
            side: !robot
              ? "w"
              : side === "?"
                ? Math.random() < 0.5
                  ? "w"
                  : "b"
                : side,
          }),
      },
      on
        ? { id: "back", text: "Volver", act: () => show(over ? "over" : "") }
        : out,
    ];
  const halt = useMenu(paused, () => show("")),
    opts = useMenu(options, () => show(back)),
    fresh = useMenu(setupRows, () => (on ? show(over ? "over" : "") : leave())),
    end = useMenu(ended, () => show(""));
  const menu = {
    "": undefined,
    pause: { title: "Pausa", rows: paused, menu: halt, note: undefined },
    options: { title: "Opciones", rows: options, menu: opts, note: undefined },
    setup: {
      title: "Partida nueva",
      rows: setupRows,
      menu: fresh,
      note: !robot
        ? "Por turnos, aquí mismo"
        : draft.level === custom
          ? "Tú pones el Elo"
          : (draft.level <= beaten ? "Vencido. " : "") +
            levels[draft.level - 1].note,
    },
    over: { title: "", rows: ended, menu: end, note: undefined },
  }[panel];
  // Cada jugada ya se guarda sola: la guía solo lo confirma.
  const begun = on && !over && moves.length > 0;
  useSession({
    playing: !panel,
    live: begun,
    resume: () => on && show(""),
    restart: () => start(game),
    async save() {
      if (begun && !(await save(game, moves))) throw new Error();
    },
    drop: () => save(game, null).then(() => {}),
  });
  // El resultado se lee después de ver la última jugada.
  useEffect(() => {
    if (!over) return;
    const t = setTimeout(() => {
      end.point(0);
      show((p) => p || "over");
    }, 900);
    return () => clearTimeout(t);
  }, [!over]);
  // La portada enseña la partida guardada: si ya acabó, el tablero vuelve al principio.
  useEffect(() => {
    if (!leaving) return;
    look(undefined);
    pick("");
    promote("");
    suggest("");
    flip(false);
    if (over) {
      setMoves([]);
      resign("");
      begin(false);
    }
  }, [leaving]);
  const focus = (s: string) => {
    point(s);
    steer(true);
    board.current!.querySelector<HTMLElement>(`[data-square=${s}]`)!.focus();
  };
  useKeys((key, e) => {
    if (menu) return menu.menu.key(key);
    const here = (document.activeElement as HTMLElement | null)?.dataset.square,
      way = key.startsWith("Arrow");
    if (promoting) {
      const all = [
          ...board.current!.querySelectorAll<HTMLElement>(".promotion button"),
        ],
        i = all.indexOf(document.activeElement as HTMLElement);
      if (way)
        all[
          (i +
            (key === "ArrowUp" || key === "ArrowLeft" ? -1 : 1) +
            all.length) %
            all.length
        ].focus();
      else if (key === "Enter" || key === " ") all[Math.max(0, i)].click();
      else if (key === "Escape") promote("");
      else return false;
    } else if (key === "Escape" && picked) pick("");
    else if (key === "Escape" || key === "p") open("pause");
    else if (key === "f") flip(!turned);
    else if (key === "u") {
      if (canUndo) undo();
    } else if (key === "h") {
      if (mine && !hinting) void help();
    } else if (key === "Home" && moves.length) watch(0);
    else if (key === "End") watch(moves.length);
    else if (key === "[" || key === "]") watch(at + (key === "[" ? -1 : 1));
    else if (
      (key === "ArrowLeft" || key === "ArrowRight") &&
      !here &&
      e.isTrusted &&
      moves.length
    )
      watch(at + (key === "ArrowLeft" ? -1 : 1));
    else if (way) {
      // Con el mando, o al subir o bajar, el cursor entra en el tablero.
      if (!here || !steered) return (focus(here || cursor), true);
      let [x, y] = place(here, flipped);
      x += key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
      y += key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
      if (x < 0 || y < 0 || x > 7 || y > 7) return true;
      focus(flipped ? files[7 - x] + (y + 1) : files[x] + (8 - y));
    } else if ((key === "Enter" || key === " ") && (here || !e.isTrusted)) {
      steer(true);
      if (on && !live) watch(moves.length);
      else choose(here || cursor);
    } else return false;
    return true;
  }, active);
  useGamepad(
    {
      a: "Enter",
      b: "Escape",
      start: "p",
      x: "u",
      y: "h",
      l: "[",
      r: "]",
      select: "f",
    },
    active,
  );
  useEffect(() => {
    const box = list.current,
      e = box?.querySelector<HTMLElement>("[aria-current]");
    if (box)
      box.scrollTop = e
        ? e.offsetTop - box.clientHeight / 2
        : live
          ? box.scrollHeight
          : 0;
  }, [at, moves, panel]);
  const last = moves[at - 1],
    position = useMemo(() => (fen ? new Chess(fen) : undefined), [fen]),
    check =
      position?.inCheck() &&
      position.findPiece({ type: "k", color: position.turn() })[0];
  const loot = (color: "w" | "b") =>
    history
      .slice(0, at)
      .flatMap((m) => (m.color === color && m.captured ? [m.captured] : []))
      .sort((a, b) => worth[b] - worth[a] || a.localeCompare(b));
  // La ventaja cuenta también los peones coronados.
  const force = (color: "w" | "b") =>
    men.reduce(
      (n, m) => n + (m.color === color ? worth[m.type.toLowerCase()] : 0),
      0,
    );
  const lead = force("w") - force("b");
  const arrow = (m: string, kind: string) => {
    const [ax, ay] = place(m.slice(0, 2), flipped),
      [bx, by] = place(m.slice(2, 4), flipped),
      long = Math.hypot(bx - ax, by - ay),
      ux = (bx - ax) / long,
      uy = (by - ay) / long,
      ex = bx + 0.5 - ux * 0.38,
      ey = by + 0.5 - uy * 0.38;
    return (
      <g className={kind}>
        <line
          x1={ax + 0.5 + ux * 0.3}
          y1={ay + 0.5 + uy * 0.3}
          x2={ex}
          y2={ey}
        />
        <polygon
          points={[
            [bx + 0.5 - ux * 0.05, by + 0.5 - uy * 0.05],
            [ex - uy * 0.24, ey + ux * 0.24],
            [ex + uy * 0.24, ey - ux * 0.24],
          ]
            .map((p) => p.join())
            .join(" ")}
        />
      </g>
    );
  };
  const won = over && !friend && over.winner === game.side;
  const squares = Array.from({ length: 64 }, (_, i) => {
    const x = i % 8,
      y = Math.floor(i / 8);
    return flipped ? files[7 - x] + (y + 1) : files[x] + (8 - y);
  });
  const [low, high]: ("w" | "b")[] = flipped ? ["w", "b"] : ["b", "w"];
  // Lo que ha comido cada bando, al lado de su mitad del tablero.
  const tray = (color: "w" | "b") => {
    const lost = loot(color),
      ahead = color === "w" ? lead : -lead;
    return (
      <div
        className="tray"
        aria-label={
          lost.length ? lost.length + " piezas capturadas" : undefined
        }
      >
        {lost.map((p, i) => (
          <img
            key={i}
            className={p === lost[i - 1] ? "same" : ""}
            src={`/chess/${color === "w" ? "b" : "w"}${p.toUpperCase()}.svg`}
            alt=""
          />
        ))}
        {ahead > 0 && <b>+{ahead}</b>}
      </div>
    );
  };
  const [, resize] = useState(0);
  useEffect(() => {
    const again = () => resize((n) => n + 1);
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);
  // La casilla mide puntos enteros, y las letras de la pantalla son múltiplos de ocho.
  const tall = portrait(),
    whole = gear.frame === "console" && !tall,
    p = !tall && innerHeight >= 940 && innerWidth >= 1500 ? 24 : 16,
    wide = p * 20,
    c = Math.floor(
      tall
        ? Math.min((innerWidth - 40) / 8, (innerHeight - 420) / 8)
        : Math.min(
            (innerHeight * (whole ? 0.78 : 0.85)) / 8,
            (innerWidth - wide - 130) / 8,
          ),
    );
  const lit = (axis: 0 | 1, i: number) => {
    if (won && over) return " win";
    if (!last || !on) return "";
    if (place(last.slice(2, 4), flipped)[axis] === i) return " on";
    return place(last.slice(0, 2), flipped)[axis] === i ? " from" : "";
  };
  const lights = (axis: 0 | 1) => (
    <div className={axis ? "leds rows" : "leds"} aria-hidden="true">
      {files.map((f, i) => (
        <i
          key={f}
          className={lit(axis, i)}
          style={{ animationDelay: i * 90 + "ms" }}
        />
      ))}
    </div>
  );
  // Letras y números van en el marco: las piezas no los tapan.
  const signs = (axis: 0 | 1) => (
    <div className={axis ? "signs rows" : "signs"} aria-hidden="true">
      {files.map((f, i) => (
        <span key={f}>
          {axis ? (flipped ? i + 1 : 8 - i) : files[flipped ? 7 - i : i]}
        </span>
      ))}
    </div>
  );
  const long = !!at && spanish(history[at - 1].san).length > 5;
  const headline = trouble
    ? "Error"
    : over
      ? !over.winner
        ? "Tablas"
        : friend
          ? "Ganan " + (over.winner === "w" ? "blancas" : "negras")
          : won
            ? "¡Has ganado!"
            : "Gana Stockfish"
      : !live
        ? "Repasando"
        : thinking || his
          ? "Pensando" + "..."
          : friend
            ? "Van " + (turn === "w" ? "blancas" : "negras")
            : "Te toca";
  const key = (
    i: number,
    run: () => void,
    enabled = true,
    pressed?: boolean,
    label: string = caps[i][0],
  ) => (
    <button
      type="button"
      tabIndex={-1}
      disabled={!enabled}
      aria-pressed={pressed}
      onClick={() => {
        run();
        play("tick");
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={caps[i][1]} fill="currentColor" />
      </svg>
      <span>{label}</span>
    </button>
  );
  return (
    <Room
      game="chess"
      name="Ajedrez"
      frame={gear.frame}
      effects={gear.effects}
      style={
        {
          "--c": c + "px",
          "--size": c * 8 + "px",
          "--p": p + "px",
          "--big": "48px",
          "--side": wide + "px",
        } as React.CSSProperties
      }
    >
      {gear.frame !== "none" && !whole && <Grain />}
      <div className="mate">
        {whole && <Grain />}
        <div className="plank">
          {lights(0)}
          {lights(1)}
          {signs(0)}
          {signs(1)}
          <div className="stage" data-screen="soft" data-ready="">
            <div
              className={
                "checkers" +
                (mine ? " mine" : "") +
                (on && !live ? " past" : "")
              }
              ref={board}
              role="group"
              aria-label="Tablero de ajedrez"
              onPointerDown={(e) => {
                if (e.button || (e.target as Element).closest(".promotion"))
                  return;
                const s = square(e);
                if (!s) return;
                e.preventDefault();
                if (on && !live) return watch(moves.length);
                steer(false);
                if (menu) return;
                if (own(s) && !promoting) {
                  drag.current = {
                    from: s,
                    again: picked === s,
                    x: e.clientX,
                    y: e.clientY,
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pick(s);
                } else choose(s);
              }}
              onPointerMove={(e) => {
                const g = drag.current;
                if (!g) return;
                if (!lifted && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 5)
                  lift(g.from);
                carry(e);
              }}
              onPointerUp={(e) => {
                const g = drag.current;
                drag.current = undefined;
                lift("");
                if (!g) return;
                const to = square(e);
                if (to === g.from) {
                  if (g.again && !lifted) pick("");
                } else if (to) go(g.from, to);
              }}
              onPointerCancel={() => {
                drag.current = undefined;
                lift("");
              }}
              onClick={(e) => {
                // Con el teclado no hay puntero: Intro llega como clic.
                const s = (e.target as HTMLElement).dataset.square;
                if (e.detail === 0 && s && !menu) choose(s);
              }}
            >
              {squares.map((s, i) => {
                const x = i % 8,
                  y = Math.floor(i / 8),
                  man = men.find((m) => m.at === s),
                  to = legal.find((m) => m.to === s);
                return (
                  <button
                    key={i}
                    data-square={s}
                    tabIndex={s === cursor ? 0 : -1}
                    className={[
                      "square",
                      (x + y) % 2 ? "dark" : "light",
                      steered && s === cursor && "here",
                      picked === s && "picked",
                      last && (last.startsWith(s) || last.slice(2, 4) === s)
                        ? "last"
                        : "",
                      check === s && "danger",
                      to && (to.captured ? "take" : "free"),
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-label={
                      s +
                      (man
                        ? `, ${names[man.type.toLowerCase()]} de ${man.color === "w" ? "blancas" : "negras"}`
                        : "") +
                      (to ? ", posible" : "")
                    }
                  ></button>
                );
              })}
              <Men men={men} flipped={flipped} dragging={lifted} />
              {(hint || (meter === "on" && score && !live)) && (
                <svg className="arrows" viewBox="0 0 8 8" aria-hidden="true">
                  {arrow(
                    hint && live ? hint : score?.line.split(" ")[0] || hint,
                    "hint",
                  )}
                </svg>
              )}
              {lifted && (
                <img
                  className="man carried"
                  ref={ghost}
                  alt=""
                  src={(() => {
                    const m = men.find((m) => m.at === lifted)!;
                    return `/chess/${m.color}${m.type}.svg`;
                  })()}
                  style={{
                    transform: `translate(${place(lifted, flipped)[0] * 100}%, ${place(lifted, flipped)[1] * 100}%)`,
                  }}
                />
              )}
              {promoting && (
                <div
                  className="promotion"
                  role="group"
                  aria-label="Coronar el peón"
                  style={
                    {
                      "--x": place(promoting.slice(2), flipped)[0],
                    } as React.CSSProperties
                  }
                  data-low={place(promoting.slice(2), flipped)[1] === 7}
                >
                  {["q", "n", "r", "b"].map((t, i) => (
                    <button
                      key={t}
                      autoFocus={!i}
                      aria-label={"Coronar " + names[t]}
                      onClick={() => commit(promoting + t)}
                    >
                      <img
                        src={`/chess/${turn}${t.toUpperCase()}.svg`}
                        alt=""
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
        <div
          className={"flank " + (skin === "lcd" ? "retro" : skin)}
          data-panel=""
        >
          <div className="lcd">
            <div className={"glass" + (menu ? " menu" : "")}>
              {(!menu || panel === "over") && (
                <div className="state" role="status">
                  <b className={thinking ? "wait" : undefined}>
                    {say(
                      (live && !over && !trouble && chess.inCheck()
                        ? "Jaque. "
                        : "") + headline,
                    )}
                  </b>
                  {trouble ? (
                    <button type="button" onClick={() => fail("")}>
                      {say(trouble + ". Reintentar")}
                    </button>
                  ) : over ? (
                    <small>{say(over.why)}</small>
                  ) : (
                    <>
                      <strong className={long ? "long" : undefined}>
                        {at ? spanish(history[at - 1].san) : "--"}
                      </strong>
                    </>
                  )}
                </div>
              )}
              {menu && active ? (
                <Lines {...menu} say={say} />
              ) : (
                <>
                  {meter === "on" && (
                    <div
                      className="meter"
                      role="img"
                      aria-label={
                        score ? "Valoración " + label(score) : "Sin valoración"
                      }
                    >
                      <i>
                        <u
                          style={{
                            width: (score ? 50 + chance(score) * 50 : 50) + "%",
                          }}
                        />
                      </i>
                      <b>{score ? label(score) : "..."}</b>
                    </div>
                  )}
                  <div className="roll">
                    <div className="moves" ref={list} aria-label="Jugadas">
                      {history.map((m, i) => (
                        <React.Fragment key={i}>
                          {i % 2 === 0 && <small>{i / 2 + 1}</small>}
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-current={i + 1 === at ? "step" : undefined}
                            onClick={() => watch(i + 1)}
                          >
                            {spanish(m.san)}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                  <div className="loot">
                    {tray(low)}
                    {tray(high)}
                  </div>
                  <p className="foe">
                    {say(
                      friend
                        ? "Dos personas"
                        : game.level === custom
                          ? "Stockfish " + game.elo
                          : rivalName(game),
                    )}
                  </p>
                </>
              )}
            </div>
            <span className="brandname" aria-hidden="true">
              megu mate
            </span>
          </div>
          <div className="keys">
            {key(0, undo, !panel && canUndo)}
            {key(
              1,
              () => void help(),
              mine && !hinting,
              undefined,
              hinting ? "Buscando" : undefined,
            )}
            {key(2, () => flip(!turned))}
            {key(3, () => watch(at - 1), !!at && !panel)}
            {key(4, () => watch(at + 1), !live && !panel)}
            {key(
              5,
              () => setMeter(meter === "on" ? "off" : "on"),
              !panel,
              meter === "on",
            )}
          </div>
          <button
            type="button"
            className="go"
            tabIndex={-1}
            onClick={() => {
              if (menu) menu.menu.run(menu.menu.cursor);
              else open(over ? "over" : "pause");
            }}
          >
            {menu ? "Elegir" : "Menú"}
          </button>
        </div>
      </div>
    </Room>
  );
}
// Vetas de la madera de la portada.
function Grain() {
  return (
    <svg
      className="grain"
      viewBox="0 0 940 700"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M0 30Q300 8 560 34T940 22M0 90Q300 70 640 96T940 84M0 190Q200 176 420 200T940 180M0 300Q260 318 520 296T940 306M0 410Q300 396 600 420T940 404M0 520Q240 506 500 528T940 512M0 612Q320 632 580 606T940 620M0 676Q320 690 560 670T940 682"
        fill="none"
        stroke="#3f190b"
        strokeOpacity=".2"
        strokeWidth="3"
      />
    </svg>
  );
}

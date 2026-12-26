// El menú guía: un panel sobre lo que haya en pantalla, con la partida en pausa detrás.
import "./guide.css";
import "./guide-looks.css";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { navigate } from "../route";
import {
  gamesOf,
  isSystem,
  systems,
  titleOf,
  useRoms,
  type System,
} from "./consolas";
import {
  bootNames,
  boots,
  preview,
  spanNames,
  spans,
  type Boot,
  type Span,
} from "./boot";
import { icons } from "./guide-icons";
import {
  calm,
  hushed,
  play,
  setVolume,
  silence,
  useKeys,
  useSetting,
  volume,
} from "./kit";
import { pads } from "./pads";
import { useApp } from "../app";
import { time } from "../shared";
import { leave, pointed, useGamepad, useLook, useMenu, type Row } from "./room";
import { ago, Face, Moment, useHalf } from "./recents";
import { hurry, recent, session, type Played } from "./session";

const own: Record<string, { name: string; look: string; help: string[][] }> = {
  tetris: {
    name: "Tetris",
    look: "tetris",
    help: [
      ["Flechas", "Mover"],
      ["A o X", "Girar"],
      ["B o Z", "Girar al revés"],
      ["Start o Esc", "Pausa"],
    ],
  },
  snake: {
    name: "Snake",
    look: "snake",
    help: [
      ["Flechas", "Girar"],
      ["Start o Esc", "Pausa"],
    ],
  },
  buscaminas: {
    name: "Buscaminas",
    look: "mines",
    help: [
      ["Flechas", "Mover"],
      ["A o Intro", "Destapar"],
      ["X o F", "Bandera"],
      ["Start o Esc", "Pausa"],
    ],
  },
  ajedrez: {
    name: "Ajedrez",
    look: "chess",
    help: [
      ["Flechas", "Mover"],
      ["A o Intro", "Elegir"],
      ["X o U", "Deshacer"],
      ["Y o H", "Pista"],
      ["Start o P", "Pausa"],
    ],
  },
};
// «snake» o «neo/kof98.zip», con su nombre y el de su consola. Sin nombre: ya no está.
export function about(id: string) {
  const [system, ...file] = id.split("/");
  if (!isSystem(system)) return { title: own[system]?.name, on: "" };
  const rom = gamesOf(system as System).find((r) => r.file === file.join("/"));
  return {
    title: rom && titleOf(rom),
    on: systems[system as System].name,
    rom,
  };
}
export const visit = (id: string) => {
  const [game, ...file] = id.split("/");
  navigate({ page: "Arcade", game, rom: file.join("/") || undefined });
};

const parts = {
  game: "Ahora",
  recent: "Recientes",
  sound: "Sonido",
  settings: "Ajustes",
  exit: "Salir",
} as const;
type Part = keyof typeof parts;
const order = Object.keys(parts) as Part[];
// Cómo se dibuja el menú. Las flechas siempre mueven y A siempre elige; cambia qué eje es cuál.
const looks = {
  panel: "Panel",
  spines: "Lomos",
  ribbon: "Cinta",
  service: "Servicio",
};
type Style = keyof typeof looks;
const lookNames = Object.keys(looks) as Style[];
type Item = Row & {
  part?: Part;
  game?: Played;
  level?: number;
  set?: (n: number) => void;
  off?: boolean;
  // Un título pequeño delante, y una fila más baja.
  lead?: string;
  brief?: boolean;
  // Un episodio: su imagen y cuánto se lleva visto, de 0 a 1.
  image?: string;
  run?: number;
  // Fija al pie del menú.
  foot?: boolean;
};
// El volumen del equipo, si el servidor sabe cambiarlo. Al arrastrar solo se manda lo último.
type Sound = { level: number | null; muted?: boolean };
function useSystem() {
  const [sound, hear] = useState<Sound>({ level: null }),
    next = useRef<Partial<Sound>>(undefined),
    sending = useRef(false);
  useEffect(() => {
    void fetch("/volumen")
      .then((r) => (r.ok ? r.json() : { level: null }))
      .then(hear, () => {});
  }, []);
  async function send() {
    if (sending.current) return;
    sending.current = true;
    try {
      while (next.current) {
        const body = JSON.stringify(next.current);
        next.current = undefined;
        const r = await fetch("/volumen", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        });
        // Lo que ha quedado de verdad, si no hay otro cambio en camino.
        if (r.ok && !next.current) hear(await r.json());
      }
    } catch {
    } finally {
      sending.current = false;
    }
  }
  return {
    ...sound,
    change(w: { level?: number; muted?: boolean }) {
      if (w.level !== undefined) {
        w.level = Math.min(100, Math.max(0, w.level));
        // Subir o bajar quita el silencio, como en una tele.
        w.muted = false;
      }
      next.current = { ...next.current, ...w };
      hear((s) => ({ ...s, ...w }));
      void send();
    },
  };
}
const next = <T,>(all: T[], one: T, by: 1 | -1) =>
  all[(all.indexOf(one) + by + all.length) % all.length];
// La lista se desvanece por el lado donde quedan filas sin ver.
function fade(e: HTMLElement) {
  const wide = e.scrollWidth > e.clientWidth + 1,
    at = wide ? e.scrollLeft : e.scrollTop,
    left = wide
      ? e.scrollWidth - e.clientWidth - at
      : e.scrollHeight - e.clientHeight - at;
  e.classList.toggle("before", at > 2);
  e.classList.toggle("after", left > 2);
}

type Offer = { id: string; texto: string; detalle?: string };
type Ask =
  | "restart"
  | "again"
  | "close"
  | "controls"
  | "boot"
  | "off"
  | "quit"
  | undefined;

// Cuánto se lleva visto.
const Run = ({ of }: { of: number }) => (
  <s
    className="mg-run"
    style={{ "--v": Math.min(100, of * 100) + "%" } as React.CSSProperties}
  />
);
// Si la imagen no llega, el título ocupa su sitio.
function Picture({ src, run }: { src: string; run?: number }) {
  const [lost, lose] = useState(false);
  return lost ? null : (
    <span className="mg-face">
      <img src={src} alt="" draggable={false} onError={() => lose(true)} />
      {!!run && <Run of={run} />}
    </span>
  );
}

export default function Guide({
  shown,
  at,
  active,
  ran,
  close,
  swap,
  place,
}: {
  shown: string;
  // La consola que se ve en el estante.
  at: string;
  active: boolean;
  // La partida estaba en marcha y la ha detenido el menú.
  ran?: boolean;
  // Cierra el menú; con «true», la partida sigue aunque estuviera en pausa.
  close: (go?: boolean) => void;
  // Cambia el juego abierto por otro.
  swap: (id: string) => void;
  // Solo en la consola: qué hay debajo, tal como lo cuenta su pantalla.
  place?: {
    title: string;
    // Cuál es, si es un juego del estante: no sale entre los recientes.
    id?: string;
    note?: string;
    image?: string;
    // Cómo se dice «Seguir» aquí.
    resume?: string;
    // Es un juego y estaba en pausa: la primera fila lo pone en marcha.
    halted?: boolean;
    // No es el arcade: no hay juego ni estante a los que volver.
    other?: boolean;
    // Cómo entrar en el arcade o cerrar lo que hay.
    enter?: () => void;
    quit?: () => void;
    // Por dónde va el episodio, en segundos.
    at?: number;
    of?: number;
    // Lo que se puede hacer con lo que hay, y lo que quedó a medias.
    actions?: Offer[];
    recents?: (Offer & {
      imagen?: string;
      posicion?: number;
      duracion?: number;
    })[];
    // Pide una por su nombre; falla si no se ha podido.
    act?: (id: string) => Promise<void>;
    // Se abrió con el mando: las ayudas hablan de sus botones.
    padded: boolean;
  };
}) {
  useRoms();
  const [part, turn] = useState<Part>("game"),
    // El cursor está en las secciones y no en su contenido.
    [aside, step] = useState(false),
    [ask, wonder] = useState<Ask>(),
    [said, say] = useState(""),
    [padded, plug] = useState(() => place?.padded ?? pads().length > 0),
    [, redraw] = useState(0);
  const [style, restyle] = useSetting<Style>("menu", "panel", lookNames),
    // La barra que se está ajustando: mientras, las flechas son suyas.
    [grab, hold] = useState(""),
    // Al volver de una página, el cursor sigue donde estaba.
    from = useRef(0),
    // «Servicio» es una sola lista con todas las secciones.
    whole = style === "service";
  const [boot, setBoot] = useSetting<Boot>("boot", "megu", bootNames),
    [span, setSpan] = useSetting<Span>("boot-span", "daily", spanNames),
    // Con la vista previa en marcha, el menú se aparta.
    [watching, watch] = useState(false);
  useEffect(() => {
    if (!watching) return;
    const show = preview(boot, span === "short", () => watch(false));
    return () => show?.skip();
  }, [watching]);
  const it = shown ? about(shown) : undefined,
    name = (shown || at || "snake").split("/")[0],
    machine = isSystem(name) ? systems[name as System] : undefined,
    look = useLook(own[name]?.look || name),
    game = shown ? session() : undefined,
    // En la consola, salir es apagar el equipo.
    kiosk = !!useApp().d.kiosk,
    others = recent().filter(
      (r) => r.id !== shown && r.id !== place?.id && about(r.id).title,
    ),
    last = others[0],
    half = useHalf();

  const to = (p: Part) => {
    turn(p);
    wonder(undefined);
    say("");
    hold("");
    menu.point(
      whole
        ? Math.max(
            0,
            all.findIndex((r) => r.part === p),
          )
        : 0,
    );
  };
  const shift = (by: 1 | -1) => {
    // En la lista única, una sección vacía no existe.
    const some = whole && !ask ? order.filter((p) => lists[p].length) : order;
    to(next(some, spot, by));
    play("turn");
  };
  const enter = (a: Ask) => {
    if (a) from.current = menu.cursor;
    wonder(a);
    say("");
    menu.point(a ? 0 : from.current);
  };
  // Se va solo cuando la partida está guardada; si falla, no se cierra nada.
  const busy = useRef(false);
  async function kept(then?: () => void) {
    if (busy.current) return;
    busy.current = true;
    say(then ? "" : "Guardando…");
    try {
      await session()?.save();
      if (then) {
        close(false);
        then();
      } else say("Guardado");
    } catch {
      say("No se pudo guardar. El juego sigue abierto.");
    } finally {
      busy.current = false;
    }
  }
  const back: Row = {
    id: "back",
    text: "Cancelar",
    act: () => enter(undefined),
  };
  const restart = () => {
    close(false);
    game?.restart();
  };
  // La primera fila no cambia nada: cierra, y sigue solo lo que la guía detuvo.
  const resume = (text = "Seguir"): Item => ({
    id: "resume",
    text,
    act: () =>
      place?.halted ? void send({ id: "reanudar", texto: text }, "") : close(),
  });
  const inGame: Item[] = [
    resume("Seguir jugando"),
    ...(ran && game?.live
      ? [{ id: "pausa", text: "Dejar en pausa", act: () => close(false) }]
      : []),
    ...(game?.live
      ? [
          { id: "save", text: "Guardar", act: () => void kept() },
          { id: "restart", text: "Reiniciar", act: () => enter("restart") },
        ]
      : []),
    {
      id: "close",
      text: "Cerrar el juego",
      act: () => (game?.live ? enter("close") : void kept(leave)),
    },
    {
      id: "shelf",
      text: "Volver al estante",
      act: () => void kept(leave),
    },
  ];
  // Hay juegos nativos que solo se guardan desde dentro: antes de cerrarlos se avisa.
  const keeps = !!place?.actions?.some((o) => o.id === "guardar"),
    // El juego al que se iba cuando salió el aviso.
    goal = useRef("");
  const reopen = (r: Played): Item => ({
    id: r.id,
    text: about(r.id).title!,
    game: r,
    act: () =>
      place?.quit && place.act
        ? keeps
          ? void leap(r.id)
          : ((goal.current = r.id), enter("quit"))
        : void kept(() => {
            hurry(r.id);
            if (shown) swap(r.id);
            else visit(r.id);
          }),
  });
  // De un juego nativo a otro del arcade: se guarda, se cierra y se abre el nuevo.
  async function leap(id: string) {
    if (busy.current) return;
    busy.current = true;
    say(keeps ? "Guardando…" : "");
    try {
      if (keeps) await place!.act!("guardar");
      await place!.act!("cerrar");
      hurry(id);
      visit(id);
    } catch (e: any) {
      say(e.message);
    } finally {
      busy.current = false;
    }
  }
  // Lo hace la página. Hasta que contesta el menú no se cierra, y si no puede, lo dice.
  async function send(o: Offer, wait: string) {
    if (busy.current) return;
    busy.current = true;
    say(wait);
    try {
      await place!.act!(o.id);
      // Guardar no cierra: se puede seguir eligiendo.
      if (o.id === "guardar") say("Guardado");
      else close(false);
    } catch (e: any) {
      say(e.message);
    } finally {
      busy.current = false;
    }
  }
  const offers: Item[] = [
    ...(place?.actions || []).map((o) => ({
      id: o.id,
      text: o.texto,
      value: o.detalle,
      act: () =>
        o.id === "reiniciar"
          ? enter("again")
          : void send(
              o,
              o.id === "guardar"
                ? "Guardando…"
                : o.detalle
                  ? "Abriendo " + o.detalle + "…"
                  : "",
            ),
    })),
    ...(place?.recents || []).map((o, i) => ({
      id: o.id,
      text: o.texto,
      value: o.detalle,
      brief: true,
      image: o.imagen,
      run: o.duracion && (o.posicion || 0) / o.duracion,
      lead: i ? undefined : "Continuar viendo",
      act: () => void send(o, "Abriendo " + o.texto + "…"),
    })),
  ];
  // Al otro lado de Megu, siempre en el mismo sitio.
  const mode: Item | undefined = place?.quit
    ? {
        id: "anime",
        text: "Volver a Megu",
        act: () => ((goal.current = ""), enter("quit")),
      }
    : place?.enter
      ? { id: "arcade", text: "Ir al arcade", act: place.enter }
      : place?.other
        ? undefined
        : {
            id: "anime",
            text: "Ir al anime",
            act: () => void kept(() => navigate({})),
          };
  async function powerOff() {
    if (busy.current) return;
    busy.current = true;
    say("Guardando…");
    try {
      await session()?.save();
    } catch {
      busy.current = false;
      return say("No se pudo guardar. El equipo sigue encendido.");
    }
    try {
      const r = await fetch("/energia", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: '{"action":"poweroff"}',
      });
      if (!r.ok) throw Error();
      say(
        (await r.json()).simulated
          ? "Modo de prueba: aquí se apagaría el equipo."
          : "Hasta luego",
      );
    } catch {
      say("No se pudo apagar el equipo.");
    } finally {
      busy.current = false;
    }
  }
  const system = useSystem(),
    quiet = hushed(),
    set = (n: number) => {
      setVolume(n);
      if (hushed()) silence(false);
      redraw((n) => n + 1);
    };
  const byId = (id: string) => look.rows.find((r) => r.id === id)!;
  const lists: Record<Part, Item[]> = {
    game: [
      ...(shown ? inGame : [resume(place?.resume), ...offers]),
      // En «Servicio», los recientes ya están justo debajo.
      ...(whole || place?.other
        ? []
        : others.slice(0, 3).map((r, i) => ({
            ...reopen(r),
            brief: true,
            lead: i ? undefined : "Recientes",
          }))),
    ],
    recent: others.slice(0, 6).map(reopen),
    sound: [
      ...(system.level === null
        ? []
        : [
            {
              id: "system",
              text: "Volumen del equipo",
              value: String(system.level),
              level: system.level,
              off: system.muted,
              set: (level: number) => system.change({ level }),
              turn: (by: 1 | -1) =>
                system.change({ level: system.level! + by * 5 }),
            },
            {
              id: "mute",
              text: "Silenciar el equipo",
              value: system.muted ? "Sí" : "No",
              turn: () => system.change({ muted: !system.muted }),
            },
          ]),
      {
        id: "volume",
        text: "Volumen de Megu",
        value: String(volume()),
        level: volume(),
        off: quiet,
        set,
        turn: (by) => set(volume() + by * 5),
      },
      {
        id: "quiet",
        text: "Silenciar Megu",
        value: quiet ? "Sí" : "No",
        turn: () => {
          silence(!quiet);
          redraw((n) => n + 1);
        },
      },
    ],
    settings: [
      {
        id: "boot",
        text: "Arranque",
        value: boots[boot],
        act: () => enter("boot"),
      },
      {
        id: "look",
        text: "Diseño del menú",
        value: looks[style],
        turn: (by) => restyle(next(lookNames, style, by)),
      },
      byId("frame"),
      { ...byId("glass"), text: "Efectos de pantalla" },
      byId("light"),
      // La consola siempre ocupa la pantalla entera.
      ...(place ? [] : [{ ...byId("full"), text: "Pantalla completa" }]),
      { id: "controls", text: "Controles", act: () => enter("controls") },
    ],
    exit: kiosk
      ? [{ id: "off", text: "Apagar equipo", act: () => enter("off") }]
      : [
          {
            id: "anime",
            text: "Volver a Megu anime",
            act: () => void kept(() => navigate({})),
          },
          {
            id: "off",
            text: "Apagar el arcade",
            act: () =>
              void kept(() => {
                window.dispatchEvent(new Event("megu-off"));
                if (shown) leave();
              }),
          },
        ],
  };
  const foot: Item[] =
    mode && (whole || part !== "exit") ? [{ ...mode, foot: true }] : [];
  const all: Item[] = [
    ...order.flatMap((part) => lists[part].map((r) => ({ ...r, part }))),
    ...foot.map((r) => ({ ...r, part: "exit" as const })),
  ];
  const rows: Item[] =
    ask === "restart"
      ? [back, { id: "yes", text: "Reiniciar", act: restart }]
      : ask === "close"
        ? [
            {
              id: "keep",
              text: "Guardar y cerrar",
              act: () => void kept(leave),
            },
            {
              id: "drop",
              text: "Cerrar sin guardar",
              act: () =>
                void kept(async () => {
                  await game?.drop();
                  leave();
                }),
            },
            back,
          ]
        : ask === "boot"
          ? [
              {
                id: "which",
                text: "Animación",
                value: boots[boot],
                turn: (by) => setBoot(next(bootNames, boot, by)),
              },
              ...(boot === "none"
                ? []
                : [
                    {
                      id: "span",
                      text: "Duración",
                      value: spans[span],
                      turn: (by: 1 | -1) => setSpan(next(spanNames, span, by)),
                    },
                    {
                      id: "watch",
                      text: "Ver ahora",
                      act: () => watch(true),
                    },
                  ]),
              { ...back, text: "Volver" },
            ]
          : ask === "controls"
            ? [
                ...(shown
                  ? []
                  : [
                      {
                        id: "learn",
                        text: "Asignar el botón guía",
                        act: () => {
                          close(false);
                          window.dispatchEvent(new Event("megu-learn"));
                        },
                      },
                    ]),
                { ...back, text: "Volver" },
              ]
            : ask === "off"
              ? [
                  back,
                  {
                    id: "off",
                    text: "Apagar",
                    act: () => void powerOff(),
                  },
                ]
              : ask === "again"
                ? [
                    back,
                    {
                      id: "yes",
                      text: "Reiniciar",
                      act: () => void send({ id: "reiniciar", texto: "" }, ""),
                    },
                  ]
                : ask === "quit"
                  ? keeps
                    ? [
                        {
                          id: "keep",
                          text: "Guardar y cerrar",
                          act: () =>
                            void (async () => {
                              say("Guardando…");
                              try {
                                await place!.act!("guardar");
                                place!.quit!();
                              } catch (e: any) {
                                say(e.message);
                              }
                            })(),
                        },
                        {
                          id: "drop",
                          text: "Cerrar sin guardar",
                          act: place!.quit!,
                        },
                        back,
                      ]
                    : [
                        back,
                        {
                          id: "close",
                          text: "Cerrar",
                          act: () =>
                            goal.current && place!.act
                              ? void leap(goal.current)
                              : place!.quit!(),
                        },
                      ]
                  : whole
                    ? all
                    : [...lists[part], ...foot];
  const here = useRef<HTMLButtonElement>(null),
    list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    here.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (list.current) fade(list.current);
  });
  // También cuando llega el título o una imagen y la lista cambia de alto.
  useEffect(() => {
    const e = list.current;
    if (!e) return;
    const o = new ResizeObserver(() => fade(e));
    o.observe(e);
    return () => o.disconnect();
  }, [style, part, ask]);
  const leaveAsk = () => {
    if (ask) enter(undefined);
    else close();
  };
  const menu = useMenu(rows, leaveAsk);
  const row = rows[menu.cursor],
    // La sección en la que está el cursor.
    spot = (whole && !ask && row?.part) || part;
  // Al cambiar de diseño, el cursor sigue en el ajuste que lo cambia.
  const worn = useRef(style);
  useLayoutEffect(() => {
    if (worn.current === style) return;
    worn.current = style;
    turn("settings");
    step(false);
    menu.point(
      (whole ? all : lists.settings).findIndex((r) => r.id === "look"),
    );
  }, [style]);
  // Si llegan filas nuevas por encima (el volumen del equipo tarda un instante),
  // el cursor sigue en la suya: si no, Intro elegiría otra.
  const tag = (r?: Item) => r && [r.foot, r.part, r.id].join(),
    page = [ask, part, style].join(),
    held = useRef({ page, at: menu.cursor, name: tag(row) });
  useLayoutEffect(() => {
    const was = held.current,
      moved = rows.findIndex((r) => tag(r) === was.name);
    if (
      was.page === page &&
      was.at === menu.cursor &&
      was.name !== tag(row) &&
      moved >= 0
    ) {
      was.at = moved;
      return menu.point(moved);
    }
    held.current = { page, at: menu.cursor, name: tag(row) };
  });
  // Un volumen se agarra; lo demás se elige o pasa a su siguiente valor.
  const choose = (i: number) => {
    const r = rows[i];
    if (r?.level === undefined) return menu.run(i);
    menu.point(i);
    hold(r.id);
    play("tick");
  };
  useKeys((key, e) => {
    if (e.repeat && !key.startsWith("Arrow")) return true;
    if (e.isTrusted) plug(false);
    key =
      { w: "ArrowUp", s: "ArrowDown", a: "ArrowLeft", d: "ArrowRight" }[key] ??
      key;
    const up = key === "ArrowUp",
      down = key === "ArrowDown",
      left = key === "ArrowLeft",
      right = key === "ArrowRight";
    if (grab) {
      if (up || right || down || left) row?.turn?.(up || right ? 1 : -1);
      else if (["Enter", " ", "x", "Escape", "Backspace"].includes(key)) {
        hold("");
        play("tick");
      }
      return true;
    }
    if (["[", "PageUp", "q"].includes(key)) shift(-1);
    else if (["]", "PageDown", "e"].includes(key)) shift(1);
    else if (key === "Tab") shift(e.shiftKey ? -1 : 1);
    else if (["Enter", " ", "x"].includes(key) && !aside) choose(menu.cursor);
    else if (style === "panel") {
      // Dos columnas: izquierda y derecha pasan de una a otra.
      if (aside) {
        if (up || down) shift(up ? -1 : 1);
        else if (right || ["Enter", " ", "x"].includes(key)) {
          step(false);
          play("tick");
        } else if (!left) menu.key(key);
      } else if (left) {
        if (ask) return true;
        step(true);
        play("turn");
      } else if (!right) menu.key(key);
    } else if (style === "ribbon") {
      // Como en el estante: arriba y abajo, la sección; a los lados, lo que hay en ella.
      if (up || down) {
        if (!ask) shift(up ? -1 : 1);
      } else menu.key(left ? "ArrowUp" : right ? "ArrowDown" : key);
    } else if (left || right) {
      if (!ask) shift(left ? -1 : 1);
    } else menu.key(key);
    return true;
  }, active && !watching);
  useGamepad(
    { a: "Enter", b: "Escape", start: "Enter", l: "[", r: "]" },
    active && !watching,
  );
  useEffect(() => {
    play("open");
    const heard = () => plug(true),
      t = setInterval(() => {
        const n = pads().some((p) =>
          Array.from({ length: 16 }, (_, i) => i).some(p.pressed),
        );
        if (n) heard();
      }, 200);
    return () => clearInterval(t);
  }, []);

  // En «Lomos», el que cambia de lado se ve pasar.
  const tabs = useRef<HTMLDivElement>(null),
    sat = useRef(new Map<string, number[]>());
  useLayoutEffect(() => {
    // En una pantalla estrecha, la sección elegida tiene que verse entera.
    tabs.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
    if (style !== "spines") return sat.current.clear();
    for (const b of tabs.current!.querySelectorAll("button")) {
      const id = b.textContent!,
        was = sat.current.get(id),
        now = [b.offsetLeft, b.offsetTop];
      sat.current.set(id, now);
      if (was && (was[0] !== now[0] || was[1] !== now[1]) && !calm())
        b.animate(
          [
            {
              transform: `translate(${was[0] - now[0]}px, ${was[1] - now[1]}px)`,
            },
            { transform: "none" },
          ],
          { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" },
        );
    }
  }, [spot, style]);
  const label = place?.title || it?.title || "Megu Arcade",
    // Lo último que se jugó se dice aparte: no es lo que hay en pantalla.
    note =
      (place?.note && place.of
        ? `${place.note} · ${time(place.at || 0)} de ${time(place.of)}`
        : place?.note) ??
      it?.on ??
      (last ? "Lo último: " + about(last.id).title : "Elige un juego");
  const heading =
    ask === "restart"
      ? ["¿Reiniciar " + it?.title + "?", "Se pierde la partida que llevas."]
      : ask === "close"
        ? [
            "¿Cerrar " + it?.title + "?",
            "Sin guardar, la próxima vez empieza desde el principio.",
          ]
        : ask === "boot"
          ? [
              "Arranque",
              boot !== "none" && span === "daily"
                ? "La primera del día sale completa; las demás, cortas."
                : "",
            ]
          : ask === "controls"
            ? ["Controles", machine?.name || own[name].name]
            : ask === "off"
              ? [
                  "¿Apagar el equipo?",
                  game?.live || keeps
                    ? "Antes se guarda la partida."
                    : place?.quit && place.act
                      ? "Lo que no hayas guardado en el juego se pierde."
                      : "",
                ]
              : ask === "again"
                ? [
                    "¿Reiniciar " + place!.title + "?",
                    "Se pierde lo que no hayas guardado.",
                  ]
                : ask === "quit"
                  ? [
                      "¿Cerrar " + place!.title + "?",
                      "Lo que no hayas guardado se pierde.",
                    ]
                  : whole
                    ? [label, note]
                    : part === "game"
                      ? [label, note]
                      : part === "recent" && !others.length
                        ? ["Recientes", "Aquí saldrán los juegos que abras."]
                        : part === "settings"
                          ? ["Ajustes", machine?.name || own[name].name]
                          : [parts[part], ""];
  const pictured =
    !ask && (whole || part === "game") ? (
      shown && it ? (
        <Face id={shown} key={shown} />
      ) : (
        place?.image && <Picture src={place.image} key={place.image} />
      )
    ) : undefined;
  const words = (
    <>
      <h2 className={heading[0]!.length > 24 ? "long" : undefined}>
        {heading[0]}
      </h2>
      {heading[1] && <p>{heading[1]}</p>}
      {pictured && !!place?.of && <Run of={(place.at || 0) / place.of} />}
    </>
  );
  const help = [
    ...(machine?.help || own[name].help),
    padded ? ["Select + Start", "Guía"] : ["G", "Guía"],
  ];
  const hints = grab
    ? [
        [["◀", "▶"], "Ajustar"],
        [[padded ? "A" : "Intro"], "Listo"],
      ]
    : [
        [
          [padded ? "A" : "Intro"],
          aside
            ? "Entrar"
            : row?.level !== undefined
              ? "Ajustar"
              : row?.turn
                ? "Cambiar"
                : "Elegir",
        ],
        [[padded ? "B" : "Esc"], ask ? "Volver" : "Cerrar"],
        ...(ask || style === "panel"
          ? []
          : [[padded ? ["LB", "RB"] : ["Q", "E"], "Sección"]]),
      ];
  const cell = (r: Item, i: number) => {
    const on = i === menu.cursor && !aside,
      Icon = icons[r.id];
    return (
      <React.Fragment key={(r.foot ? "foot" : r.part || "") + r.id}>
        {r.lead && <h3 className="lead">{r.lead}</h3>}
        {r.part && !r.foot && r.part !== rows[i - 1]?.part && (
          <h3 className={r.part}>{parts[r.part]}</h3>
        )}
        <button
          ref={on ? here : undefined}
          type="button"
          tabIndex={-1}
          className={
            [
              on && "on",
              r.level !== undefined && "dial",
              (r.game || r.image) && "game",
              r.brief && "brief",
              grab === r.id && "held",
            ]
              .filter(Boolean)
              .join(" ") || undefined
          }
          aria-current={on || undefined}
          onPointerMove={(e) => {
            if (!pointed(e)) return;
            step(false);
            if (i !== menu.cursor) hold("");
            menu.point(i);
          }}
          onClick={(e) => {
            step(false);
            const bar = e.currentTarget.querySelector("i");
            if (!bar || !r.set) return menu.run(i);
            // En una barra cuenta dónde se toca.
            const b = bar.getBoundingClientRect();
            menu.point(i);
            if (e.clientY >= b.top - 14)
              r.set(Math.round(((e.clientX - b.left) / b.width) * 20) * 5);
          }}
        >
          {r.game ? (
            <Face id={r.id} />
          ) : r.image ? (
            <Picture src={r.image} run={r.run} key={r.image} />
          ) : (
            style === "ribbon" && Icon && <Icon aria-hidden="true" />
          )}
          <span>
            {r.text}
            {r.game && (!r.brief || style === "ribbon") && (
              <small>
                {half(r.id) && <em>A medias </em>}
                {[about(r.id).on, ago(r.game.at)].filter(Boolean).join(" · ")}
              </small>
            )}
          </span>
          {r.level !== undefined && (
            <i
              className={r.off ? "off" : undefined}
              style={{ "--v": r.level + "%" } as React.CSSProperties}
            />
          )}
          {r.value && <b>{r.value}</b>}
        </button>
      </React.Fragment>
    );
  };
  return createPortal(
    <div
      className={["mg", style, watching && "away"].filter(Boolean).join(" ")}
      data-part={spot}
      onClick={() => close()}
    >
      {style !== "service" && part === "recent" && rows[menu.cursor]?.game && (
        <Moment of={rows[menu.cursor].game!} />
      )}
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Menú guía"
        className={ask && "asking"}
        style={{ "--at": order.indexOf(part) } as React.CSSProperties}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="mg-parts"
          role="group"
          aria-label="Secciones"
          ref={tabs}
        >
          <p aria-hidden="true">
            <kbd>{padded ? "LB" : "Q"}</kbd>
          </p>
          {order.map((p, i) => (
            <button
              key={p}
              type="button"
              tabIndex={-1}
              data-part={p}
              style={{ "--i": i } as React.CSSProperties}
              aria-current={p === spot || undefined}
              className={
                p === spot ? (aside ? "here focus" : "here") : undefined
              }
              onClick={() => {
                to(p);
                step(false);
              }}
            >
              <span>{parts[p]}</span>
            </button>
          ))}
          <p aria-hidden="true">
            <kbd>{padded ? "RB" : "E"}</kbd>
          </p>
        </div>
        <div className="mg-body" key={style + part + ask}>
          <div className={pictured ? "mg-head pictured" : "mg-head"}>
            {pictured}
            {pictured ? <div>{words}</div> : words}
          </div>
          {ask === "controls" && (
            <dl>
              {help.map(([a, b]) => (
                <React.Fragment key={a}>
                  <dt>{own[name] ? a : a.toLowerCase()}</dt>
                  <dd>{own[name] ? b : b.toLowerCase()}</dd>
                </React.Fragment>
              ))}
            </dl>
          )}
          <div
            className="mg-rows"
            ref={list}
            onScroll={(e) => fade(e.currentTarget)}
          >
            {rows.map((r, i) => !r.foot && cell(r, i))}
          </div>
          <p className="mg-said" role="status">
            {said}
          </p>
          {rows.some((r) => r.foot) && (
            <div className="mg-rows mg-foot">
              {rows.map((r, i) => r.foot && cell(r, i))}
            </div>
          )}
        </div>
        <p className="mg-keys" aria-hidden="true">
          {hints.map(([keys, what]) => (
            <span key={what as string}>
              {(keys as string[]).map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
              {what}
            </span>
          ))}
        </p>
      </section>
    </div>,
    document.body,
  );
}

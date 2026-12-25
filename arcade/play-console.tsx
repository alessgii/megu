import "@fontsource/press-start-2p/latin-400.css";
import React, { useEffect, useRef, useState } from "react";
import {
  BIOS,
  drawPanel,
  gamesOf,
  hasBios,
  parentOf,
  refreshRoms,
  shelfNote,
  shelfRows,
  shell,
  systems,
  titleOf,
  useRoms,
  type Panel,
  type Rom,
  type System,
} from "./consolas";
import { hushed, light, play, useInterruption, useKeys } from "./kit";
import { pads } from "./pads";
import type { Spot } from "./lcd";
import {
  leave,
  portrait,
  Room,
  Spots,
  touchy,
  useFit,
  useGamepad,
  useLook,
  useMenu,
  type Row,
} from "./room";

type Phase =
  | "shelf"
  | "card"
  | "remove"
  | "options"
  | "controls"
  | "load"
  | "play"
  | "pause"
  | "fail";
type Button =
  | "a"
  | "b"
  | "x"
  | "y"
  | "l"
  | "r"
  | "start"
  | "select"
  | "up"
  | "down"
  | "left"
  | "right";
// La consola en marcha, dentro de su marco: public/emu.js
type Machine = {
  log: string[];
  start: (o: object) => Promise<void>;
  press: (player: number, button: Button, down: boolean) => void;
  battery: () => Promise<Uint8Array | undefined>;
  snapshot: () => Promise<Uint8Array | undefined>;
  hold: (on: boolean) => void;
  freeze: (on: boolean, sound?: boolean) => void;
  volume: (on: boolean) => void;
  reset: () => void;
  close: () => void;
  cost: () => { frames: number; busy: number };
};
const arrows: Record<string, Button> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Enter: "start",
  ShiftLeft: "select",
  ShiftRight: "select",
};
// Por la posición de la tecla, para que sirva con cualquier distribución.
const pad: Record<string, Button> = {
  ...arrows,
  KeyX: "a",
  KeyZ: "b",
  KeyS: "x",
  KeyA: "y",
  KeyQ: "l",
  KeyW: "r",
};
// En Neo Geo: A y B abajo, C y D arriba.
const stick: Record<string, Button> = {
  ...arrows,
  KeyZ: "b",
  KeyX: "a",
  KeyA: "y",
  KeyS: "x",
  KeyQ: "l",
  KeyW: "r",
};
const gamepad: [number, Button][] = [
  [0, "b"],
  [1, "a"],
  [2, "y"],
  [3, "x"],
  [4, "l"],
  [5, "r"],
  [8, "select"],
  [9, "start"],
  [12, "up"],
  [13, "down"],
  [14, "left"],
  [15, "right"],
];
const raw = { "content-type": "application/octet-stream" };
async function bytes(url: string) {
  const r = await fetch(url);
  if (r.status === 204) return;
  if (!r.ok)
    throw new Error(
      (await r.json().catch(() => ({}))).error || "No se pudo leer el juego",
    );
  return new Uint8Array(await r.arrayBuffer());
}
const keep = (rom: Rom, kind: string, body: Uint8Array) =>
  fetch(`/partidas/${rom.system}/${encodeURIComponent(rom.file)}/${kind}`, {
    method: "PUT",
    headers: raw,
    body: body as BodyInit,
  });
const wrap = (s: string, n: number) => {
  const lines = [""];
  for (const w of s.split(" ")) {
    const last = lines.length - 1;
    if (lines[last] && (lines[last] + " " + w).length > n) lines.push(w);
    else lines[last] += (lines[last] && " ") + w;
  }
  return lines;
};

export default function ConsoleGame({
  system,
  active,
  leaving,
}: {
  system: System;
  active: boolean;
  leaving: boolean;
}) {
  const it = systems[system],
    [W, H] = it.screen,
    look = useLook(system),
    roms = useRoms();
  const [phase, enter] = useState<Phase>("shelf"),
    [back, from] = useState<"shelf" | "pause">("shelf"),
    [picked, pick] = useState<Rom>(),
    [running, run] = useState(false),
    [done, progress] = useState<number>(),
    [notice, tell] = useState(""),
    [saving, busy] = useState(false),
    [over, hover] = useState(false),
    [spots, place] = useState<Spot[]>([]),
    [ready, prepare] = useState(false),
    [font, typeset] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    frame = useRef<HTMLIFrameElement>(null),
    input = useRef<HTMLInputElement>(null),
    machine = useRef<Machine>(undefined),
    // Cada arranque tiene su número: lo que llegue tarde de otro no cuenta.
    turn = useRef(0),
    stored = useRef<Uint8Array>(undefined),
    now = useRef(phase);
  now.current = phase;
  const go = (p: Phase) => {
    now.current = p;
    enter(p);
  };

  // ---------- Encender, guardar y apagar ----------
  async function boot(rom: Rom, fresh: boolean) {
    const mine = ++turn.current,
      late = () => mine !== turn.current;
    pick(rom);
    tell("");
    progress(undefined);
    go("load");
    let watch = 0;
    try {
      const status = async () =>
        (await fetch("/motor/" + it.core)).json() as Promise<{
          ready: boolean;
          done: number;
          release: string;
        }>;
      const first = await status(),
        base = `/motor/${it.core}/${first.release}/`;
      if (!first.ready) {
        // La primera vez se baja el motor de esta consola.
        progress(0);
        watch = window.setInterval(
          () => void status().then((s) => !late() && progress(s.done)),
          500,
        );
        const r = await fetch(base + it.core + "_libretro.js");
        clearInterval(watch);
        if (!r.ok)
          throw new Error(
            (await r.json().catch(() => ({}))).error ||
              "No se pudo bajar el motor",
          );
        if (late()) return;
        progress(undefined);
      }
      const parts = [
        rom,
        ...(system === "neo"
          ? (roms || []).filter(
              (r) =>
                r.system === "neo" &&
                (r.as === BIOS || r.as === parentOf(rom.as)),
            )
          : []),
      ];
      const [saved, left, ...files] = await Promise.all([
        bytes(`/partidas/${system}/${encodeURIComponent(rom.file)}/srm`),
        fresh
          ? undefined
          : bytes(`/partidas/${system}/${encodeURIComponent(rom.file)}/state`),
        ...parts.map((r) =>
          bytes(`/roms/${system}/${encodeURIComponent(r.file)}`),
        ),
      ]);
      if (late()) return;
      stored.current = saved;
      const awake = new Promise<void>((yes, no) => {
        const heard = (e: MessageEvent) => {
          if (e.source !== frame.current?.contentWindow || e.data !== "consola")
            return;
          window.removeEventListener("message", heard);
          yes();
        };
        window.addEventListener("message", heard);
        setTimeout(() => {
          window.removeEventListener("message", heard);
          no(new Error("La consola no arrancó"));
        }, 15000);
      });
      run(true);
      await awake;
      if (late()) return;
      const m = (frame.current!.contentWindow as Window & { consola: Machine })
        .consola;
      machine.current = m;
      const small = /\.gbc?$/i.test(rom.as);
      await m.start({
        core: it.core,
        base,
        files: parts.map((r, i) => ({ name: r.as, data: files[i] })),
        width: small ? 160 : W,
        height: small ? 144 : H,
        options: { ...it.options, ...(light() && it.lean) },
        saved,
        left,
      });
      // Un par de cuadros para que haya imagen, o para saber que falta algo.
      await new Promise((r) => setTimeout(r, 250));
      if (late()) return;
      if (
        system === "neo" &&
        !m.log.some((l) => l.includes("was successfully started"))
      ) {
        // El motor nombra cada pieza que echa en falta.
        const lost = m.log.flatMap(
            (l) =>
              /ROM at index \d+ with name (\S+) .*is required/.exec(l)?.[1] ||
              [],
          ),
          bios = lost.filter((f) =>
            /^(sp-|sp1|sm1|sfix|000-lo|vs-|uni-)/.test(f),
          ),
          own = lost.filter((f) => !bios.includes(f));
        throw new Error(
          !lost.length
            ? "FBNeo no conoce este juego: el .zip debe llamarse como su romset"
            : own.length
              ? `A ${rom.file} le ${own.length > 1 ? "faltan " + own.length + " archivos" : "falta un archivo"} (${own[0]}). Hace falta el romset de FBNeo`
              : hasBios()
                ? "A neogeo.zip le falta " + bios[0]
                : "Falta neogeo.zip, la BIOS de Neo Geo",
        );
      }
      if (hushed()) m.volume(false);
      if (now.current === "load") {
        // Si mientras arrancaba se cambió de ventana, espera en pausa.
        if (document.hidden) {
          go("play");
          void halt();
        } else go("play");
      }
    } catch (e) {
      clearInterval(watch);
      if (late()) return;
      off();
      tell(e instanceof Error ? e.message : "No se pudo abrir el juego");
      go("fail");
    }
  }
  const off = () => {
    turn.current++;
    machine.current?.close();
    machine.current = undefined;
    run(false);
  };
  // Guarda la pila del cartucho y el punto exacto; después se congela del todo.
  const writing = useRef<Promise<void>>(undefined);
  function halt() {
    const m = machine.current,
      rom = picked;
    if (!m || !rom || now.current !== "play") return;
    release();
    go("pause");
    menu.pause.point(0);
    m.hold(true);
    m.volume(false);
    busy(true);
    writing.current = (async () => {
      try {
        const cart = await m.battery(),
          point = await m.snapshot();
        await Promise.all([
          cart && keep(rom, "srm", cart),
          point && keep(rom, "state", point),
        ]);
        void refreshRoms();
      } catch {
      } finally {
        if (machine.current === m && now.current !== "play") m.freeze(true);
        busy(false);
      }
    })();
  }
  async function resume() {
    await writing.current;
    const m = machine.current;
    if (!m) return go("shelf");
    m.freeze(false, !hushed());
    m.hold(false);
    m.volume(!hushed());
    go("play");
  }
  // El juego sigue abierto en «pausa» hasta que se ha guardado.
  async function finish(then: () => void) {
    await writing.current;
    off();
    then();
  }
  // De vez en cuando se guarda la pila, por si se va la luz.
  useEffect(() => {
    if (phase !== "play") return;
    const t = setInterval(async () => {
      const m = machine.current,
        rom = picked,
        cart = await m?.battery();
      if (!cart || !rom || machine.current !== m) return;
      const old = stored.current;
      if (
        old &&
        old.length === cart.length &&
        cart.every((v, i) => v === old[i])
      )
        return;
      stored.current = cart.slice();
      void keep(rom, "srm", cart).catch(() => {});
    }, 30000);
    return () => clearInterval(t);
  }, [phase, picked]);
  useEffect(() => {
    const broken = (e: MessageEvent) => {
      if (
        e.source !== frame.current?.contentWindow ||
        e.data !== "consola-rota"
      )
        return;
      off();
      tell("El juego se ha parado: puede que el archivo esté dañado");
      go("fail");
    };
    window.addEventListener("message", broken);
    return () => window.removeEventListener("message", broken);
  }, []);
  useEffect(
    () => () => {
      // Lo que se estuviera guardando termina antes de soltar la consola.
      const m = machine.current;
      turn.current++;
      m?.close();
    },
    [],
  );
  useInterruption(() => void halt(), active);
  useEffect(() => {
    if (leaving) go("shelf");
  }, [leaving]);

  // ---------- Agregar juegos ----------
  async function add(list: Iterable<File>) {
    const all = [...list];
    if (!all.length) return;
    go("shelf");
    const wrong: string[] = [];
    let good = 0,
      other = "";
    for (const [i, f] of all.entries()) {
      tell(
        "Copiando " + (all.length > 1 ? i + 1 + " de " + all.length : f.name),
      );
      try {
        const r = await fetch("/roms/" + encodeURIComponent(f.name), {
            method: "PUT",
            headers: raw,
            body: f,
          }),
          d = await r.json();
        if (!r.ok) throw new Error(d.error);
        good++;
        if (d.system !== system) other = systems[d.system as System].name;
      } catch (e) {
        wrong.push(
          e instanceof Error && e.message ? e.message : "No se pudo copiar",
        );
      }
    }
    await refreshRoms();
    tell(wrong[0] || (other ? "Guardado en " + other : ""));
    play(good ? "bonus" : "lose");
  }
  async function discard() {
    if (picked)
      await fetch(`/roms/${system}/${encodeURIComponent(picked.file)}`, {
        method: "DELETE",
      });
    await refreshRoms();
    menu.shelf.point(0);
    go("shelf");
  }

  // ---------- Menús ----------
  const open = (p: "shelf" | "pause") => {
    from(p);
    menu.options.point(0);
    go("options");
  };
  const rows: Record<"shelf" | "card" | "remove" | "options" | "pause", Row[]> =
    {
      shelf: shelfRows(system).map((r) => ({
        ...r,
        act: () => {
          if (r.id === "add") input.current?.click();
          else if (r.id === "options") open("shelf");
          else if (r.id === "leave") leave();
          else {
            tell("");
            pick(gamesOf(system).find((g) => "rom:" + g.file === r.id));
            menu.card.point(0);
            go("card");
          }
        },
      })),
      card: [
        ...(picked?.left
          ? [
              { id: "go", text: "Seguir", act: () => boot(picked, false) },
              {
                id: "fresh",
                text: "Desde el principio",
                act: () => boot(picked, true),
              },
            ]
          : [
              {
                id: "go",
                text: "Jugar",
                act: () => picked && boot(picked, true),
              },
            ]),
        {
          id: "remove",
          text: "Quitar juego",
          act: () => {
            menu.remove.point(0);
            go("remove");
          },
        },
        { id: "back", text: "Volver", act: () => go("shelf") },
      ],
      remove: [
        { id: "no", text: "No, dejarlo", act: () => go("card") },
        { id: "yes", text: "Quitar", act: () => void discard() },
      ],
      options: [
        ...look.rows,
        { id: "controls", text: "Controles", act: () => go("controls") },
        { id: "back", text: "Volver", act: () => go(back) },
      ],
      pause: [
        { id: "resume", text: "Seguir", act: () => void resume() },
        {
          id: "again",
          text: "Reiniciar",
          act: () =>
            void resume().then(() => {
              machine.current?.reset();
            }),
        },
        { id: "options", text: "Opciones", act: () => open("pause") },
        {
          id: "other",
          text: "Otro juego",
          act: () =>
            void finish(() => {
              go("shelf");
            }),
        },
        { id: "leave", text: "Al estante", act: () => void finish(leave) },
      ],
    };
  const menu = {
    shelf: useMenu(rows.shelf, leave),
    card: useMenu(rows.card, () => go("shelf")),
    remove: useMenu(rows.remove, () => go("card")),
    options: useMenu(rows.options, () => go(back)),
    pause: useMenu(rows.pause, () => void resume()),
  };
  const list = phase in menu ? (phase as keyof typeof menu) : undefined;

  // ---------- Mandos ----------
  const held = useRef(new Set<string>());
  const press = (player: number, button: Button, down: boolean) => {
    const id = player + button;
    if (held.current.has(id) === down) return;
    if (down) held.current.add(id);
    else held.current.delete(id);
    machine.current?.press(player, button, down);
  };
  const release = () => {
    for (const id of [...held.current])
      press(Number(id[0]), id.slice(1) as Button, false);
  };
  useKeys((key, e) => {
    if (phase === "play") {
      if (key === "Escape" || key === "p") {
        if (!e.repeat) halt();
        return true;
      }
      const b = (system === "neo" ? stick : pad)[e.code];
      if (b) press(0, b, true);
      return !!b;
    }
    if (phase === "controls") {
      if (!e.repeat) go("options");
      return true;
    }
    if (phase === "fail") {
      if (!e.repeat) go("shelf");
      return true;
    }
    if (phase === "load") {
      if (key !== "Escape" && key !== "z") return true;
      off();
      go("card");
      return true;
    }
    if (key === "Delete" && phase === "shelf") {
      const r = rows.shelf[menu.shelf.cursor];
      if (r?.id.startsWith("rom:")) {
        pick(gamesOf(system).find((g) => "rom:" + g.file === r.id));
        menu.remove.point(0);
        go("remove");
      }
      return true;
    }
    return list ? menu[list].key(key) : false;
  }, active);
  useEffect(() => {
    if (phase !== "play") return;
    const up = (e: KeyboardEvent) => {
      const b = (system === "neo" ? stick : pad)[e.code];
      if (b) press(0, b, false);
    };
    window.addEventListener("keyup", up);
    // Los mandos se leen una vez por cuadro: uno por jugador.
    let id = 0,
      stirred = 0,
      stale: Set<string> | undefined;
    const before = new Set<string>();
    const read = () => {
      const all = pads(),
        on = new Set<string>();
      all.slice(0, 2).forEach((p, player) => {
        for (const [i, b] of gamepad) if (p.pressed(i)) on.add(player + b);
        const { x, y } = p;
        if (x < -0.5) on.add(player + "left");
        if (x > 0.5) on.add(player + "right");
        if (y < -0.5) on.add(player + "up");
        if (y > 0.5) on.add(player + "down");
        if (
          p.pressed(16) ||
          (on.has(player + "start") && on.has(player + "select"))
        )
          on.add("pause");
      });
      // El botón con el que se eligió «Seguir» no cuenta hasta soltarlo.
      stale ??= new Set(on);
      for (const x of stale)
        if (on.has(x)) on.delete(x);
        else stale.delete(x);
      if (on.has("pause")) return halt();
      for (const x of on)
        if (!before.has(x)) {
          before.add(x);
          press(Number(x[0]), x.slice(1) as Button, true);
        }
      for (const x of before)
        if (!on.has(x)) {
          before.delete(x);
          press(Number(x[0]), x.slice(1) as Button, false);
        }
      // Jugar con el mando también es estar delante: el protector no sale.
      if (on.size && performance.now() - stirred > 5000) {
        stirred = performance.now();
        window.dispatchEvent(new Event("megu-wake"));
      }
      id = all.length
        ? requestAnimationFrame(read)
        : window.setTimeout(read, 500);
    };
    read();
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(id);
      window.removeEventListener("keyup", up);
      release();
    };
  }, [phase]);
  useGamepad(
    { a: "Enter", b: "Escape", start: "Enter", x: "Delete" },
    active && phase !== "play",
  );

  // ---------- Pantalla ----------
  useEffect(() => {
    void document.fonts.load('8px "Press Start 2P"').then(() => typeset(true));
  }, []);
  const wide = Math.floor(W / 8) - 3;
  const panel: Panel | undefined =
    phase === "play"
      ? undefined
      : phase === "controls"
        ? { title: "Controles", rows: [], cursor: 0, table: it.help }
        : phase === "load"
          ? {
              title: picked ? titleOf(picked).slice(0, wide) : "",
              rows: [],
              cursor: 0,
              done,
              note:
                done === undefined
                  ? ["ENCENDIENDO"]
                  : [
                      "BAJANDO EL MOTOR " + Math.round(done * 100) + "%",
                      "SOLO LA PRIMERA VEZ",
                    ],
            }
          : phase === "fail"
            ? {
                title: "No se pudo abrir",
                rows: [{ id: "ok", text: "Volver" }],
                cursor: 0,
                note: wrap(notice, wide),
              }
            : {
                title: {
                  shelf: it.brand,
                  card: picked ? titleOf(picked).slice(0, wide) : "",
                  remove: "¿Quitar el juego?",
                  options: "Opciones",
                  pause: "Pausa",
                }[list!],
                rows: rows[list!],
                cursor: menu[list!].cursor,
                over: phase === "pause",
                note:
                  phase === "shelf"
                    ? notice
                      ? wrap(notice, wide).slice(0, 2)
                      : shelfNote(system)
                    : phase === "remove"
                      ? ["TU PARTIDA SE CONSERVA"]
                      : [],
              };
  const seen = JSON.stringify([panel, roms, font]);
  useEffect(() => {
    const c = canvas.current!.getContext("2d")!;
    if (panel) place(drawPanel(c, system, panel));
    else {
      c.clearRect(0, 0, W, H);
      place([]);
    }
    prepare(true);
  }, [seen]);
  const tall = portrait(),
    touch = touchy(),
    whole = look.frame === "console" && !(touch && tall);
  const fit = useFit(W, H, (w, h) =>
    whole
      ? [(w * 0.98 * it.hole[2]) / it.w, (h * 0.98 * it.hole[3]) / it.h]
      : touch
        ? tall
          ? [w, h * 0.52]
          : [w - 340, h]
        : [w, h],
  );
  const u = fit.w / it.hole[2];
  const names: Record<string, string> = { ok: "Volver" };
  if (list)
    for (const r of rows[list])
      names[r.id] =
        r.text + (r.value && r.value !== "II" ? ": " + r.value : "");
  const key = (b: Button, text: string) => (
    <button
      key={b}
      type="button"
      tabIndex={-1}
      className={"key-" + b}
      aria-label={"Botón " + text}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        press(0, b, true);
      }}
      onPointerUp={() => press(0, b, false)}
      onPointerCancel={() => press(0, b, false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {text}
    </button>
  );
  const steer = (e: React.PointerEvent<HTMLElement>, on: boolean) => {
    const r = e.currentTarget.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width - 0.5,
      y = (e.clientY - r.top) / r.height - 0.5;
    press(0, "left", on && x < -0.14);
    press(0, "right", on && x > 0.14);
    press(0, "up", on && y < -0.14);
    press(0, "down", on && y > 0.14);
  };
  return (
    <Room
      game={"consola " + system}
      name={it.name}
      frame={look.frame}
      effects={look.effects}
      style={
        {
          "--w": fit.w + "px",
          "--h": fit.h + "px",
          "--u": u + "px",
          "--body": it.body,
          "--deep": it.colors[1],
          "--tone": it.colors[0],
        } as React.CSSProperties
      }
    >
      <div
        className={
          "emu" + (touch ? " touch" : "") + (phase === "play" ? " on" : "")
        }
        onDragOver={(e) => {
          e.preventDefault();
          hover(true);
        }}
        onDragLeave={() => hover(false)}
        onDrop={(e) => {
          e.preventDefault();
          hover(false);
          if (!running) void add(e.dataTransfer.files);
        }}
      >
        <div
          className={"stage" + (over ? " over" : "")}
          data-screen
          data-ready={ready || undefined}
          data-phase={phase}
          data-saving={saving || undefined}
          onPointerDown={(e) => {
            if (phase === "controls") go("options");
            else if (phase === "play" && e.pointerType === "mouse") halt();
          }}
        >
          {running && (
            <iframe
              ref={frame}
              src="/emu.html"
              title={picked ? titleOf(picked) : it.name}
              tabIndex={-1}
              className={
                phase === "load" || leaving || (list && list !== "pause")
                  ? "away"
                  : undefined
              }
            />
          )}
          <canvas
            ref={canvas}
            width={W}
            height={H}
            role="img"
            aria-label={
              phase === "play"
                ? "Jugando a " + (picked ? titleOf(picked) : "")
                : [
                    panel?.title,
                    ...(phase === "shelf" || phase === "fail"
                      ? panel?.note || []
                      : []),
                  ].join(". ")
            }
          />
          <Spots
            size={[W, H]}
            spots={spots}
            names={names}
            over={(id) =>
              list && menu[list].point(rows[list].findIndex((r) => r.id === id))
            }
            run={(id) => {
              if (phase === "fail") go("shelf");
              else if (list)
                menu[list].run(rows[list].findIndex((r) => r.id === id));
            }}
          />
        </div>
        {whole && (
          <div
            className="emu-shell"
            style={{
              left: `calc(50% - ${(it.hole[0] + it.hole[2] / 2) * u}px)`,
              top: `calc(50% - ${(it.hole[1] + it.hole[3] / 2) * u}px)`,
              width: it.w * u,
            }}
            dangerouslySetInnerHTML={{ __html: shell(system) }}
          />
        )}
        {touch && phase === "play" && (
          <>
            <div
              className="emu-cross"
              role="group"
              aria-label="Cruceta"
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                steer(e, true);
              }}
              onPointerMove={(e) =>
                e.currentTarget.hasPointerCapture(e.pointerId) && steer(e, true)
              }
              onPointerUp={(e) => steer(e, false)}
              onPointerCancel={(e) => steer(e, false)}
            >
              <i />
            </div>
            <div className="emu-fire">
              {system === "neo"
                ? [key("b", "A"), key("a", "B"), key("y", "C"), key("x", "D")]
                : [
                    key("b", "B"),
                    key("a", "A"),
                    ...(system === "super"
                      ? [key("y", "Y"), key("x", "X")]
                      : []),
                  ]}
            </div>
            <div className="emu-keys">
              {system !== "neo" && [key("l", "L"), key("r", "R")]}
              {key("select", system === "neo" ? "Moneda" : "Select")}
              {key("start", "Start")}
              <button type="button" onClick={() => halt()}>
                Menú
              </button>
            </div>
          </>
        )}
      </div>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={it.accept}
        onChange={(e) => {
          const files = [...(e.target.files || [])];
          e.target.value = "";
          void add(files);
        }}
      />
    </Room>
  );
}

import "@fontsource/press-start-2p/latin-400.css";
import React, { useEffect, useRef, useState } from "react";
import {
  BIOS,
  begin,
  drawPanel,
  gamesOf,
  hasBios,
  parentOf,
  refreshRoms,
  shell,
  systems,
  titleOf,
  useRoms,
  type Panel,
  type Rom,
  type System,
} from "./sistemas-arcade";
import {
  force,
  hushed,
  light,
  useChange,
  useInterruption,
  useKeys,
} from "./kit";
import { moment, useSession } from "./session";
import { pads, plugged } from "./pads";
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

type Phase = "options" | "controls" | "load" | "play" | "pause" | "fail";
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
  picture: () => Promise<string | undefined>;
  hold: (on: boolean) => void;
  freeze: (on: boolean, sound?: boolean) => void;
  loud: (v: number) => void;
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
const shelfOf = (rom: Rom) =>
  `/partidas/${rom.system}/${encodeURIComponent(rom.file)}/`;
async function keep(rom: Rom, kind: string, body: Uint8Array) {
  const r = await fetch(shelfOf(rom) + kind, {
    method: "PUT",
    headers: raw,
    body: body as BodyInit,
  });
  if (!r.ok) throw new Error("No se pudo guardar");
}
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
  rom: file,
  active,
  leaving,
}: {
  system: System;
  // El archivo elegido en el estante.
  rom: string;
  active: boolean;
  leaving: boolean;
}) {
  const it = systems[system],
    [W, H] = it.screen,
    look = useLook(system),
    roms = useRoms();
  const [phase, enter] = useState<Phase>("load"),
    picked = gamesOf(system).find((r) => r.file === file),
    [running, run] = useState(false),
    [done, progress] = useState<number>(),
    [notice, tell] = useState(""),
    [saving, busy] = useState(false),
    [spots, place] = useState<Spot[]>([]),
    [ready, prepare] = useState(false),
    [font, typeset] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    frame = useRef<HTMLIFrameElement>(null),
    machine = useRef<Machine>(undefined),
    // Cada arranque tiene su número: lo que llegue tarde de otro no cuenta.
    turn = useRef(0),
    stored = useRef<Uint8Array>(undefined),
    now = useRef(phase),
    front = useRef(active);
  now.current = phase;
  front.current = active;
  const go = (p: Phase) => {
    now.current = p;
    enter(p);
  };

  // ---------- Encender, guardar y apagar ----------
  async function boot(rom: Rom, fresh: boolean) {
    const mine = ++turn.current,
      late = () => mine !== turn.current;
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
      m.loud(force());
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
        // Si mientras arrancaba se cambió de ventana o se abrió algo encima, espera en pausa.
        if (document.hidden || !front.current) {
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
  const writing = useRef<Promise<boolean>>(undefined),
    // Lo que falta por llegar al disco, para poder repetirlo.
    unsent = useRef<() => Promise<unknown>>(undefined),
    [lost, lose] = useState(false);
  // Si no se pudo guardar, lo intenta otra vez.
  async function saved() {
    if (await writing.current) return true;
    const send = unsent.current;
    if (!send) return false;
    writing.current = send().then(
      () => ((unsent.current = undefined), true),
      () => false,
    );
    return writing.current;
  }
  function halt() {
    const m = machine.current,
      rom = picked;
    if (!m || !rom || now.current !== "play") return;
    release();
    go("pause");
    lose(false);
    unsent.current = undefined;
    menu.pause.point(0);
    m.volume(false);
    busy(true);
    writing.current = (async () => {
      try {
        // Un cuadro más, para la imagen del momento, y la consola se detiene.
        moment(system + "/" + rom.file, await m.picture());
        m.hold(true);
        const cart = await m.battery(),
          point = await m.snapshot();
        if (!point) return false;
        const send = () =>
          Promise.all([
            cart && keep(rom, "srm", cart),
            keep(rom, "state", point),
          ]);
        unsent.current = send;
        await send();
        unsent.current = undefined;
        void refreshRoms();
        return true;
      } catch {
        return false;
      } finally {
        if (machine.current === m && now.current !== "play") m.freeze(true);
        busy(false);
      }
    })();
  }
  // Mientras acaba de guardarse la partida, el menú de pausa ya no se ve ni responde.
  const [returning, wait] = useState(false),
    call = useRef(0);
  async function resume() {
    const mine = ++call.current;
    wait(true);
    await writing.current;
    // Entretanto se ha abierto la guía o se ha cambiado de ventana.
    if (mine !== call.current) return;
    wait(false);
    const m = machine.current;
    if (!m) return leave();
    m.freeze(false, !hushed());
    m.hold(false);
    m.volume(!hushed());
    go("play");
  }
  // El juego sigue abierto en «pausa» hasta que se ha guardado.
  async function finish() {
    if (lost || (await saved())) return leave();
    lose(true);
    menu.pause.point(0);
  }
  useSession({
    playing: phase === "play" || phase === "load" || returning,
    live: running && phase !== "load" && phase !== "fail",
    resume: () => void (phase !== "load" && phase !== "fail" && resume()),
    restart: () =>
      void (
        phase !== "load" &&
        phase !== "fail" &&
        resume().then(() => machine.current?.reset())
      ),
    async save() {
      if (!machine.current || phase === "load") return;
      halt();
      if (!(await saved())) throw new Error();
    },
    async drop() {
      await writing.current;
      if (picked) await fetch(shelfOf(picked) + "state", { method: "DELETE" });
      await refreshRoms();
    },
  });
  useChange(() => machine.current?.loud(force()));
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
      // Solo cuenta como guardada si lo está: si falla, se repite a los 30 s.
      const copy = cart.slice();
      void keep(rom, "srm", copy).then(
        () => (stored.current = copy),
        () => {},
      );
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
  useInterruption(() => {
    call.current++;
    wait(false);
    halt();
  }, active);
  // Arranca cuando la cámara ha llegado y se sabe qué juegos hay.
  const begun = useRef(false);
  useEffect(() => {
    if (!active || !roms || begun.current) return;
    begun.current = true;
    if (!picked) {
      tell("Ese juego ya no está");
      return go("fail");
    }
    const fresh = begin.fresh === file || !picked.left;
    begin.fresh = "";
    void boot(picked, fresh);
  }, [active, roms]);

  // ---------- Menús ----------
  const rows: Record<"options" | "pause", Row[]> = {
    options: [
      ...look.rows,
      { id: "controls", text: "Controles", act: () => go("controls") },
      { id: "back", text: "Volver", act: () => go("pause") },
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
      {
        id: "options",
        text: "Opciones",
        act: () => {
          menu.options.point(0);
          go("options");
        },
      },
      { id: "leave", text: "Al estante", act: () => void finish() },
    ],
  };
  // Salir no puede perder la partida sin decirlo.
  if (lost)
    rows.pause = [
      {
        id: "retry",
        text: "Guardar otra vez",
        act: () => void saved().then((ok) => ok && lose(false)),
      },
      rows.pause[0],
      { id: "leave", text: "Salir sin guardar", act: () => void finish() },
    ];
  const menu = {
    options: useMenu(rows.options, () => go("pause")),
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
    if (returning) return true;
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
      if (!e.repeat) leave();
      return true;
    }
    if (phase === "load") {
      if (key !== "Escape" && key !== "z") return true;
      off();
      leave();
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
      all.forEach((p) => {
        const { player } = p;
        if (player > 1) return;
        for (const [i, b] of gamepad) if (p.pressed(i)) on.add(player + b);
        const { x, y } = p;
        if (x < -0.5) on.add(player + "left");
        if (x > 0.5) on.add(player + "right");
        if (y < -0.5) on.add(player + "up");
        if (y > 0.5) on.add(player + "down");
        // Juntos son la guía: el juego no los recibe.
        if (on.has(player + "start") && on.has(player + "select")) {
          on.delete(player + "start");
          on.delete(player + "select");
        }
      });
      // El botón con el que se eligió «Seguir» no cuenta hasta soltarlo.
      stale ??= new Set(on);
      for (const x of stale)
        if (on.has(x)) on.delete(x);
        else stale.delete(x);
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
      id = plugged()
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
    { a: "Enter", b: "Escape", start: "Enter" },
    active && phase !== "play" && !returning,
  );

  // ---------- Pantalla ----------
  useEffect(() => {
    void document.fonts.load('8px "Press Start 2P"').then(() => typeset(true));
  }, []);
  const wide = Math.floor(W / 8) - 3;
  const panel: Panel | undefined =
    phase === "play" ||
    returning ||
    (running && phase !== "load" && phase !== "fail" && (leaving || !active))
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
                title:
                  list === "options"
                    ? "Opciones"
                    : lost
                      ? "No se guardó"
                      : "Pausa",
                rows: rows[list!],
                cursor: menu[list!].cursor,
                over: phase === "pause",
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
      >
        <div
          className={"stage"}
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
                phase === "load" || phase === "options" || phase === "controls"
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
                    ...(phase === "fail" ? panel?.note || [] : []),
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
              if (phase === "fail") leave();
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
    </Room>
  );
}

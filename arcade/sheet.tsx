// Las opciones de una consola y del juego elegido, sobre el estante.
import React, { useEffect, useRef, useState } from "react";
import { navigate } from "../shared/route";
import {
  addRoms,
  begin,
  gamesOf,
  hasBios,
  putCover,
  refreshRoms,
  systems,
  titleOf,
  useRoms,
  type System,
} from "./sistemas-arcade";
import { play, useKeys } from "./kit";
import { isNative } from "./native";
import { pointed, useGamepad, useLook, useMenu, type Row } from "./room";

// Un mando no puede abrir la ventana de archivos: el navegador solo lo permite con teclado o ratón.
export const pointless =
  "Con el mando no se pueden elegir archivos: usa el teclado o el ratón";
// Los discos y los cartuchos de los juegos nativos no se copian desde la página.
export const howto = (system: string) =>
  system === "n64"
    ? "Pon tus cartuchos .z64 en data/roms/n64"
    : "Pon cada juego en su carpeta, en data/roms/ps1";
export const allowed = () => navigator.userActivation?.isActive !== false;

// En la consola van en mayúsculas; aquí solo las conservan los botones: «L1 / R1».
const calm = (text: string) =>
  text.replace(/\p{L}{3,}/gu, (w) => w.toLowerCase());

type Page = "main" | "remove" | "controls";
export default function Sheet({
  system,
  file,
  close,
  tell,
  browse,
  fresh,
  learn,
}: {
  system: System;
  file?: string;
  close: () => void;
  tell: (text: string) => void;
  browse: () => void;
  // Un juego nativo, sin su partida.
  fresh: (file: string) => void;
  learn: () => void;
}) {
  useRoms();
  const it = systems[system],
    rom = gamesOf(system).find((r) => r.file === file),
    look = useLook(system),
    [page, turn] = useState<Page>("main"),
    image = useRef<HTMLInputElement>(null);
  const go = (p: Page) => {
    turn(p);
    menu.point(0);
  };
  const about: Row[] = rom
      ? [
          ...(rom.left
            ? [
                {
                  id: "fresh",
                  text: "Jugar desde el principio",
                  act: () => {
                    close();
                    if (isNative(system)) return fresh(rom.file);
                    begin.fresh = rom.file;
                    navigate({ page: "Arcade", game: system, rom: rom.file });
                  },
                },
              ]
            : []),
          // Estas carpetas son de quien las puso: aquí no se cambian ni se borran.
          ...(isNative(system)
            ? []
            : ([
                {
                  id: "cover",
                  text: "Cambiar portada",
                  act: () =>
                    allowed() ? image.current?.click() : tell(pointless),
                },
                ...(rom.cover?.own
                  ? [
                      {
                        id: "uncover",
                        text: "Quitar mi portada",
                        act: () => void putCover(rom).then(tell),
                      },
                    ]
                  : []),
                { id: "remove", text: "Quitar juego", act: () => go("remove") },
              ] as Row[])),
        ]
      : [],
    general: Row[] = [
      { id: "add", text: "Agregar juego", act: browse },
      ...look.rows
        .filter((r) => !isNative(system) || r.id === "full")
        .map((r) =>
          r.id === "full" ? { ...r, text: "Pantalla completa" } : r,
        ),
      { id: "controls", text: "Controles", act: () => go("controls") },
    ],
    rows: Row[] =
      page === "main"
        ? [...about, ...general]
        : page === "remove"
          ? [
              { id: "no", text: "No, dejarlo", act: () => go("main") },
              {
                id: "yes",
                text: "Quitar",
                act: () => {
                  close();
                  void fetch(
                    `/roms/${system}/${encodeURIComponent(rom!.file)}`,
                    { method: "DELETE" },
                  ).then(refreshRoms);
                },
              },
            ]
          : [
              { id: "guide", text: "Asignar el botón guía", act: learn },
              { id: "back", text: "Volver", act: () => go("main") },
            ];
  const menu = useMenu(rows, () => (page === "main" ? close() : go("main")));
  useKeys((key, e) => {
    if (e.repeat && !key.startsWith("Arrow")) return true;
    if (key === "x" && page === "main") return (close(), true);
    return menu.key(key) || key === "Tab";
  }, true);
  useGamepad({ a: "Enter", b: "Escape", x: "Escape", start: "Enter" }, true);
  useEffect(() => play("turn"), []);
  const here = useRef<HTMLButtonElement>(null);
  useEffect(() => void here.current?.scrollIntoView({ block: "nearest" }));
  const line = (r: Row) => {
    const i = rows.indexOf(r),
      on = i === menu.cursor;
    return (
      <button
        key={r.id}
        ref={on ? here : undefined}
        type="button"
        tabIndex={-1}
        className={on ? "on" : undefined}
        aria-current={on || undefined}
        onPointerMove={(e) => pointed(e) && menu.point(i)}
        onClick={() => menu.run(i)}
      >
        <span>{r.text}</span>
        {r.value && <b>{r.value}</b>}
      </button>
    );
  };
  return (
    <div className="ma-veil" data-scene={system} onClick={close}>
      <section
        className="ma-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Opciones"
        onClick={(e) => e.stopPropagation()}
      >
        {page === "controls" ? (
          <>
            <h2>Controles</h2>
            <dl>
              {it.help.map(([a, b]) => (
                <React.Fragment key={a}>
                  <dt>{calm(a)}</dt>
                  <dd>{calm(b)}</dd>
                </React.Fragment>
              ))}
              <dt>Botón guía</dt>
              <dd>G, o Select + Start</dd>
            </dl>
            {rows.map(line)}
          </>
        ) : page === "remove" ? (
          <>
            <h2>¿Quitar {titleOf(rom!)}?</h2>
            <p>Se borra el juego. Tu partida se conserva.</p>
            {rows.map(line)}
          </>
        ) : (
          <>
            {!!about.length && <h2>{titleOf(rom!)}</h2>}
            {rows.filter((r) => about.includes(r)).map(line)}
            <h2>{it.name}</h2>
            {system === "neo" && !hasBios() && (
              <p>
                Falta neogeo.zip, la BIOS de Neo Geo. Agrégala como un juego.
              </p>
            )}
            {rows.filter((r) => general.includes(r)).map(line)}
          </>
        )}
        <input
          ref={image}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f && rom) void putCover(rom, f).then(tell);
          }}
        />
      </section>
    </div>
  );
}
export async function add(list: Iterable<File>, tell: (text: string) => void) {
  const all = [...list];
  if (!all.length) return;
  // Un disco son varios archivos y cientos de megas: no se copia para luego rechazarlo.
  if (all.some((f) => /\.(cue|iso|bin|chd|pbp|m3u)$/i.test(f.name)))
    return tell(howto("ps1"));
  if (all.some((f) => /\.(z64|n64|v64)$/i.test(f.name)))
    return tell(howto("n64"));
  const { good, said } = await addRoms(all, tell);
  tell(said);
  play(good ? "bonus" : "lose");
}

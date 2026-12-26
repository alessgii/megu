import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, Dices, LoaderCircle, WifiOff } from "lucide-react";
import { useApp } from "../shared/app";
import type { Anime } from "../shared/catalog";
import { Cover } from "../shared/cover";
import { follows } from "./home";
import { display } from "../shared/series";
import { api, Blank, clock, formats, genres, Posters, title } from "../shared/shared";

type Filters = {
  genres: string[];
  year: number;
  season: string;
  format: string;
  status: string;
  sort: string;
};
const fresh: Filters = {
  genres: [],
  year: 0,
  season: "",
  format: "",
  status: "",
  sort: "TRENDING_DESC",
};
// Se conserva al abrir una ficha y volver.
let memory = {
  filters: fresh,
  list: [] as Anime[],
  page: 0,
  more: true,
  hide: true,
};
export function explore(change: Partial<Filters>) {
  memory = {
    ...memory,
    filters: { ...fresh, sort: "POPULARITY_DESC", ...change },
    list: [],
    page: 0,
    more: true,
  };
}
const sorts = {
  TRENDING_DESC: "Lo que se habla ahora",
  POPULARITY_DESC: "Más populares",
  SCORE_DESC: "Mejor valorados",
  START_DATE_DESC: "Más recientes",
};
const seasons = {
  WINTER: "Invierno",
  SPRING: "Primavera",
  SUMMER: "Verano",
  FALL: "Otoño",
};

export function Explore() {
  const { d, items, online, open, go, meet, msg, done } = useApp();
  const [state, set] = useState(memory),
    [busy, wait] = useState(false),
    [rolling, roll] = useState(false),
    [error, fail] = useState("");
  const turn = useRef(0);
  const update = (change: Partial<typeof memory>) =>
    set((old) => (memory = { ...old, ...change }));
  const { filters, list, hide } = state;
  const known = (a: Anime) =>
    !!d.p.flags[a.id]?.status || !!d.p.flags[a.id]?.list || done.has(a.id);
  const shown = hide ? list.filter((a) => !known(a)) : list;
  async function load(page: number, base: Anime[], f = filters) {
    const mine = ++turn.current;
    wait(true);
    fail("");
    try {
      let list = base,
        more = true,
        visible = 0;
      // Si casi todo está ya en la lista, sigue buscando para no mostrar una página vacía.
      for (let tries = 0; more && visible < 12 && tries < 4; tries++, page++) {
        const r = await api("explore", { ...f, page });
        if (mine !== turn.current) return;
        meet(r.media);
        const news = (r.media as Anime[]).filter(
          (a) => !list.some((x) => x.id === a.id),
        );
        visible += hide ? news.filter((a) => !known(a)).length : news.length;
        list = [...list, ...news];
        more = r.more;
        update({ list, page, more });
      }
    } catch (e: any) {
      if (mine === turn.current) fail(e.message);
    } finally {
      if (mine === turn.current) wait(false);
    }
  }
  useEffect(() => {
    if (online && !memory.list.length) void load(1, []);
  }, [online]);
  const choose = (change: Partial<Filters>) => {
    const next = { ...filters, ...change };
    update({ filters: next, list: [], page: 0, more: true });
    void load(1, [], next);
  };
  // Un título bien valorado, al azar, que no esté en la lista.
  async function surprise() {
    roll(true);
    try {
      for (let i = 0; i < 4; i++) {
        const r = await api("explore", {
          ...filters,
          sort: "POPULARITY_DESC",
          // Con filtros hay menos páginas: se acerca al principio en cada intento.
          page: 1 + Math.floor((Math.random() * 24) / (i + 1) ** 2),
        });
        const good = (r.media as Anime[]).filter(
          (a) =>
            !known(a) &&
            a.averageScore >= 70 &&
            a.status !== "NOT_YET_RELEASED",
        );
        if (!good.length) continue;
        meet(good);
        open(good[Math.floor(Math.random() * good.length)].id);
        return;
      }
      msg("No encontré nada nuevo con esos filtros. Prueba a quitar alguno.");
    } catch (e: any) {
      msg(e.message);
    } finally {
      roll(false);
    }
  }
  const select = (
    label: string,
    value: string | number,
    options: [string | number, string][],
    pick: (v: string) => void,
  ) => (
    <select
      aria-label={label}
      value={value}
      className={value ? "chosen" : ""}
      onChange={(e) => pick(e.target.value)}
    >
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
  const year = new Date().getFullYear();
  if (!online && !list.length)
    return (
      <main>
        <h1>Explorar</h1>
        <Offline />
      </main>
    );
  return (
    <main>
      <div className="row heading">
        <h1>Explorar</h1>
        <span />
        <button onClick={() => go("Calendario")}>
          <CalendarDays /> Calendario
        </button>
        <button
          className="primary"
          disabled={rolling || !online}
          onClick={surprise}
        >
          {rolling ? <LoaderCircle className="spin" /> : <Dices />} Sorpréndeme
        </button>
      </div>
      <div className="chips genres" role="group" aria-label="Géneros">
        {Object.keys(genres)
          .filter((g) => g !== "Music")
          .map((g) => (
            <button
              key={g}
              disabled={!online}
              aria-pressed={filters.genres.includes(g)}
              onClick={() =>
                choose({
                  genres: filters.genres.includes(g)
                    ? filters.genres.filter((x) => x !== g)
                    : [...filters.genres, g],
                })
              }
            >
              {genres[g]}
            </button>
          ))}
      </div>
      <div className="row filters">
        {select("Orden", filters.sort, Object.entries(sorts), (sort) =>
          choose({ sort }),
        )}
        {select(
          "Año",
          filters.year,
          [
            [0, "Cualquier año"],
            ...Array.from({ length: year - 1979 }, (_, i): [number, string] => [
              year + 1 - i,
              String(year + 1 - i),
            ]),
          ],
          (v) => choose({ year: +v }),
        )}
        {select(
          "Estación",
          filters.season,
          [["", "Cualquier estación"], ...Object.entries(seasons)],
          (season) => choose({ season }),
        )}
        {select(
          "Formato",
          filters.format,
          [
            ["", "Todos los formatos"],
            ...["TV", "MOVIE", "OVA", "ONA", "SPECIAL"].map(
              (f): [string, string] => [f, formats[f]],
            ),
          ],
          (format) => choose({ format }),
        )}
        {select(
          "Emisión",
          filters.status,
          [
            ["", "En cualquier estado"],
            ["RELEASING", "En emisión"],
            ["FINISHED", "Terminados"],
            ["NOT_YET_RELEASED", "Por estrenar"],
          ],
          (status) => choose({ status }),
        )}
        <label className="check">
          <input
            type="checkbox"
            role="switch"
            checked={hide}
            onChange={() => update({ hide: !hide })}
          />
          Ocultar lo que ya conozco
        </label>
      </div>
      <div className="grid">
        <Posters list={shown.map((a) => items[a.id] || a)} />
        {busy &&
          Array.from({ length: 12 }, (_, i) => (
            <div className="ghost" key={"g" + i} aria-hidden="true" />
          ))}
      </div>
      <div className="further" role="status">
        {error ? (
          <>
            <p>{error}</p>
            <button onClick={() => load(state.page || 1, list)}>
              Reintentar
            </button>
          </>
        ) : (
          !busy &&
          (state.more ? (
            <button
              className="secondary"
              disabled={!online}
              onClick={() => load(state.page, list)}
            >
              Ver más
            </button>
          ) : (
            <p>
              {shown.length
                ? "Eso es todo con estos filtros."
                : "Nada nuevo con estos filtros."}
            </p>
          ))
        )}
      </div>
    </main>
  );
}
export function Offline() {
  const { go } = useApp();
  return (
    <Blank
      icon={<WifiOff />}
      title="Estás en modo sin conexión"
      text="Esto necesita internet y volverá solo cuando se recupere. Mientras tanto puedes ver lo descargado."
    >
      <button className="primary" onClick={() => go("Biblioteca")}>
        Ir a Biblioteca
      </button>
    </Blank>
  );
}

export function Calendar() {
  const { d, items, open, finished } = useApp();
  const midnight = (n: number) => {
    const x = new Date();
    return new Date(x.getFullYear(), x.getMonth(), x.getDate() + n);
  };
  const days = Array.from({ length: 14 }, (_, i) => midnight(i - 6));
  const [day, choose] = useState(() => midnight(0).toDateString()),
    [mine, only] = useState(false);
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = tabs.current,
      e = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (box && e)
      box.scrollLeft = e.offsetLeft - box.clientWidth / 2 + e.offsetWidth / 2;
  }, []);
  const rows = (d.season?.week || d.season?.today || [])
    .filter(
      (x) =>
        items[x.id] &&
        new Date(x.at).toDateString() === day &&
        (!mine || follows(d.p, x.id)),
    )
    .sort((a, b) => a.at - b.at);
  return (
    <main>
      <div className="row heading">
        <h1>Calendario</h1>
        <span />
        <label className="check">
          <input
            type="checkbox"
            role="switch"
            checked={mine}
            onChange={() => only(!mine)}
          />
          Solo lo que sigo
        </label>
      </div>
      <div className="days" role="group" aria-label="Día" ref={tabs}>
        {days.map((x, i) => (
          <button
            key={i}
            aria-pressed={x.toDateString() === day}
            onClick={() => choose(x.toDateString())}
          >
            <small>
              {i === 6
                ? "Hoy"
                : x.toLocaleDateString("es", { weekday: "short" })}
            </small>
            {x.getDate()}
          </button>
        ))}
      </div>
      {!rows.length && (
        <p>
          {mine
            ? "Nada de lo que sigues sale este día."
            : d.season?.week
              ? "No hay estrenos este día."
              : "El calendario se está preparando. Aparecerá en un momento."}
        </p>
      )}
      <div className="agenda">
        {rows.map((x) => {
          const a = items[x.id],
            k = x.id + ":1:" + x.ep;
          return (
            <button key={k} onClick={() => open(x.id)}>
              <time className={x.at <= Date.now() ? "past" : ""}>
                {clock(x.at)}
              </time>
              <Cover id={x.id} />
              <div>
                <strong>{title(a)}</strong>
                <small>
                  {display(items, k)}
                  {a.episodes === x.ep && " · Final"}
                  {x.ep === 1 && " · Estreno"}
                </small>
              </div>
              {finished(k) ? (
                <em>Visto</em>
              ) : (
                follows(d.p, x.id) && <em className="own">Lo sigues</em>
              )}
            </button>
          );
        })}
      </div>
      <p className="calm">
        Horas de emisión en Japón convertidas a la de tu equipo. Los proveedores
        pueden tardar un poco más.
      </p>
    </main>
  );
}

import React, { useEffect, useRef, useState } from "react";
import { FolderSearch, Heart, SearchX, WifiOff } from "lucide-react";
import { useApp } from "../shared/app";
import type { Anime } from "../shared/catalog";
import { popular } from "./carousel";
import { navigate } from "../shared/route";
import { api, Blank, Posters, statuses, title } from "../shared/shared";

const plainText = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const matches = (a: Anime, term: string) =>
  [...Object.values(a.title), ...a.synonyms].some(
    (t) => t && plainText(t).includes(plainText(term)),
  );

export function SearchPage({
  query,
  reload,
}: {
  query: string;
  reload: () => Promise<unknown>;
}) {
  const { items, online, msg } = useApp();
  const known = useRef(new Map<string, number[]>());
  const [results, result] = useState<number[]>([]),
    [busy, wait] = useState(false);
  useEffect(() => {
    const old = known.current.get(query);
    result(old || []);
    const ask = online && !!query && !old;
    wait(ask);
    if (!ask) return;
    let stop = false;
    const t = setTimeout(async () => {
      try {
        const ids = await api("search", { q: query });
        if (stop) return;
        await reload();
        known.current.set(query, ids);
        result(ids);
      } catch {
        if (!stop) msg("AniList no contesta. Estos son los que ya tenías.");
      } finally {
        if (!stop) wait(false);
      }
    }, 400);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [query, online]);
  const list = query
    ? [
        ...new Set([
          ...Object.values(items).filter((a) => matches(a, query)),
          ...results.map((i) => items[i]).filter(Boolean),
        ]),
      ]
    : popular.map((i) => items[i]).filter(Boolean);
  return (
    <main>
      <h1>Buscar</h1>
      <input
        autoFocus
        type="search"
        aria-label="Buscar anime"
        placeholder={
          online
            ? "Título en japonés, inglés o español"
            : "Buscar en lo que ya conoces"
        }
        value={query}
        onChange={(e) =>
          navigate({ page: "Buscar", query: e.target.value }, true)
        }
      />
      <p className="status" role="status">
        {busy
          ? "Buscando…"
          : query && list.length
            ? list.length +
              (list.length === 1 ? " resultado" : " resultados") +
              (online ? "" : " sin conexión")
            : query
              ? ""
              : "Lo más popular"}
      </p>
      <div className="grid">
        <Posters list={list} />
      </div>
      {!busy && !list.length && (
        <Blank
          icon={online ? <SearchX /> : <WifiOff />}
          title={"Nada con «" + query + "»"}
          text={
            online
              ? "Prueba con el título original o con menos palabras."
              : "Sin conexión solo se busca en los títulos que MEGU ya conoce."
          }
        />
      )}
    </main>
  );
}

export function Library() {
  const { d, items, go, post, online } = useApp();
  const list = Object.values(items)
    .filter((x) => d.files.some((k) => k.startsWith(x.id + ":")))
    .sort((a, b) => title(a).localeCompare(title(b), "es"));
  const counts = Object.fromEntries(
    list.map((x) => {
      const n = d.files.filter((k) => k.startsWith(x.id + ":")).length;
      return [x.id, n + (n === 1 ? " descargado" : " descargados")];
    }),
  );
  return (
    <main>
      <h1>Biblioteca</h1>
      <div className="row">
        <button
          className="primary"
          disabled={d.scanning}
          onClick={() => post("scan", {})}
        >
          {d.scanning ? "Escaneando…" : "Escanear biblioteca"}
        </button>
        <button onClick={() => go("Configuración")}>{d.config.root}</button>
        <small role="status">{d.report}</small>
      </div>
      <div className="grid">
        <Posters list={list} notes={counts} />
      </div>
      {!list.length && (
        <Blank
          icon={<FolderSearch />}
          title="Tu biblioteca está vacía"
          text="Escanea tu carpeta de vídeos o descarga algún episodio."
        >
          {online && (
            <button className="primary" onClick={() => go("Explorar")}>
              Explorar anime
            </button>
          )}
        </Blank>
      )}
    </main>
  );
}

const orders = {
  recent: "Movidos hace poco",
  title: "Título",
  year: "Más nuevos",
  score: "Nota de AniList",
  mine: "Mi calificación",
};
export function MyList({ filter }: { filter: string }) {
  const { d, items, done, go } = useApp(),
    { flags } = d.p;
  const [order, sort] = useState<keyof typeof orders>("recent"),
    [term, type] = useState("");
  const belongs = (id: number, name: string) => {
    const g = flags[id];
    return name === "Todos"
      ? g?.list
      : name === "Favoritos"
        ? g?.favorite
        : g?.status === name;
  };
  const listed = Object.keys(flags)
    .map((id) => items[+id])
    .filter(Boolean);
  const count = (name: string) =>
    listed.filter((a) => belongs(a.id, name)).length;
  const by: Record<keyof typeof orders, (a: Anime, b: Anime) => number> = {
    recent: (a, b) => flags[b.id].at - flags[a.id].at,
    title: (a, b) => title(a).localeCompare(title(b), "es"),
    year: (a, b) => (b.startDate.year || 9999) - (a.startDate.year || 9999),
    score: (a, b) => (b.averageScore || 0) - (a.averageScore || 0),
    mine: (a, b) => flags[b.id].rating - flags[a.id].rating,
  };
  const list = listed
    .filter((a) => belongs(a.id, filter) && (!term || matches(a, term)))
    .sort((a, b) => by[order](a, b) || a.id - b.id);
  const notes = Object.fromEntries(
    list.flatMap((a) => {
      const seen = done.get(a.id) || 0,
        rating = flags[a.id].rating;
      const text = [
        rating ? "★ " + rating : "",
        seen && a.episodes > 1 && seen < a.episodes
          ? seen + " de " + a.episodes
          : "",
      ].filter(Boolean);
      return text.length ? [[a.id, text.join(" · ")]] : [];
    }),
  );
  return (
    <main>
      <h1>Mi lista</h1>
      <div className="chips tabs">
        {["Todos", "Favoritos", ...statuses].map((s) => {
          const n = count(s);
          return (
            (n > 0 || s === "Todos" || s === filter) && (
              <button
                key={s}
                aria-pressed={filter === s}
                onClick={() => navigate({ page: "Mi lista", filter: s }, true)}
              >
                {s} <small>{n}</small>
              </button>
            )
          );
        })}
      </div>
      {listed.length > 12 && (
        <div className="row filters">
          <input
            type="search"
            aria-label="Filtrar mi lista"
            placeholder="Filtrar por título"
            value={term}
            onChange={(e) => type(e.target.value)}
          />
          <select
            aria-label="Orden"
            value={order}
            onChange={(e) => sort(e.target.value as keyof typeof orders)}
          >
            {Object.entries(orders).map(([v, text]) => (
              <option key={v} value={v}>
                {text}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid">
        <Posters list={list} notes={notes} />
      </div>
      {!list.length && (
        <Blank
          icon={<Heart />}
          title={term ? "Nada con «" + term + "»" : "Aún no hay nada aquí"}
          text={
            term
              ? "Prueba con otra parte del título."
              : "Añade un anime desde su ficha, o trae tu lista desde Perfil."
          }
        >
          {!term && (
            <button className="primary" onClick={() => go("Explorar")}>
              Explorar anime
            </button>
          )}
        </Blank>
      )}
    </main>
  );
}

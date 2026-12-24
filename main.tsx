import {
  franchise,
  units,
  leader,
  series,
  display,
  episodes,
  numbering,
  label,
  aired,
  complete,
} from "./series";
import React, { useEffect, useLayoutEffect, useState, useRef } from "react";
import { back, navigate, useRoute } from "./route";
import { useArrows } from "./arrows";
import { popular, useCarousel } from "./carousel";
import { Cover } from "./cover";
import { About, EpisodeList } from "./details";
import { Downloads, pending } from "./downloads";
import { Menu, Ranges, span } from "./episodes";
import { Modal } from "./modal";
import { Player } from "./player";
import { ProfilePage } from "./profile";
import { useRemoteScreen } from "./screen";
import { SettingsPage } from "./settings";
import {
  api,
  descriptions,
  empty,
  genres,
  picture,
  plain,
  Posters,
  Rail,
  relations,
  statuses,
  time,
  title,
  type Choice,
  type Intent,
  type Online,
  type State,
} from "./shared";
import { Sources, Variants } from "./sources";
import { createRoot } from "react-dom/client";
import {
  Search,
  Download,
  Plus,
  Check,
  Play,
  Heart,
  Settings,
  X,
  Star,
  Info,
  ArrowLeft,
  MonitorPlay,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/anton/latin.css";
import "./style.css";
import type { Anime } from "./catalog";
function App() {
  useArrows();
  const [remoteDisplay, setRemoteDisplay] = useState(false);
  const [pairing, setPairing] = useState<{ urls: string[]; error?: string }>();
  const [d, set] = useState<State>(),
    { page, id, query, filter, entry } = useRoute(),
    [results, result] = useState<number[]>([]),
    [busy, wait] = useState(false),
    [error, msg] = useState(""),
    [found, offers] = useState<{
      id: number;
      offers: Record<string, { provider: string; thumbnail?: string }>;
      description: string;
      errors: string[];
    }>(),
    [sending, send] = useState(false),
    [playing, setPlaying] = useState(""),
    [online, connect] = useState<Online>(),
    [intent, ask] = useState<Intent>(),
    [jk, setJK] = useState<{ id: number; keys: string[]; errors: string[] }>(),
    [provider, setProvider] = useState(""),
    [download, dl] = useState(0),
    [range, slice] = useState({ id: 0, at: 0 }),
    [long, expand] = useState(0);
  useRemoteScreen({
    show: (key, source) => {
      connect(source);
      setRemoteDisplay(true);
      setPlaying(key);
    },
    close: () => setPlaying(""),
    msg,
  });
  const revision = useRef(0);
  const load = () =>
    api("state?items=" + revision.current)
      .then((s: State) => {
        if (s.items) revision.current = s.revision;
        set((old) => (s.items ? s : { ...s, items: old!.items }));
      })
      .catch((e) => msg(e.message));
  async function post(op: string, b: unknown) {
    try {
      await api(op, b);
      await load();
      return true;
    } catch (e: any) {
      msg(e.message);
      return false;
    }
  }
  useEffect(() => {
    load();
    const t = setInterval(load, 2200);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => msg(""), 6500);
    return () => clearTimeout(t);
  }, [error]);
  const searched = useRef(new Map<string, number[]>());
  useEffect(() => {
    const known = searched.current.get(query);
    result(known || []);
    wait(!!query && !known);
    if (!query || known) return;
    let stop = false;
    const t = setTimeout(async () => {
      try {
        const ids = await api("search", { q: query });
        if (!stop) {
          await load();
          searched.current.set(query, ids);
          result(ids);
        }
      } catch {
        if (!stop) msg("AniList no disponible. Mostrando resultados locales.");
      } finally {
        if (!stop) wait(false);
      }
    }, 500);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [query]);
  useEffect(() => {
    let stop = false;
    offers(undefined);
    setJK(undefined);
    setProvider("");
    if (id)
      void (async () => {
        try {
          await api("inspect", { id });
          if (!stop) await load();
        } catch {}
        if (stop) return;
        void api("jk", { id })
          .then((r) => {
            if (!stop) setJK({ ...r, id });
          })
          .catch((e) => {
            if (!stop) setJK({ id, keys: [], errors: [e.message] });
          });
        try {
          const r = await api("offers", { id });
          if (!stop) offers({ ...r, id });
        } catch {
          if (!stop)
            offers({
              id,
              offers: {},
              errors: ["AnimeAV1 sin conexión"],
              description: "",
            });
        }
      })();
    return () => {
      stop = true;
    };
  }, [id]);
  const ready = !!d;
  useLayoutEffect(() => {
    if (ready) entry.restore();
  }, [entry, ready]);
  const name = id ? d?.items[id] && title(d.items[id]) : page;
  useEffect(() => {
    document.title = name && name !== "Inicio" ? name + " · Megu" : "Megu";
  }, [name]);
  // Atrás cierra el reproductor antes de cambiar de página.
  const watching = !!playing;
  useEffect(() => {
    if (!watching) return;
    history.pushState({ ...history.state, player: true }, "");
    const closed = () => {
      if (!history.state?.player) setPlaying("");
    };
    window.addEventListener("popstate", closed);
    return () => {
      window.removeEventListener("popstate", closed);
      if (history.state?.player) history.back();
      if (!remoteDisplay && document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, [watching]);
  const {
    slides: hero,
    at: slide,
    show,
  } = useCarousel(
    d,
    !id &&
      page === "Inicio" &&
      !watching &&
      !intent &&
      !pairing &&
      download === 0,
  );
  if (!d) return <main>{error || "Cargando biblioteca…"}</main>;
  const { items, p, files, jobs } = d,
    all = Object.values(items),
    flags = p.flags;
  const go = (s: string) => navigate({ page: s });
  const open = (i: number) => navigate({ id: i });
  const a = items[id] || hero[slide] || all[0],
    f = flags[a?.id] || empty;
  const flag = (value: object) =>
    post("flags", { id: a.id, value: { ...f, ...value } });
  const season = a ? numbering(a).season : 1;
  const group = a ? series(items, a) : [];
  const related = a
    ? franchise(items, a).filter((x) => !group.some((y) => y.id === x.id))
    : [];
  const count = a
    ? units(items, a).reduce((n, x) => n + (x.episodes || 0), 0)
    : 0;
  const choices = group.filter(
    (x, i) =>
      group.findIndex((y) => numbering(y).season === numbering(x).season) === i,
  );
  const info = found?.id === id ? found : undefined,
    primary = info?.offers || {};
  const jkKeys = jk?.id === id ? jk.keys : [];
  const current =
    provider ||
    (Object.keys(primary).length
      ? Object.values(primary)[0].provider
      : jkKeys.length
        ? "JKAnime"
        : "");
  const available: Record<string, { provider: string; thumbnail?: string }> =
    current === "JKAnime"
      ? Object.fromEntries(
          jkKeys.map((k) => [
            k,
            { provider: "JKAnime", thumbnail: primary[k]?.thumbnail },
          ]),
        )
      : primary;
  function play(k: string) {
    if (!k && document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    setRemoteDisplay(false);
    connect(undefined);
    setPlaying(k);
  }
  function watch(k: string) {
    if (files.includes(k)) {
      play(k);
      return;
    }
    ask({
      key: k,
      mode: "stream",
      provider: available[k]?.provider || "JKAnime",
    });
  }
  async function startOnline(k: string, source: string, row?: Choice) {
    if (files.includes(k)) {
      play(k);
      return;
    }
    const data = await api("stream", {
      key: k,
      provider: source,
      server: row?.server,
      quality: row?.quality,
      kind: row?.kind,
    });
    connect(data.local ? undefined : { ...data, provider: source });
    setPlaying(k);
  }

  const keys = a
    ? episodes(items, a, [
        ...files,
        ...Object.keys(available),
        ...Object.keys(p.watch),
      ])
    : [];
  const mine = keys.filter((k) => files.includes(k));
  const watchable = keys.filter((k) => {
    const [i, , e] = k.split(":").map(Number);
    return files.includes(k) || aired(items[i], e) !== false;
  });
  async function automatic(key?: string) {
    if (current === "JKAnime") {
      const first =
        key ||
        keys.find(
          (k) =>
            available[k] &&
            !files.includes(k) &&
            !jobs.some(
              (j) =>
                j.key === k && !["Cancelada", "Completa"].includes(j.state),
            ),
        );
      if (first)
        ask({ key: first, provider: current, mode: "download", season: !key });
      return;
    }
    send(true);
    try {
      if (await post("auto", { id, key })) go("Descargas");
    } finally {
      send(false);
    }
  }
  const watched = Object.keys(p.watch).sort(
    (x, y) => p.watch[y].at - p.watch[x].at,
  );
  const finished = (k: string) =>
    p.watch[k]?.seen || complete(p.watch[k]?.pos, d.durations[k]);
  const started = (k: string) =>
    !finished(k) &&
    p.watch[k]?.pos >= Math.min(30, (d.durations[k] || Infinity) * 0.05);
  // Una tarjeta por serie: el capítulo a medias o el siguiente descargado.
  const shown = new Set<number>();
  const resume = watched.flatMap((k) => {
    const x = items[+k.split(":")[0]];
    if (!x) return [];
    const group = leader(items, x);
    if (shown.has(group) || (!started(k) && !finished(k))) return [];
    shown.add(group);
    if (started(k)) return [k];
    const all = episodes(items, x, files);
    const following = all
      .slice(all.indexOf(k) + 1)
      .find((n) => files.includes(n) && !finished(n));
    return following ? [following] : [];
  });
  // La ficha propone el mismo capítulo que Inicio.
  const proposed = resume.find((k) => mine.includes(k));
  const next = proposed || mine.find((k) => !finished(k)) || mine[0];
  const synopsis = a
    ? info?.description ||
      descriptions[a.id] ||
      d.season?.about[a.id] ||
      plain(a.description)
    : "";
  const seen = (keys: string[], seen: boolean) =>
    post("watch", { keys, value: { pos: 0, seen } });
  const selected = watchable.every((k) => p.watch[k]?.seen);
  const task = (k: string) =>
    jobs.find(
      (j) => j.key === k && !["Cancelada", "Completa"].includes(j.state),
    );
  // Sin nada descargado se propone el primer capítulo publicado que falte por ver.
  const streamable =
    keys.find((k) => available[k] && !finished(k)) ||
    keys.find((k) => available[k]);
  const sources = [
    ...new Set([
      ...Object.values(primary).map((o) => o.provider),
      ...(jkKeys.length ? ["JKAnime"] : []),
    ]),
  ];
  const part =
    range.id === id
      ? range.at
      : Math.max(0, Math.floor(keys.indexOf(next) / span));
  const elsewhere = a
    ? a.relations.edges.filter(
        (e) =>
          e.node.type === "ANIME" &&
          ![...related, ...group].some((x) => x.id === e.node.id),
      )
    : [];
  const cards = (list: Anime[]) => <Posters {...{ list, open }} />;
  const ordered = popular.map((i) => items[i]).filter(Boolean);
  const day = new Date().toDateString(),
    airings = (d.season?.today || []).filter(
      (x) => items[x.id] && new Date(x.at).toDateString() === day,
    );
  const notes = Object.fromEntries(
    airings.map((x) => [
      x.id,
      display(items, x.id + ":1:" + x.ep) +
        (x.at <= Date.now() ? " · Salió a las " : " · Sale a las ") +
        new Date(x.at).toLocaleTimeString("es", {
          hour: "numeric",
          minute: "2-digit",
        }),
    ]),
  );
  const airingToday = [...new Set(airings.map((x) => items[x.id]))];
  const collection =
    page === "Buscar" && !query
      ? ordered
      : page === "Buscar"
        ? [
            ...new Set([
              ...all.filter((x) =>
                [...Object.values(x.title), title(x), ...x.synonyms].some((t) =>
                  t?.toLowerCase().includes(query.toLowerCase()),
                ),
              ),
              ...results.map((i) => items[i]).filter(Boolean),
            ]),
          ]
        : page === "Biblioteca"
          ? all.filter((x) => files.some((k) => k.startsWith(x.id + ":")))
          : all.filter((x) => {
              const g = flags[x.id];
              return filter === "Todos"
                ? g?.list
                : filter === "Favoritos"
                  ? g?.favorite
                  : g?.status === filter;
            });
  const summaries = (list: string[]) =>
    list.map((k) => {
      const x = items[+k.split(":")[0]];
      return (
        <button
          className="episode"
          key={k}
          onClick={() => (files.includes(k) ? play(k) : open(+k.split(":")[0]))}
        >
          <Cover id={+k.split(":")[0]} wide={!!x?.bannerImage} />
          <strong>{x ? title(x) : k}</strong> {display(items, k)} ·{" "}
          {!p.watch[k]?.pos && !p.watch[k]?.seen
            ? "Siguiente"
            : finished(k)
              ? "Visto"
              : time(p.watch[k].pos)}
        </button>
      );
    });
  return (
    <>
      <div inert={watching || !!intent || !!pairing || download !== 0}>
        <header>
          <button
            aria-label="Control remoto"
            title="Control remoto"
            onClick={async () => {
              try {
                setPairing(await api("remote-info", {}));
              } catch (e: any) {
                msg(e.message);
              }
            }}
          >
            <MonitorPlay />
          </button>
          <button className="brand" onClick={() => go("Inicio")}>
            <svg width="39" height="34" viewBox="0 0 40 34">
              <path
                fill="currentColor"
                d="M0 31 7 3h7l6 13 7-13h7l6 28H30l-3-13-7 14-7-14-3 13Z"
              />
            </svg>
            megu
          </button>
          <nav>
            {["Inicio", "Biblioteca", "Mi lista", "Descargas"].map((s) => (
              <button
                className={page === s && !id ? "active" : ""}
                key={s}
                onClick={() => go(s)}
              >
                {s}
                {s === "Descargas" && jobs.some(pending) && (
                  <b className="count" aria-hidden="true">
                    {jobs.filter(pending).length}
                  </b>
                )}
              </button>
            ))}
          </nav>
          <span />
          <button aria-label="Buscar" onClick={() => go("Buscar")}>
            <Search />
          </button>
          <button
            aria-label="Configuración"
            onClick={() => go("Configuración")}
          >
            <Settings />
          </button>
          <button
            className="avatar"
            aria-label="Perfil"
            onClick={() => go("Perfil")}
          >
            {p.name[0]}
          </button>
        </header>
        {id && !items[id] ? (
          <main>
            <h1>No encontrado</h1>
            <p>Esta ficha no está en tu catálogo.</p>
            <button className="primary" onClick={() => go("Buscar")}>
              Buscar
            </button>
          </main>
        ) : (id || page === "Inicio") && a ? (
          <>
            <div
              className={id ? "hero detail" : "hero"}
              key={a.id}
              style={{ backgroundImage: "url(" + picture(a, true) + ")" }}
            >
              <div className="copy">
                {!!id && (
                  <button className="return" onClick={back}>
                    <ArrowLeft size={18} /> Volver
                  </button>
                )}
                <div className="eyebrow">{a.title.native}</div>
                <h1 className={title(a).length > 28 ? "long" : ""}>
                  {title(a)}
                </h1>
                <div className="meta">
                  <b>
                    <Star size={16} fill="currentColor" />{" "}
                    {a.averageScore ? a.averageScore / 10 : "—"}
                  </b>{" "}
                  <i />{" "}
                  {!id && a.status === "RELEASING"
                    ? "En emisión"
                    : a.startDate.year}{" "}
                  <i />{" "}
                  {count
                    ? count + (count === 1 ? " episodio" : " episodios")
                    : a.format}{" "}
                  <i />{" "}
                  {a.genres
                    .slice(0, 2)
                    .map((g) => genres[g] || g)
                    .join(" · ")}
                </div>
                <p className={long === a.id ? "full" : ""}>{synopsis}</p>
                {!!id && synopsis.length > 170 && (
                  <button
                    className="expand"
                    aria-expanded={long === a.id}
                    onClick={() => expand(long === a.id ? 0 : a.id)}
                  >
                    {long === a.id ? "Menos" : "Leer más"}
                  </button>
                )}
                <div className="actions">
                  {next ? (
                    <button className="primary" onClick={() => play(next)}>
                      <Play fill="currentColor" />
                      {started(next) ? "Continuar" : "Reproducir"}{" "}
                      {display(items, next)}
                    </button>
                  ) : id ? (
                    streamable && (
                      <button
                        className="primary"
                        onClick={() => watch(streamable)}
                      >
                        <Play fill="currentColor" />
                        Ver en línea {display(items, streamable)}
                      </button>
                    )
                  ) : (
                    <button className="primary" onClick={() => open(a.id)}>
                      <Info />
                      Ver detalles
                    </button>
                  )}
                  <button
                    className="secondary"
                    onClick={() => flag({ list: !f.list })}
                  >
                    {f.list ? <Check /> : <Plus />} Mi lista
                  </button>
                  <button
                    className="round"
                    aria-label="Favoritos"
                    onClick={() => flag({ favorite: !f.favorite })}
                  >
                    <Heart fill={f.favorite ? "#ff485d" : "none"} />
                  </button>
                  {!!id && (
                    <div className="track">
                      {" "}
                      <select
                        aria-label="Estado"
                        value={f.status}
                        onChange={(e) =>
                          flag({ status: e.target.value, list: true })
                        }
                      >
                        <option value="">Sin estado</option>
                        {statuses.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Calificación"
                        value={f.rating}
                        onChange={(e) => flag({ rating: +e.target.value })}
                      >
                        {Array.from({ length: 11 }, (_, i) => (
                          <option key={i} value={i}>
                            {i ? "★ " + i + "/10" : "Calificar"}
                          </option>
                        ))}
                      </select>{" "}
                    </div>
                  )}{" "}
                </div>
              </div>
              {!id && (
                <div className="dots">
                  {hero.map((h, i) => (
                    <button
                      key={i}
                      aria-label={title(h)}
                      className={i === slide ? "lit" : ""}
                      onClick={() => show(i)}
                    />
                  ))}
                </div>
              )}
            </div>
            {!id ? (
              <div className="shelves">
                {!!resume.length && (
                  <Rail label="Continuar viendo">{summaries(resume)}</Rail>
                )}
                {!!airingToday.length && (
                  <Rail label="Episodios de hoy">
                    <Posters list={airingToday} {...{ open, notes }} />
                  </Rail>
                )}
                {!!d.season?.ids.length && (
                  <Rail label={"Temporada de " + d.season.name.toLowerCase()}>
                    {cards(d.season.ids.map((i) => items[i]).filter(Boolean))}
                  </Rail>
                )}
                <Rail label="Populares en AniList">{cards(ordered)}</Rail>
                <Rail label="Próximamente">
                  {cards(all.filter((x) => x.status === "NOT_YET_RELEASED"))}
                </Rail>
                <Rail label="Películas">
                  {cards(
                    all
                      .filter(
                        (x) =>
                          x.format === "MOVIE" &&
                          !["Terminado", "Abandonado"].includes(
                            flags[x.id]?.status,
                          ),
                      )
                      .slice(0, 30),
                  )}
                </Rail>
                <Rail label="Acción y aventura">
                  {cards(
                    ordered
                      .filter((x) => x.genres.includes("Action"))
                      .reverse(),
                  )}
                </Rail>
              </div>
            ) : (
              <main className="details">
                <div className="row heading">
                  <h2>Episodios</h2>
                  {choices.length > 1 ? (
                    <select
                      aria-label="Temporada"
                      value={season}
                      onChange={(e) =>
                        navigate(
                          {
                            id: choices.find(
                              (x) => numbering(x).season === +e.target.value,
                            )!.id,
                          },
                          true,
                        )
                      }
                    >
                      {choices.map((x) => (
                        <option key={x.id} value={numbering(x).season}>
                          {label(x)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <small>{label(a)}</small>
                  )}
                  <span />
                  {sources.length > 0 && (
                    <select
                      aria-label="Proveedor"
                      value={current}
                      onChange={(e) => setProvider(e.target.value)}
                    >
                      {sources.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  )}
                  {Object.keys(available).some(
                    (k) => !files.includes(k) && !task(k),
                  ) && (
                    <button disabled={sending} onClick={() => automatic()}>
                      <Download />
                      Descargar disponibles
                    </button>
                  )}
                  {a.status !== "NOT_YET_RELEASED" && (
                    <Menu
                      label="Opciones de la temporada"
                      actions={[
                        ...(watchable.length
                          ? [
                              {
                                label: selected
                                  ? "Marcar todo como no visto"
                                  : "Marcar todo como visto",
                                run: () => seen(watchable, !selected),
                              },
                            ]
                          : []),
                        { label: "Importación avanzada", run: () => dl(-1) },
                      ]}
                    />
                  )}
                </div>
                {!sources.length &&
                  (!info || jk?.id !== id ? (
                    <p className="note" role="status">
                      Buscando fuentes en línea…
                    </p>
                  ) : (
                    a.status !== "NOT_YET_RELEASED" && (
                      <details className="note">
                        <summary>No hay fuentes en línea por ahora</summary>
                        {[...info.errors, ...jk.errors].join(" · ") ||
                          "Ningún proveedor publica esta temporada."}
                      </details>
                    )
                  ))}
                {!keys.length && (
                  <p>
                    {a.status === "NOT_YET_RELEASED"
                      ? "Aún no se estrena."
                      : "Todavía no hay episodios confirmados."}
                  </p>
                )}
                {keys.length > span && (
                  <Ranges
                    codes={keys.map((k) => display(items, k))}
                    value={part}
                    choose={(at) => slice({ id, at })}
                  />
                )}
                <EpisodeList
                  keys={
                    keys.length > span
                      ? keys.slice(part * span, (part + 1) * span)
                      : keys
                  }
                  {...{
                    d,
                    available,
                    sending,
                    started,
                    finished,
                    task,
                    play,
                    watch,
                    seen,
                    post,
                  }}
                  download={automatic}
                  queue={() => go("Descargas")}
                />
                <About a={a} />
                {!!related.length && (
                  <Rail label="En la franquicia">{cards(related)}</Rail>
                )}
                {!!elsewhere.length && (
                  <>
                    <h2>También relacionado</h2>
                    <div className="chips">
                      {elsewhere.map(({ node, relationType }) => (
                        <button
                          key={node.id + relationType}
                          onClick={() =>
                            items[node.id]
                              ? open(node.id)
                              : navigate({
                                  page: "Buscar",
                                  query: node.title.romaji,
                                })
                          }
                        >
                          {node.title.romaji}
                          <small>
                            {relations[relationType] || "Relacionado"}
                          </small>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </main>
            )}
          </>
        ) : (
          <main>
            <h1>{page}</h1>
            {page === "Buscar" && (
              <input
                autoFocus
                placeholder="Buscar anime en tu biblioteca y AniList"
                value={query}
                onChange={(e) =>
                  navigate({ page, query: e.target.value }, true)
                }
              />
            )}
            {page === "Mi lista" && (
              <div className="row">
                {["Todos", "Favoritos", ...statuses].map((s) => (
                  <button
                    key={s}
                    className={filter === s ? "primary" : ""}
                    aria-pressed={filter === s}
                    onClick={() => navigate({ page, filter: s }, true)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {page === "Biblioteca" && (
              <div className="row">
                <button
                  className="primary"
                  disabled={d.scanning}
                  onClick={() => post("scan", {})}
                >
                  Escanear biblioteca
                </button>
                <button onClick={() => go("Configuración")}>
                  {d.config.root}
                </button>
                {d.report}
              </div>
            )}
            {["Mi lista", "Buscar", "Biblioteca"].includes(page) && (
              <>
                {page === "Buscar" && (
                  <p className="status" role="status">
                    {busy
                      ? "Buscando…"
                      : query && collection.length
                        ? collection.length +
                          (collection.length === 1
                            ? " resultado"
                            : " resultados")
                        : query
                          ? ""
                          : "Lo más popular"}
                  </p>
                )}
                <div className="grid">{cards(collection)}</div>
                {!busy && !collection.length && (
                  <p>
                    {page === "Buscar"
                      ? "Sin resultados."
                      : page === "Biblioteca"
                        ? "Escanea tu carpeta o descarga un episodio."
                        : "Agrega un anime desde su ficha."}
                  </p>
                )}
              </>
            )}
            {page === "Descargas" && (
              <Downloads
                {...{ jobs, items, post, open }}
                explore={() => go("Buscar")}
              />
            )}
            {page === "Configuración" && (
              <SettingsPage
                {...{ p, post, msg }}
                config={d.config}
                scanning={d.scanning}
                report={d.report}
                load={() => api("disk")}
              />
            )}
            {page === "Perfil" && (
              <ProfilePage
                {...{ p, items, finished, post, msg, open }}
                importList={async (body) => {
                  const r = await api("list", body);
                  await load();
                  return r;
                }}
                profiles={d.profiles}
                active={d.active}
              />
            )}
          </main>
        )}
      </div>
      {download !== 0 && (
        <Sources
          {...{ id, season, download, post, msg }}
          close={(ok: boolean) => {
            dl(0);
            if (ok) go("Descargas");
          }}
        />
      )}
      {intent && (
        <Variants
          intent={intent}
          close={() => ask(undefined)}
          choose={async (row) => {
            if (intent.mode === "stream")
              await startOnline(intent.key, intent.provider, row);
            else if (
              await post("auto", {
                id,
                key: intent.season ? undefined : intent.key,
                provider: intent.provider,
                server: row.server,
                quality: row.quality,
              })
            )
              go("Descargas");
            ask(undefined);
          }}
        />
      )}
      {pairing && (
        <Modal label="Control remoto" close={() => setPairing(undefined)}>
          <h2>Control remoto</h2>
          {pairing.error ? (
            <p className="problem">{pairing.error}</p>
          ) : (
            <>
              <p>
                Conecta el celular al mismo Wi-Fi y abre esta dirección en su
                navegador. Deja MEGU abierto en esta pantalla.
              </p>
              {pairing.urls.map((url) => (
                <p className="address" key={url}>
                  {url}
                </p>
              ))}
            </>
          )}
          <button onClick={() => setPairing(undefined)}>Listo</button>
        </Modal>
      )}
      {playing && (
        <Player
          remoteDisplay={remoteDisplay}
          k={playing}
          key={playing}
          online={online}
          canStream={(k) => !!available[k]}
          advance={(k) => {
            if (files.includes(k)) play(k);
            else
              void startOnline(k, online?.provider || current).catch((e) =>
                msg(e.message),
              );
          }}
          {...{ d, post, play, msg }}
        />
      )}
      {error && (
        <button className="toast" onClick={() => msg("")}>
          {error} <X />
        </button>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

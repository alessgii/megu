import {
  franchise,
  units,
  series,
  display,
  episodes,
  numbering,
  label,
  aired,
  episodeMeta,
} from "./series";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  Download,
  ChevronRight,
  ChevronLeft,
  Plus,
  Check,
  Play,
  Heart,
  Settings,
  X,
  Star,
  Info,
  ArrowLeft,
  ChevronDown,
  MonitorPlay,
  Pause,
  ArrowDownToLine,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/anton/latin.css";
import "./style.css";
import type { Anime } from "./catalog";
import type { Profile, Source } from "./model";
import type { Job } from "./download";
type State = {
  items: Record<number, Anime>;
  p: Profile;
  files: string[];
  durations: Record<string, number>;
  config: { root: string; limit: number };
  profiles: string[];
  active: number;
  jobs: Job[];
  report: string;
  scanning: boolean;
};
const bytes = (n: number) =>
  n > 1e9 ? (n / 1e9).toFixed(1) + " GB" : (n / 1e6).toFixed(1) + " MB";
const time = (n: number) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
const genres: Record<string, string> = {
  Action: "Acción",
  Adventure: "Aventura",
  Supernatural: "Sobrenatural",
  Fantasy: "Fantasía",
  Comedy: "Comedia",
  Mystery: "Misterio",
  Psychological: "Psicológico",
  Music: "Música",
  Horror: "Terror",
  Sports: "Deportes",
  "Sci-Fi": "Ciencia ficción",
  "Slice of Life": "Vida cotidiana",
};
const title = (a: Anime) => a.title.romaji || a.title.english || a.title.native;
const picture = (a: Anime, wide = false) =>
  "/art/" + a.id + (wide && a.bannerImage ? "wide" : "cover") + ".jpg";
const descriptions: Record<number, string> = {
  113415:
    "Yuji Itadori se adentra en el mundo de las maldiciones tras tragarse un dedo maldito para salvar a sus amigos. Ahora comparte su cuerpo con el temible Sukuna.",
  154587:
    "Después de derrotar al rey demonio, la elfa Frieren emprende un viaje para comprender a los humanos con quienes compartió su aventura.",
  16498:
    "Cuando los titanes atraviesan la muralla que protege su ciudad, Eren promete acabar con las criaturas que amenazan a la humanidad.",
  101922:
    "Tanjiro se convierte en cazador de demonios para encontrar una cura para su hermana Nezuko y vengar a su familia.",
  20605:
    "Un encuentro inesperado transforma a Ken Kaneki en un ser atrapado entre dos mundos, el de los humanos y el de los ghouls.",
};
async function api(url: string, body?: unknown) {
  const r = await fetch(
    "/" + url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const v = await r.json();
  if (!r.ok) throw Error(v.error || r.statusText);
  return v;
}
function Rail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <section>
      <h2>
        {label}
        <span />
        <button
          aria-label="Anterior"
          onClick={() =>
            ref.current!.scrollBy({ left: -ref.current!.clientWidth * 0.8 })
          }
        >
          <ChevronLeft />
        </button>
        <button
          aria-label="Siguiente"
          onClick={() =>
            ref.current!.scrollBy({ left: ref.current!.clientWidth * 0.8 })
          }
        >
          <ChevronRight />
        </button>
      </h2>
      <div className="rail" ref={ref}>
        {children}
      </div>
    </section>
  );
}
const empty = { favorite: false, list: false, status: "", rating: 0, at: 0 };
const statuses = [
  "Pendiente",
  "En emisión",
  "Próximamente",
  "Terminado",
  "Abandonado",
];
function Cover({ x }: { x: Anime }) {
  const [retry, set] = useState(0);
  return (
    <img
      loading="lazy"
      onError={() => {
        if (retry < 6) setTimeout(() => set(retry + 1), 2000 * (retry + 1));
      }}
      src={picture(x) + "?v=" + retry}
      alt=""
    />
  );
}
type Choice = { server: string; quality: number; kind: string };
type Intent = {
  key: string;
  provider: string;
  mode: "download" | "stream";
  season?: boolean;
};
type Online = { path: string; hls: boolean; local?: boolean; provider: string };
function Variants({
  intent,
  close,
  choose,
}: {
  intent: Intent;
  close: () => void;
  choose: (row: Choice) => Promise<void>;
}) {
  const [rows, set] = useState<Choice[]>([]),
    [error, fail] = useState(""),
    [server, select] = useState(""),
    [idx, index] = useState(0),
    [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    api("variants", intent)
      .then((data) => {
        if (!active) return;
        if (data.local) {
          void choose({ server: "", quality: 0, kind: "local" }).catch((e) =>
            fail(e.message),
          );
          return;
        }
        set(data.rows);
        select(data.rows[0].server);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const options = rows.filter((r) => r.server === server);
  return (
    <aside>
      <article>
        <div className="row">
          <h2>{intent.provider}</h2>
          <span />
          <button aria-label="Cerrar" onClick={close}>
            <X />
          </button>
        </div>
        {error ? (
          <p>{error}</p>
        ) : !options.length ? (
          <p>Consultando fuentes…</p>
        ) : (
          <>
            <div className="row">
              <label>
                Servidor{" "}
                <select
                  aria-label="Servidor"
                  value={server}
                  onChange={(e) => {
                    select(e.target.value);
                    index(0);
                  }}
                >
                  {[...new Set(rows.map((r) => r.server))].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                Calidad{" "}
                <select
                  aria-label="Calidad"
                  value={idx}
                  onChange={(e) => index(+e.target.value)}
                >
                  {options.map((r, i) => (
                    <option value={i} key={i}>
                      {r.quality
                        ? r.quality + "p"
                        : r.kind === "hls"
                          ? "Automática"
                          : "Original"}{" "}
                      · {r.kind.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {intent.season && (
              <p>
                Opciones del primer episodio pendiente. Se comprobarán en cada
                episodio.
              </p>
            )}
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                wait(true);
                try {
                  await choose(options[idx]);
                } catch (e: any) {
                  fail(e.message);
                } finally {
                  wait(false);
                }
              }}
            >
              {busy
                ? "Preparando…"
                : intent.mode === "stream"
                  ? "Reproducir"
                  : intent.season
                    ? "Descargar temporada"
                    : "Descargar episodio"}
            </button>
          </>
        )}
      </article>
    </aside>
  );
}
function App() {
  const remotePlaying = useRef("");
  const [remoteDisplay, setRemoteDisplay] = useState(false);
  const [pairing, setPairing] = useState<{ urls: string[] }>();
  useEffect(() => {
    let busy = false;
    const timer = setInterval(async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch("/remote-poll", { cache: "no-store" });
        if (!response.ok) return;
        const video = document.querySelector<HTMLVideoElement>(".player video");
        void api("remote-screen", {
          video: video
            ? {
                key: video.dataset.episode,
                pos: video.currentTime,
                duration: Number.isFinite(video.duration) ? video.duration : 0,
                paused: video.paused,
                volume: video.volume,
              }
            : null,
        }).catch(() => {});
        for (const order of await response.json()) {
          if (order.action === "play") {
            if (remotePlaying.current === order.key) continue;
            remotePlaying.current = order.key;
            try {
              const local = await fetch("/play/" + order.key, {
                method: "HEAD",
              });
              if (local.ok) {
                connect(undefined);
              } else {
                let source;
                for (const provider of ["JKAnime", "AnimeAV1"]) {
                  try {
                    source = {
                      ...(await api("stream", { key: order.key, provider })),
                      provider,
                    };
                    break;
                  } catch {}
                }
                if (!source)
                  throw Error("No hay una fuente compatible para el capítulo");
                connect(source.local ? undefined : source);
              }
              setRemoteDisplay(true);
              setPlaying(order.key);
            } catch (error) {
              msg(String(error));
            } finally {
              remotePlaying.current = "";
            }
          } else if (order.action === "close") {
            setPlaying("");
            if (document.fullscreenElement)
              void document.exitFullscreen().catch(() => {});
          } else {
            window.dispatchEvent(
              new CustomEvent("megu-remote", { detail: order }),
            );
          }
        }
      } catch {
        // The remote service may be disabled or restarting.
      } finally {
        busy = false;
      }
    }, 750);
    return () => clearInterval(timer);
  }, []);

  const [d, set] = useState<State>(),
    [page, nav] = useState("Inicio"),
    [id, detail] = useState(0),
    [slide, show] = useState(0),
    [query, search] = useState(""),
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
    [filter, choose] = useState("Todos"),
    [download, dl] = useState(0);
  const load = () =>
    api("state")
      .then(set)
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
  useEffect(() => {
    result([]);
    wait(!!query);
    if (!query) return;
    let stop = false;
    const t = setTimeout(async () => {
      try {
        const ids = await api("search", { q: query });
        if (!stop) {
          await load();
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
              errors: ["Proveedor sin conexión"],
              description: "",
            });
        }
      })();
    return () => {
      stop = true;
    };
  }, [id]);
  if (!d) return <main>{error || "Cargando biblioteca…"}</main>;
  const { items, p, files, jobs } = d,
    all = Object.values(items),
    flags = p.flags;
  const go = (s: string) => {
    nav(s);
    detail(0);
    search("");
    choose("Todos");
    scrollTo(0, 0);
  };
  const open = (i: number) => {
    detail(i);

    scrollTo(0, 0);
  };
  const hero = [113415, 154587, 16498, 101922, 20605]
    .map((i) => items[i])
    .filter(Boolean);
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
  const history = Object.keys(p.watch).sort(
    (x, y) => p.watch[y].at - p.watch[x].at,
  );
  const resume = history.filter(
    (k) => !p.watch[k].seen && p.watch[k].pos > 0 && !!items[+k.split(":")[0]],
  );
  const next =
    resume.find((k) => mine.includes(k)) ||
    mine.find((k) => !p.watch[k]?.seen) ||
    mine[0];
  const seen = (keys: string[], seen: boolean) =>
    post("watch", { keys, value: { pos: 0, seen } });
  const selected = watchable.every((k) => p.watch[k]?.seen);
  const cards = (list: Anime[]) =>
    list.map((x) => (
      <button key={x.id} className="poster" onClick={() => open(x.id)}>
        <Cover x={x} />
        <strong>{title(x)}</strong>
        <small>
          {x.startDate.year} · {x.format}{" "}
          {x.episodes ? " · " + x.episodes + " ep." : ""}
        </small>
      </button>
    ));
  const ordered = [
    16498, 101922, 113415, 154587, 11061, 21087, 1535, 21, 127230, 20605, 20,
    21519, 20958, 20665, 21355, 5114, 21459, 21507, 101759, 11757, 21856,
    110277, 99147, 20755, 20954,
  ]
    .map((i) => items[i])
    .filter(Boolean);
  const collection =
    page === "Buscar"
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
          <img src={x && picture(x, true)} />
          <strong>{x ? title(x) : k}</strong> {display(items, k)} ·{" "}
          {p.watch[k].seen ? "Visto" : time(p.watch[k].pos)}
        </button>
      );
    });
  return (
    <>
      <header>
        <button
          aria-label="Control remoto"
          title="Control remoto"
          onClick={async () => {
            try {
              setPairing(await api("remote-info", {}));
            } catch {
              msg("Activa el servicio de control remoto en el mini PC");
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
              {s === "Descargas" &&
                jobs.some((j) => j.state === "Descargando") &&
                " •"}
            </button>
          ))}
        </nav>
        <span />
        <button aria-label="Buscar" onClick={() => go("Buscar")}>
          <Search />
        </button>
        <button aria-label="Configuración" onClick={() => go("Configuración")}>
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
      {(id || page === "Inicio") && a ? (
        <>
          <div
            className="hero"
            key={a.id}
            style={{ backgroundImage: "url(" + picture(a, true) + ")" }}
          >
            <div className="copy">
              {!!id && (
                <button onClick={() => detail(0)}>
                  <ArrowLeft size={18} /> Volver
                </button>
              )}
              <div className="eyebrow">{a.title.native}</div>
              <h1 className={title(a).length > 28 ? "long" : ""}>{title(a)}</h1>
              <div className="meta">
                <b>
                  <Star size={16} fill="currentColor" />{" "}
                  {a.averageScore ? a.averageScore / 10 : "—"}
                </b>{" "}
                <i /> {a.startDate.year} <i />{" "}
                {count
                  ? count + (count === 1 ? " episodio" : " episodios")
                  : a.format}{" "}
                <i />{" "}
                {a.genres
                  .slice(0, 2)
                  .map((g) => genres[g] || g)
                  .join(" · ")}
              </div>
              <p>
                {info?.description ||
                  descriptions[a.id] ||
                  a.description?.replace(/<[^>]*>/g, "")}
              </p>
              <div className="actions">
                {next ? (
                  <button className="primary" onClick={() => play(next)}>
                    <Play fill="currentColor" />
                    Reproducir
                  </button>
                ) : id ? null : (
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
              <Rail label="Populares en AniList">{cards(ordered)}</Rail>
              <Rail label="Próximamente">
                {cards(all.filter((x) => x.status === "NOT_YET_RELEASED"))}
              </Rail>
              <Rail label="Películas">
                {cards(all.filter((x) => x.format === "MOVIE"))}
              </Rail>
              <Rail label="Acción y aventura">
                {cards(
                  ordered.filter((x) => x.genres.includes("Action")).reverse(),
                )}
              </Rail>
            </div>
          ) : (
            <main className="details">
              <div className="row">
                <h2>Episodios</h2>
                {choices.length > 1 ? (
                  <select
                    aria-label="Temporada"
                    value={season}
                    onChange={(e) =>
                      open(
                        choices.find(
                          (x) => numbering(x).season === +e.target.value,
                        )!.id,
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
                  <strong>{label(a)}</strong>
                )}
                <span />
                {!!watchable.length && (
                  <button onClick={() => seen(watchable, !selected)}>
                    {selected ? "Marcar sin ver" : "Marcar vistos"}
                  </button>
                )}
                {(jkKeys.length > 0 || Object.keys(primary).length > 0) && (
                  <select
                    aria-label="Proveedor"
                    value={current}
                    onChange={(e) => setProvider(e.target.value)}
                  >
                    {[
                      ...new Set([
                        ...Object.values(primary).map((o) => o.provider),
                        ...(jkKeys.length ? ["JKAnime"] : []),
                      ]),
                    ].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                )}
                {Object.keys(available).some(
                  (k) =>
                    !files.includes(k) &&
                    !jobs.some(
                      (j) =>
                        j.key === k &&
                        !["Cancelada", "Completa"].includes(j.state),
                    ),
                ) && (
                  <button
                    className="primary"
                    disabled={sending}
                    onClick={() => automatic()}
                  >
                    <Download />
                    Descargar disponibles
                  </button>
                )}
                {a.status !== "NOT_YET_RELEASED" && (
                  <button onClick={() => dl(-1)}>Importación avanzada</button>
                )}
              </div>
              {!info && !jkKeys.length ? (
                <small>Consultando catálogo…</small>
              ) : (
                <small>
                  {(!Object.keys(available).length &&
                    [...(info?.errors || []), ...(jk?.errors || [])].join(
                      " · ",
                    )) ||
                    (!Object.keys(available).length
                      ? "Sin descargas confirmadas"
                      : "")}
                </small>
              )}
              <div className="row">
                {keys.length > 1 && (
                  <select
                    aria-label="Ir al episodio"
                    value=""
                    onChange={(e) =>
                      document
                        .getElementById(e.target.value)
                        ?.scrollIntoView({ block: "center" })
                    }
                  >
                    <option value="">Ir al episodio</option>
                    {keys.map((k, i) => (
                      <option key={k} value={k}>
                        {display(items, k)}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={f.status}
                  onChange={(e) => flag({ status: e.target.value, list: true })}
                >
                  <option value="">Estado</option>
                  {statuses.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <select
                  value={f.rating}
                  onChange={(e) => flag({ rating: +e.target.value })}
                >
                  {Array.from({ length: 11 }, (_, i) => (
                    <option key={i} value={i}>
                      {i ? i + "/10" : "Calificar"}
                    </option>
                  ))}
                </select>
              </div>
              {!keys.length && (
                <p>
                  {a.status === "NOT_YET_RELEASED" ? "Anunciado · " : ""}Sin
                  episodios confirmados.
                </p>
              )}
              {keys.map((k) => {
                const [media, , ep] = k.split(":").map(Number),
                  unit = items[media],
                  release = aired(unit, ep);
                const local = files.includes(k),
                  offer = available[k],
                  job = jobs.find(
                    (j) =>
                      j.key === k &&
                      !["Cancelada", "Completa"].includes(j.state),
                  );
                const meta = episodeMeta(unit, ep);
                return (
                  <div
                    className="row line"
                    style={{ flexWrap: "wrap" }}
                    id={k}
                    key={k}
                  >
                    {(offer?.thumbnail || meta?.thumbnail) && (
                      <img
                        loading="lazy"
                        alt=""
                        width="96"
                        src={"/thumb/" + k}
                        onError={(e) => (e.currentTarget.hidden = true)}
                      />
                    )}
                    <div>
                      <strong>
                        {display(items, k)} {meta?.title}
                      </strong>
                      <small>
                        {release === false
                          ? "Anunciado"
                          : release
                            ? "Emitido"
                            : "Emisión sin confirmar"}
                        {local
                          ? " · Descargado"
                          : job
                            ? " · " + job.state
                            : offer
                              ? " · " +
                                offer.provider +
                                (offer.provider === "Internet Archive"
                                  ? " · Disponible"
                                  : " · Publicado")
                              : ""}
                        {local && d.durations[k]
                          ? " · " + time(d.durations[k])
                          : ""}
                      </small>
                    </div>
                    <span />
                    {!local && offer && release !== false && (
                      <button onClick={() => watch(k)}>
                        <Play /> Ver en línea
                      </button>
                    )}
                    {local ? (
                      <>
                        <button onClick={() => play(k)}>
                          <Play />
                          Ver
                        </button>
                        <button onClick={() => post("mpv", { key: k })}>
                          MPV
                        </button>
                      </>
                    ) : job ? (
                      <button onClick={() => go("Descargas")}>Ver tarea</button>
                    ) : offer && release !== false ? (
                      <button disabled={sending} onClick={() => automatic(k)}>
                        <Download /> Descargar
                      </button>
                    ) : null}
                    {(local || release !== false) && (
                      <button onClick={() => seen([k], !p.watch[k]?.seen)}>
                        {p.watch[k]?.seen ? "✓ Visto" : "Sin ver"}
                      </button>
                    )}
                  </div>
                );
              })}
              <h2>{a.title.romaji}</h2>
              <small>
                {[a.startDate.day, a.startDate.month, a.startDate.year]
                  .filter(Boolean)
                  .join("/")}{" "}
                · {a.genres.map((g) => genres[g] || g).join(" · ")}
              </small>
              <p>
                {info?.description ||
                  descriptions[a.id] ||
                  a.description?.replace(/<[^>]*>/g, "")}
              </p>
              <small>{a.synonyms.join(" · ")}</small>
              {!!related.length && (
                <>
                  <h2>En la franquicia</h2>
                  {related.map((x) => (
                    <button key={x.id} onClick={() => open(x.id)}>
                      {title(x)} · {label(x)}
                    </button>
                  ))}
                </>
              )}
              {a.relations.edges
                .filter(
                  (e) =>
                    e.node.type === "ANIME" &&
                    !related.some((x) => x.id === e.node.id) &&
                    !group.some((x) => x.id === e.node.id),
                )
                .map(({ node, relationType }) => (
                  <button
                    key={node.id + relationType}
                    onClick={() => {
                      if (items[node.id]) open(node.id);
                      else {
                        go("Buscar");
                        search(node.title.romaji);
                      }
                    }}
                  >
                    {node.title.romaji} · {relationType}
                  </button>
                ))}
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
              onChange={(e) => search(e.target.value)}
            />
          )}
          {page === "Mi lista" && (
            <div className="row">
              {["Todos", "Favoritos", ...statuses].map((s) => (
                <button
                  key={s}
                  className={filter === s ? "primary" : ""}
                  onClick={() => choose(s)}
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
              {busy && <p>Buscando…</p>}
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
          {page === "Descargas" &&
            (!jobs.length ? (
              <p>
                No hay descargas. Abre una ficha para consultar sus fuentes.
              </p>
            ) : (
              jobs.map((j) => (
                <article key={j.key}>
                  <div className="row">
                    <strong>
                      {title(items[+j.key.split(":")[0]])} ·{" "}
                      {display(items, j.key)}
                    </strong>
                    {j.provider}
                    {j.server ? " · " + j.server : ""} ·{" "}
                    {j.quality ? j.quality + "p" : "Calidad sin indicar"} ·{" "}
                    {j.state}
                    <span />
                    {!["Completa", "Cancelada"].includes(j.state) &&
                      ["Pausada", "Cancelada"].map((s, i) => {
                        const action =
                          !i && ["Error", "Pausada"].includes(j.state)
                            ? "En cola"
                            : s;
                        return (
                          <button
                            key={s}
                            onClick={() => post("task", { key: j.key, action })}
                          >
                            {i
                              ? "Cancelar"
                              : action === "En cola"
                                ? "Reanudar"
                                : "Pausar"}
                          </button>
                        );
                      })}
                  </div>
                  <progress
                    max={j.total || 1}
                    value={j.total ? j.bytes : undefined}
                  />
                  {bytes(j.bytes)} / {j.total ? bytes(j.total) : "—"} ·{" "}
                  {bytes(j.rate)}/s{" "}
                  {j.rate && j.total
                    ? " · " + time((j.total - j.bytes) / j.rate) + " restantes"
                    : ""}{" "}
                  {j.error}
                </article>
              ))
            ))}
          {page === "Configuración" && <SettingsPage {...{ d, post, msg }} />}
          {page === "Perfil" && (
            <>
              <div className="row">
                {d.profiles.map((n, i) => (
                  <button
                    className={i === d.active ? "primary" : ""}
                    key={i}
                    onClick={() => post("profile", { index: i })}
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={() => {
                    const name = prompt("Nombre del perfil");
                    if (name) post("profile", { name });
                  }}
                >
                  + Crear perfil
                </button>
              </div>
              <h2>
                {history.filter((k) => p.watch[k].seen).length} episodios vistos
                ·{" "}
                {Math.floor(
                  history.reduce((s, k) => s + p.watch[k].seconds, 0) / 60,
                )}{" "}
                minutos
              </h2>
              <a href="/export">Exportar JSON</a>
              <Import {...{ post, msg }} />
              <h2>Historial</h2>
              <div className="grid">{summaries(history)}</div>
            </>
          )}
        </main>
      )}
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
        <aside>
          <article>
            <h2>Control remoto</h2>
            {pairing.urls.map((url) => (
              <p key={url}>{url}</p>
            ))}
            <button onClick={() => setPairing(undefined)}>Listo</button>
          </article>
        </aside>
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
type Props = {
  post: (s: string, b: unknown) => Promise<boolean>;
  msg: (s: string) => void;
};
function Import({ post, msg }: Props) {
  const [mode, set] = useState("latest");
  return (
    <div className="row">
      <select value={mode} onChange={(e) => set(e.target.value)}>
        <option value="latest">Combinar por fecha</option>
        <option value="keep">Conservar conflictos locales</option>
        <option value="replace">Sustituir perfil</option>
      </select>
      <label>
        Importar JSON
        <input
          type="file"
          accept=".json"
          onChange={async (e) => {
            try {
              const input = JSON.parse(await e.target.files![0].text());
              if (
                mode === "replace" &&
                !confirm("¿Sustituir el perfil actual?")
              )
                return;
              if (await post("import", { mode, input }))
                msg("Perfil importado");
            } catch {
              msg("JSON inválido");
            }
          }}
        />
      </label>
    </div>
  );
}
function SettingsPage({ d, post, msg }: Props & { d: State }) {
  const [c, set] = useState(d.config),
    [disks, list] = useState<string[][]>([]);
  useEffect(() => {
    api("disks")
      .then(list)
      .catch((e) => msg(e.message));
  }, []);
  const p = d.p.prefs;
  return (
    <>
      <h2>Almacenamiento</h2>
      <label>
        Directorio raíz
        <input
          value={c.root}
          onChange={(e) => set({ ...c, root: e.target.value })}
        />
      </label>
      <div className="row">
        Descargas simultáneas
        <input
          type="number"
          min={1}
          max={6}
          value={c.limit}
          onChange={(e) => set({ ...c, limit: +e.target.value })}
        />
        <button
          className="primary"
          onClick={async () => {
            if (await post("config", c)) msg("Configuración guardada");
          }}
        >
          Guardar
        </button>
      </div>
      {disks.map(([device, size, used, free, ...mount], i) => (
        <article key={i}>
          {device} · {mount.join(" ")}
          <progress value={+used} max={+size} />
          {bytes(+used)} de {bytes(+size)} · {bytes(+free)} libres
        </article>
      ))}
      <h2>Reproducción</h2>
      <div className="row">
        Velocidad
        <select
          value={p.speed}
          onChange={(e) => post("prefs", { ...p, speed: +e.target.value })}
        >
          {[0.5, 0.75, 1, 1.25, 1.5, 2].map((s) => (
            <option value={s} key={s}>
              {s}×
            </option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={p.auto}
            onChange={() => post("prefs", { ...p, auto: !p.auto })}
          />{" "}
          Siguiente episodio automático
        </label>
        {(["audio", "sub"] as const).map((k) => (
          <label key={k}>
            {k === "audio" ? "Audio" : "Subtítulos"}{" "}
            <select
              value={p[k]}
              onChange={(e) => post("prefs", { ...p, [k]: e.target.value })}
            >
              {["jpn", "spa", "eng"].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </>
  );
}
function Sources({
  id,
  season,
  download,
  post,
  msg,
  close,
}: Props & {
  id: number;
  season: number;
  download: number;
  close: (ok: boolean) => void;
}) {
  const [text, set] = useState(""),
    [provider, choose] = useState(""),
    [quality, q] = useState(0);
  let rows: Source[] = [];
  try {
    const raw = JSON.parse(text);
    if (
      Array.isArray(raw) &&
      raw.every(
        (r) => r && typeof r.url === "string" && typeof r.episode === "number",
      )
    )
      rows = raw;
  } catch {
    rows = text
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((url, i) => ({
        url: url.trim(),
        episode: download > 0 ? download : i + 1,
        quality: 0,
        provider: "Directo",
        audio: "und",
        sub: "und",
      }));
  }
  if (download > 0) rows = rows.filter((r) => r.episode === download);
  return (
    <aside>
      <article>
        <div className="row">
          <h2>
            Temporada {season} {download > 0 ? " · E" + download : ""}
          </h2>
          <span />
          <button onClick={() => close(false)}>
            <X />
          </button>
        </div>
        <p>
          Usa enlaces directos de descarga autorizada.{" "}
          {download < 0 ? "Una URL por línea desde el episodio 1." : ""} También
          puedes pegar un manifiesto JSON con variantes.
        </p>
        <label>
          Abrir manifiesto
          <input
            type="file"
            accept=".json,.txt"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                if (file.size > 4000000) return msg("Archivo demasiado grande");
                set(await file.text());
                choose("");
                q(0);
              }
            }}
          />
        </label>
        <textarea
          autoFocus
          placeholder={
            '[{"episode":1,"url":"https://…","provider":"Directo","quality":1080,"audio":"ja","sub":"es"}]'
          }
          value={text}
          onChange={(e) => {
            set(e.target.value);
            choose("");
            q(0);
          }}
        />
        <div className="row">
          <select value={provider} onChange={(e) => choose(e.target.value)}>
            <option value="">Proveedor automático</option>
            {[...new Set(rows.map((r) => String(r.provider || "Directo")))].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
          <select value={quality} onChange={(e) => q(+e.target.value)}>
            <option value={0}>Mejor disponible</option>
            {[
              ...new Set(
                rows.map((r) => Number(r.quality || 0)).filter(Boolean),
              ),
            ].map((s) => (
              <option key={s} value={s}>
                {s}p
              </option>
            ))}
          </select>
        </div>
        <button
          className="primary"
          onClick={async () => {
            if (!rows.length)
              return msg("Agrega una fuente para este episodio");
            if (await post("queue", { id, season, rows, provider, quality }))
              close(true);
          }}
        >
          <Download /> Descargar {download < 0 ? "temporada" : "episodio"}
        </button>
      </article>
    </aside>
  );
}
type Track = {
  index: number;
  codec_type: string;
  tags?: { language: string; title: string };
};
function Player({
  remoteDisplay,
  k,
  online,
  advance,
  canStream,
  d,
  post,
  play,
  msg,
}: Props & {
  remoteDisplay: boolean;
  online?: Online;
  advance: (k: string) => void;
  canStream: (k: string) => boolean;
  k: string;
  d: State;
  play: (s: string) => void;
}) {
  const [fitScreen, setFitScreen] = useState(remoteDisplay);
  function fullscreen() {
    setFitScreen(true);
    if (
      !document.fullscreenElement &&
      document.documentElement.requestFullscreen
    )
      void document.documentElement.requestFullscreen().catch(() => {});
  }
  useEffect(() => {
    if (remoteDisplay) fullscreen();
  }, [remoteDisplay]);
  const ref = useRef<HTMLVideoElement>(null),
    p = d.p.prefs,
    [tracks, set] = useState<Track[]>([]),
    [audio, switchTo] = useState(-1),
    [failed, fail] = useState(false);
  const sequence = episodes(d.items, d.items[+k.split(":")[0]], d.files),
    next = sequence[sequence.indexOf(k) + 1];
  const pos = useRef(d.p.watch[k]?.seen ? 0 : d.p.watch[k]?.pos || 0);
  useEffect(() => {
    if (online) return;
    api("tracks", { key: k })
      .then((t: Track[]) => {
        set(t);
        const a = t.filter((x) => x.codec_type === "audio");
        const preferred = a.find((x) => x.tags?.language === p.audio);
        if (preferred && preferred !== a[0]) switchTo(preferred.index);
      })
      .catch((e) => msg(e.message));
  }, []);
  useEffect(() => {
    const v = ref.current!;
    let seconds = 0,
      last = performance.now(),
      ended = false;
    function save() {
      if (!v.readyState || ended) return;
      const seen = v.ended;
      ended = seen;
      pos.current = v.currentTime;
      void post("watch", {
        keys: [k],
        value: { pos: v.currentTime, seen, seconds },
      });
      seconds = 0;
    }
    function tick() {
      const now = performance.now();
      if (!v.paused) seconds += Math.min(1, (now - last) / 1000);
      last = now;
    }
    function key(e: KeyboardEvent) {
      if ((e.target as Element).matches("select")) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (v.paused) void v.play().catch(() => fail(true));
        else v.pause();
      }
      if (e.key === "ArrowRight") v.currentTime += 10;
      if (e.key === "ArrowLeft") v.currentTime -= 10;
      if (e.key === "f") void v.requestFullscreen();
      if (e.key === "Escape") play("");
    }
    const timer = setInterval(save, 4000),
      clock = setInterval(tick, 500);
    v.onpause = save;
    v.onended = () => {
      save();
      void (async () => {
        const queued = await api("remote-ended", {}).catch(() => ({
          handled: false,
        }));
        if (
          !queued.handled &&
          v.isConnected &&
          p.auto &&
          (d.files.includes(next) || canStream(next))
        )
          advance(next);
      })();
    };
    function remoteControl(event: Event) {
      const { action, value } = (
        event as CustomEvent<{ action: string; value: number }>
      ).detail;
      if (action === "fullscreen") fullscreen();
      if (action === "seek" && Number.isFinite(v.duration))
        v.currentTime = v.duration * value;
      if (action === "volume") v.volume = value;
      if (action === "toggle") {
        if (v.paused) void v.play().catch(() => fail(true));
        else v.pause();
      }
      if (action === "back") v.currentTime = Math.max(0, v.currentTime - 10);
      if (action === "forward" && Number.isFinite(v.duration))
        v.currentTime = Math.min(v.duration, v.currentTime + 10);
      if (action === "up") v.volume = Math.min(1, v.volume + 0.1);
      if (action === "down") v.volume = Math.max(0, v.volume - 0.1);
      if (action === "next" && (d.files.includes(next) || canStream(next)))
        advance(next);
    }
    window.addEventListener("megu-remote", remoteControl);
    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", save);
    return () => {
      save();
      clearInterval(timer);
      clearInterval(clock);
      window.removeEventListener("megu-remote", remoteControl);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pagehide", save);
    };
  }, [audio]);
  useEffect(() => {
    if (!online || online.local) return;
    const v = ref.current!;
    let stop = false,
      dispose = () => {};
    const error = (text: string) => {
      if (!stop) {
        fail(true);
        msg(text);
      }
    };
    if (!online.hls || v.canPlayType("application/vnd.apple.mpegurl"))
      v.src = online.path;
    else
      void import("hls.js")
        .then(({ default: Hls }) => {
          if (stop) return;
          if (!Hls.isSupported()) {
            error("HLS no compatible. Abre en MPV.");
            return;
          }
          const h = new Hls({
            enableWorker: false,
            maxBufferLength: 25,
            fragLoadingMaxRetry: 0,
            manifestLoadingMaxRetry: 0,
            levelLoadingMaxRetry: 0,
          });
          dispose = () => h.destroy();
          h.on(Hls.Events.ERROR, (_, e) => {
            if (e.fatal || [401, 403, 429].includes(e.response?.code || 0)) {
              h.stopLoad();
              error(
                "Error de reproducción HLS · " +
                  (e.response?.code || e.details),
              );
            }
          });
          h.loadSource(online.path);
          h.attachMedia(v);
        })
        .catch(() => error("No se pudo iniciar HLS"));
    return () => {
      stop = true;
      dispose();
    };
  }, []);

  return (
    <aside className={fitScreen ? "player player-fit-screen" : "player"}>
      <div className="row">
        <button onClick={() => play("")}>
          <ArrowLeft /> Volver
        </button>
        {display(d.items, k)}
        <span />
        <button onClick={fullscreen} aria-label="Pantalla completa">
          ⛶
        </button>
        {failed && "No se pudo reproducir. Prueba con MPV."}
        <button
          onClick={async () => {
            ref.current?.pause();
            if (ref.current?.readyState)
              await post("watch", {
                keys: [k],
                value: {
                  pos: ref.current.currentTime,
                  seen: false,
                  seconds: 0,
                },
              });
            if (await post("mpv", { key: k, stream: online?.path })) play("");
          }}
        >
          Abrir en MPV
        </button>
        {!online && (
          <select
            aria-label="Audio"
            value={audio}
            onChange={(e) => {
              pos.current = ref.current!.currentTime;
              fail(false);
              switchTo(+e.target.value);
            }}
          >
            <option value={-1}>Audio original</option>
            {tracks
              .filter((t) => t.codec_type === "audio")
              .map((t) => (
                <option key={t.index} value={t.index}>
                  {t.tags?.language || t.index}
                </option>
              ))}
          </select>
        )}
        {(d.files.includes(next) || canStream(next)) && (
          <button onClick={() => advance(next)}>Siguiente</button>
        )}
      </div>
      <video
        data-episode={k}
        ref={ref}
        controls
        autoPlay
        onError={() => fail(true)}
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = pos.current;
          e.currentTarget.playbackRate = p.speed;
        }}
        src={
          online
            ? undefined
            : audio < 0
              ? "/play/" + k
              : "/audio/" + k + "/" + audio
        }
      >
        {tracks
          .filter((t) => t.codec_type === "subtitle")
          .map((t) => (
            <track
              key={t.index}
              kind="subtitles"
              label={t.tags?.title || t.tags?.language || String(t.index)}
              srcLang={t.tags?.language || "und"}
              default={t.tags?.language === p.sub}
              src={"/sub/" + k + "/" + t.index}
            />
          ))}
      </video>
    </aside>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

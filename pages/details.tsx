import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Clapperboard,
  Download,
  Heart,
  Infinity as Endless,
  LoaderCircle,
  Play,
  Plus,
  Star,
} from "lucide-react";
import { useApp } from "../shared/app";
import { EpisodeRow, Menu, Ranges, span as size } from "../player/episodes";
import { Offline } from "./explore";
import { back, navigate } from "../shared/route";
import {
  aired,
  display,
  episodeMeta,
  episodes,
  franchise,
  label,
  marathon as plan,
  numbering,
  resume,
  serial,
  series,
  units,
} from "../shared/series";
import {
  airing,
  api,
  Blank,
  descriptions,
  empty,
  formats,
  genres,
  minutes,
  picture,
  plain,
  Posters,
  Rail,
  relations,
  span,
  statuses,
  title,
  type Intent,
} from "../shared/shared";

type Offers = Record<string, { provider: string; thumbnail?: string }>;
type Found = {
  id: number;
  offers: Offers;
  description: string;
  errors: string[];
};

export function Detail({
  id,
  ask,
  advanced,
  reload,
}: {
  id: number;
  ask: (intent: Intent) => void;
  advanced: () => void;
  reload: () => Promise<unknown>;
}) {
  const app = useApp(),
    { d, items, online, local, finished, started, open, go, play, post } = app,
    { p, files, jobs } = d;
  const [found, offers] = useState<Found>(),
    [jk, setJK] = useState<{ keys: string[]; errors: string[] }>(),
    [provider, setProvider] = useState(""),
    [sending, send] = useState(false),
    [at, slice] = useState<number>(),
    [long, expand] = useState(false),
    [missing, miss] = useState(false);
  useEffect(() => {
    let stop = false;
    miss(false);
    if (!online) return;
    void (async () => {
      try {
        await api("inspect", { id });
        if (!stop) await reload();
      } catch {}
      if (stop) return;
      miss(true);
      void api("jk", { id })
        .then((r) => !stop && setJK(r))
        .catch((e) => !stop && setJK({ keys: [], errors: [e.message] }));
      try {
        const r = await api("offers", { id });
        if (!stop) offers({ ...r, id });
      } catch (e: any) {
        if (!stop)
          offers({
            id,
            offers: {},
            errors: ["AnimeAV1 · " + e.message],
            description: "",
          });
      }
    })();
    return () => {
      stop = true;
    };
  }, [id, online]);
  const a = items[id];
  if (!a)
    return (
      <main>
        {!online ? (
          <Offline />
        ) : missing ? (
          <>
            <h1>No encontrado</h1>
            <p>Esta ficha no está en AniList.</p>
            <button className="primary" onClick={() => go("Buscar")}>
              Buscar
            </button>
          </>
        ) : (
          <Blank
            icon={<LoaderCircle className="spin" />}
            title="Abriendo la ficha…"
            text=""
          />
        )}
      </main>
    );
  const f = p.flags[id] || empty,
    flag = (change: object) => app.flag(id, change);
  const season = numbering(a).season,
    group = series(items, a),
    related = franchise(items, a).filter(
      (x) => !group.some((y) => y.id === x.id),
    ),
    parts = units(items, a),
    count = parts.reduce((n, x) => n + (x.episodes || 0), 0);
  const choices = group.filter(
    (x, i) =>
      group.findIndex((y) => numbering(y).season === numbering(x).season) === i,
  );
  const primary = (online && found?.offers) || {},
    jkKeys = (online && jk?.keys) || [];
  const current =
    provider ||
    (Object.keys(primary).length
      ? Object.values(primary)[0].provider
      : jkKeys.length
        ? "JKAnime"
        : "");
  const available: Offers =
    current === "JKAnime"
      ? Object.fromEntries(
          jkKeys.map((k) => [
            k,
            { provider: "JKAnime", thumbnail: primary[k]?.thumbnail },
          ]),
        )
      : primary;
  const sources = [
    ...new Set([
      ...Object.values(primary).map((o) => o.provider),
      ...(jkKeys.length ? ["JKAnime"] : []),
    ]),
  ];
  const keys = episodes(items, a, [
    ...files,
    ...Object.keys(available),
    ...Object.keys(p.watch),
  ]);
  const release = (k: string) => {
    const [i, , ep] = k.split(":").map(Number);
    return aired(items[i], ep);
  };
  // Con todos los proveedores consultados y sin errores, lo que no está no se ofrece.
  const consulted = !!found && !!jk && !jk.errors.length;
  const reachable = (k: string) =>
    local(k) ||
    (online &&
      (!!primary[k] ||
        jkKeys.includes(k) ||
        (!consulted && release(k) === true)));
  const watchable = keys.filter((k) => local(k) || release(k) !== false);
  const seenCount = watchable.filter(finished).length;
  const length = (k: string) =>
    d.durations[k] || minutes(items[+k.split(":")[0]]) * 60;
  const left = watchable
    .filter((k) => !finished(k))
    .reduce((n, k) => n + length(k) - (started(k) ? p.watch[k].pos : 0), 0);
  // La ficha propone el mismo capítulo que Inicio.
  const proposed = resume(items, p, files, d.durations, online).find(
    (k) => keys.includes(k) && reachable(k),
  );
  const next =
    proposed ||
    keys.find((k) => local(k) && !finished(k)) ||
    keys.find((k) => reachable(k) && !finished(k)) ||
    keys.find(reachable);
  const task = (k: string) =>
    jobs.find(
      (j) => j.key === k && !["Cancelada", "Completa"].includes(j.state),
    );
  const pending = keys.filter((k) => available[k] && !local(k) && !task(k));
  const part = at ?? Math.max(0, Math.floor(keys.indexOf(next || "") / size));
  const page =
    keys.length > size ? keys.slice(part * size, (part + 1) * size) : keys;
  const synopsis =
    found?.description ||
    descriptions[id] ||
    d.season?.about[id] ||
    plain(a.description);
  const mark = (list: string[], seen: boolean) =>
    post("watch", { keys: list, value: { pos: 0, seen } });
  const whole = watchable.length > 0 && seenCount === watchable.length;
  const marathons = plan(items, a, p, files, d.durations, online);
  async function save(key?: string) {
    if (current === "JKAnime") {
      const first = key || pending[0];
      if (first)
        ask({ key: first, provider: current, mode: "download", season: !key });
      return;
    }
    send(true);
    try {
      const ok = await post("auto", { id, key });
      if (ok && !key) go("Descargas");
    } finally {
      send(false);
    }
  }
  const elsewhere = a.relations.edges.filter(
    (e) =>
      e.node.type === "ANIME" &&
      ![...related, ...group].some((x) => x.id === e.node.id),
  );
  return (
    <>
      <div
        className="hero detail"
        key={id}
        style={{ backgroundImage: "url(" + picture(a, true) + ")" }}
      >
        <div className="copy">
          <button className="return" onClick={back}>
            <ArrowLeft size={18} /> Volver
          </button>
          <div className="eyebrow">{a.title.native}</div>
          <h1 className={title(a).length > 28 ? "long" : ""}>{title(a)}</h1>
          <div className="meta">
            {!!a.averageScore && (
              <b>
                <Star size={16} fill="currentColor" /> {a.averageScore / 10}
              </b>
            )}
            <span className="tag">{airing[a.status] || a.startDate.year}</span>
            {!!a.startDate.year && <span>{a.startDate.year}</span>}
            <span>
              {count > 1
                ? count + " episodios"
                : (formats[a.format] || a.format) +
                  (a.duration ? " · " + a.duration + " min" : "")}
            </span>
            <span>
              {a.genres
                .slice(0, 2)
                .map((g) => genres[g] || g)
                .join(" · ")}
            </span>
          </div>
          <p className={long ? "full" : ""}>{synopsis}</p>
          {synopsis.length > 170 && (
            <button
              className="expand"
              aria-expanded={long}
              onClick={() => expand(!long)}
            >
              {long ? "Menos" : "Leer más"}
            </button>
          )}
          {seenCount > 0 && watchable.length > 1 && (
            <div className="advance">
              <progress
                aria-label="Avance de la temporada"
                max={watchable.length}
                value={seenCount}
              />
              <small>
                {whole
                  ? "Temporada vista"
                  : seenCount +
                    " de " +
                    watchable.length +
                    " vistos · quedan " +
                    span(left)}
              </small>
            </div>
          )}
          <div className="actions">
            {next && (
              <button className="primary" onClick={() => play(next, current)}>
                <Play fill="currentColor" />
                {started(next)
                  ? "Continuar"
                  : whole
                    ? "Ver de nuevo"
                    : local(next)
                      ? "Reproducir"
                      : "Ver en línea"}{" "}
                {serial(a) || count > 1 ? display(items, next) : ""}
              </button>
            )}
            {marathons.length > 1 && marathons.some(reachable) && (
              <button
                className="secondary"
                title={
                  marathons.length +
                  " capítulos seguidos, sin openings ni endings"
                }
                onClick={() => app.marathon(id)}
              >
                <Endless /> Maratón
              </button>
            )}
            <button
              className="secondary"
              aria-pressed={f.list}
              onClick={() => flag({ list: !f.list })}
            >
              {f.list ? <Check /> : <Plus />} Mi lista
            </button>
            <button
              className="round"
              aria-label="Favoritos"
              aria-pressed={f.favorite}
              onClick={() => flag({ favorite: !f.favorite })}
            >
              <Heart fill={f.favorite ? "#ff485d" : "none"} />
            </button>
            <div className="track">
              <select
                aria-label="Estado"
                value={f.status}
                onChange={(e) => flag({ status: e.target.value, list: true })}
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
              </select>
            </div>
          </div>
        </div>
      </div>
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
          {!!pending.length && (
            <button disabled={sending} onClick={() => save()}>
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
                        label: whole
                          ? "Marcar todo como no visto"
                          : "Marcar todo como visto",
                        run: () => mark(watchable, !whole),
                      },
                    ]
                  : []),
                { label: "Importación avanzada", run: advanced },
              ]}
            />
          )}
        </div>
        {!online ? (
          <p className="note" role="status">
            Sin conexión: solo se pueden ver los episodios descargados.
          </p>
        ) : (
          !sources.length &&
          (!found || !jk ? (
            <p className="note" role="status">
              Buscando fuentes en línea…
            </p>
          ) : (
            a.status !== "NOT_YET_RELEASED" && (
              <details className="note">
                <summary>No hay fuentes en línea por ahora</summary>
                {[...found.errors, ...jk.errors].join(" · ") ||
                  "Ningún proveedor publica esta temporada."}
              </details>
            )
          ))
        )}
        {!keys.length && (
          <p>
            {a.status === "NOT_YET_RELEASED"
              ? "Aún no se estrena."
              : "Todavía no hay episodios confirmados."}
          </p>
        )}
        {keys.length > size && (
          <Ranges
            codes={keys.map((k) => display(items, k))}
            value={part}
            choose={slice}
          />
        )}
        <div className="episodes">
          {page.map((k) => {
            const [media, , ep] = k.split(":").map(Number),
              unit = items[media],
              out = release(k),
              here = local(k),
              offer = out === false ? undefined : available[k],
              job = here ? undefined : task(k),
              meta = episodeMeta(unit, ep),
              code = display(items, k),
              known = d.durations[k],
              pos = p.watch[k]?.pos || 0,
              date = unit.airingSchedule?.nodes.find(
                (n) => n.episode === ep,
              )?.airingAt;
            const watch = {
              label: started(k) ? "Continuar" : here ? "Ver" : "Ver en línea",
              run: () => play(k, offer?.provider),
            };
            const state = here
              ? started(k) && known
                ? "Quedan " + Math.ceil((known - pos) / 60) + " min"
                : known
                  ? Math.round(known / 60) + " min · Descargado"
                  : "Descargado"
              : job
                ? job.state +
                  (job.total
                    ? " · " + Math.floor((job.bytes / job.total) * 100) + " %"
                    : "")
                : out === false
                  ? date
                    ? "Se estrena el " +
                      new Date(date * 1000).toLocaleDateString("es", {
                        day: "numeric",
                        month: "long",
                      })
                    : "Sin estrenar"
                  : !online
                    ? "Necesita conexión"
                    : offer
                      ? "Disponible en " + offer.provider
                      : "No descargado";
            return (
              <EpisodeRow
                key={k}
                code={code}
                number={code.match(/\d+$/)?.[0] || String(ep)}
                name={meta?.title}
                detail={state}
                image={
                  here || offer?.thumbnail || meta?.thumbnail
                    ? "/thumb/" + k
                    : undefined
                }
                fallback={picture(unit, true)}
                progress={started(k) ? pos / length(k) : 0}
                seen={finished(k)}
                main={
                  here
                    ? watch
                    : job
                      ? {
                          label: "Ver descarga",
                          run: () => go("Descargas"),
                          quiet: true,
                        }
                      : offer
                        ? watch
                        : undefined
                }
                actions={[
                  ...(here && !d.kiosk
                    ? [
                        {
                          label: "Abrir en MPV",
                          run: () => post("mpv", { key: k }),
                        },
                      ]
                    : []),
                  ...(!here && job && offer ? [watch] : []),
                  ...(!here && offer
                    ? [
                        {
                          label: "Elegir servidor",
                          run: () =>
                            ask({
                              key: k,
                              mode: "stream",
                              provider: offer.provider,
                            }),
                        },
                      ]
                    : []),
                  ...(!here && !job && offer
                    ? [
                        {
                          label: "Descargar",
                          disabled: sending,
                          run: () => save(k),
                        },
                      ]
                    : []),
                  ...(reachable(k)
                    ? [
                        {
                          label: d.queue.keys.includes(k)
                            ? "Quitar de la cola"
                            : "Añadir a la cola",
                          run: async () => {
                            const inside = d.queue.keys.includes(k);
                            if (
                              await post(
                                "playlist",
                                inside
                                  ? { action: "remove", key: k }
                                  : { action: "add", keys: [k] },
                              )
                            )
                              app.msg(
                                code +
                                  (inside
                                    ? " fuera de la cola"
                                    : " se verá a continuación"),
                              );
                          },
                        },
                      ]
                    : []),
                  ...(here || out !== false
                    ? [
                        {
                          label: finished(k)
                            ? "Marcar como no visto"
                            : "Marcar como visto",
                          run: () => mark([k], !finished(k)),
                        },
                        ...(watchable.indexOf(k) > 0 && !finished(k)
                          ? [
                              {
                                label: "Marcar hasta aquí como visto",
                                run: () =>
                                  mark(
                                    watchable
                                      .slice(0, watchable.indexOf(k) + 1)
                                      .filter((x) => !finished(x)),
                                    true,
                                  ),
                              },
                            ]
                          : []),
                      ]
                    : []),
                ]}
              />
            );
          })}
        </div>
        <h2>Información</h2>
        <dl>
          <dt>Estreno</dt>
          <dd>
            {a.startDate.year
              ? new Date(
                  a.startDate.year,
                  (a.startDate.month || 1) - 1,
                  a.startDate.day || 1,
                ).toLocaleDateString("es", {
                  day: a.startDate.day ? "numeric" : undefined,
                  month: a.startDate.month ? "long" : undefined,
                  year: "numeric",
                })
              : "Sin fecha"}
          </dd>
          <dt>Emisión</dt>
          <dd>{airing[a.status] || "Sin datos"}</dd>
          <dt>Géneros</dt>
          <dd>{a.genres.map((g) => genres[g] || g).join(", ") || "—"}</dd>
          {!!a.studios?.nodes.length && (
            <>
              <dt>Estudio</dt>
              <dd>{a.studios.nodes.map((s) => s.name).join(", ")}</dd>
            </>
          )}
          {!!a.synonyms.length && (
            <>
              <dt>También conocido como</dt>
              <dd>{a.synonyms.slice(0, 6).join(", ")}</dd>
            </>
          )}
        </dl>
        {/* En la consola abriría una ventana de la que no se sale con el mando. */}
        {online &&
          !d.kiosk &&
          a.trailer?.site === "youtube" &&
          /^[\w-]{6,20}$/.test(a.trailer.id) && (
            <a
              className="secondary trailer"
              target="_blank"
              rel="noreferrer"
              href={"https://www.youtube.com/watch?v=" + a.trailer.id}
            >
              <Clapperboard /> Ver tráiler en YouTube
            </a>
          )}
        {!!related.length && (
          <Rail label="En la franquicia">
            <Posters list={related} />
          </Rail>
        )}
        {!!elsewhere.length && (
          <>
            <h2>También relacionado</h2>
            <div className="chips">
              {elsewhere.map(({ node, relationType }) => (
                <button
                  key={node.id + relationType}
                  disabled={!online && !items[node.id]}
                  onClick={() => open(node.id)}
                >
                  {node.title.romaji}
                  <small>{relations[relationType] || "Relacionado"}</small>
                </button>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}

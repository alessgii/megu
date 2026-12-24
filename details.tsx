import React from "react";
import type { Anime } from "./catalog";
import type { Job } from "./download";
import { EpisodeRow } from "./episodes";
import { aired, display, episodeMeta } from "./series";
import { airing, genres, picture, type State } from "./shared";

export function EpisodeList({
  keys,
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
  download,
  queue,
}: {
  keys: string[];
  d: State;
  available: Record<string, { provider: string; thumbnail?: string }>;
  sending: boolean;
  started: (key: string) => boolean;
  finished: (key: string) => boolean;
  task: (key: string) => Job | undefined;
  play: (key: string) => void;
  watch: (key: string) => void;
  seen: (keys: string[], seen: boolean) => unknown;
  post: (op: string, body: unknown) => Promise<boolean>;
  download: (key: string) => unknown;
  queue: () => void;
}) {
  const { items, p, files } = d;
  return (
    <div className="episodes">
      {keys.map((k) => {
        const [media, , ep] = k.split(":").map(Number),
          unit = items[media],
          release = aired(unit, ep),
          local = files.includes(k),
          offer = release === false ? undefined : available[k],
          job = local ? undefined : task(k),
          meta = episodeMeta(unit, ep),
          code = display(items, k),
          length = d.durations[k],
          pos = p.watch[k]?.pos || 0,
          date = unit.airingSchedule?.nodes.find(
            (n) => n.episode === ep,
          )?.airingAt;
        const online = {
          label: "Ver en línea",
          run: () => watch(k),
        };
        const state = local
          ? started(k) && length
            ? "Quedan " + Math.ceil((length - pos) / 60) + " min"
            : length
              ? Math.round(length / 60) + " min · Descargado"
              : "Descargado"
          : job
            ? job.state +
              (job.total
                ? " · " + Math.floor((job.bytes / job.total) * 100) + " %"
                : "")
            : release === false
              ? date
                ? "Se estrena el " +
                  new Date(date * 1000).toLocaleDateString("es", {
                    day: "numeric",
                    month: "long",
                  })
                : "Sin estrenar"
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
              local || offer?.thumbnail || meta?.thumbnail
                ? "/thumb/" + k
                : undefined
            }
            fallback={picture(unit, true)}
            progress={length && started(k) ? pos / length : 0}
            seen={!!finished(k)}
            main={
              local
                ? {
                    label: started(k) ? "Continuar" : "Ver",
                    run: () => play(k),
                  }
                : job
                  ? {
                      label: "Ver descarga",
                      run: () => queue(),
                      quiet: true,
                    }
                  : offer
                    ? online
                    : undefined
            }
            actions={[
              ...(local
                ? [
                    {
                      label: "Abrir en MPV",
                      run: () => post("mpv", { key: k }),
                    },
                  ]
                : []),
              ...(!local && job && offer ? [online] : []),
              ...(!local && !job && offer
                ? [
                    {
                      label: "Descargar",
                      disabled: sending,
                      run: () => download(k),
                    },
                  ]
                : []),
              ...(local || release !== false
                ? [
                    {
                      label: finished(k)
                        ? "Marcar como no visto"
                        : "Marcar como visto",
                      run: () => seen([k], !finished(k)),
                    },
                  ]
                : []),
            ]}
          />
        );
      })}
    </div>
  );
}

export function About({ a }: { a: Anime }) {
  return (
    <>
      <h2>Información</h2>
      <dl>
        <dt>Estreno</dt>
        <dd>
          {a.startDate.year
            ? [a.startDate.day, a.startDate.month, a.startDate.year]
                .filter(Boolean)
                .join("/")
            : "Sin fecha"}
        </dd>
        <dt>Emisión</dt>
        <dd>{airing[a.status] || "Sin datos"}</dd>
        <dt>Géneros</dt>
        <dd>{a.genres.map((g) => genres[g] || g).join(", ") || "—"}</dd>
        {!!a.synonyms.length && (
          <>
            <dt>También conocido como</dt>
            <dd>{a.synonyms.join(", ")}</dd>
          </>
        )}
      </dl>
    </>
  );
}

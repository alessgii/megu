import React from "react";
import {
  CircleAlert,
  CircleCheck,
  Download,
  Pause,
  Play,
  RotateCw,
  WifiOff,
} from "lucide-react";
import type { Anime } from "../shared/catalog";
import type { Job } from "../server/download";
import { Cover } from "../shared/cover";
import { Menu } from "../player/episodes";
import { display } from "../shared/series";

type Post = (op: string, body: unknown) => Promise<boolean>;
type Tools = {
  items: Record<number, Anime>;
  post: Post;
  open: (id: number) => void;
};
const size = (n: number) =>
  n >= 1e9
    ? (n / 1e9).toLocaleString("es", { maximumFractionDigits: 1 }) + " GB"
    : (n / 1e6).toLocaleString("es", { maximumFractionDigits: 0 }) + " MB";
const speed = (n: number) =>
  (n / 1e6).toLocaleString("es", { maximumFractionDigits: 1 }) + " MB/s";
const left = (seconds: number) =>
  seconds < 60
    ? "menos de 1 min"
    : seconds < 3600
      ? Math.ceil(seconds / 60) + " min"
      : Math.floor(seconds / 3600) +
        " h " +
        Math.round((seconds % 3600) / 60) +
        " min";
const plural = (n: number) => n + (n === 1 ? " episodio" : " episodios");
export const running = (j: Job) =>
  ["Descargando", "Verificando"].includes(j.state);
export const pending = (j: Job) =>
  running(j) || ["En cola", "Pausada"].includes(j.state);
const media = (j: Job) => +j.key.split(":")[0];

function groups(jobs: Job[]) {
  const found = new Map<number, Job[]>();
  for (const j of jobs)
    found.set(media(j), [...(found.get(media(j)) || []), j]);
  return [...found].map(
    ([id, list]) =>
      [
        id,
        list.sort((a, b) =>
          a.key.localeCompare(b.key, "es", { numeric: true }),
        ),
      ] as const,
  );
}
const act = (post: Post, jobs: Job[], action: string) =>
  post("tasks", { keys: jobs.map((j) => j.key), action });

function Row({ j, items, post }: { j: Job } & Omit<Tools, "open">) {
  const percent = j.total ? Math.floor((j.bytes / j.total) * 100) : 0;
  const code = display(items, j.key);
  const facts =
    j.state === "Descargando"
      ? [
          j.total ? percent + " %" : "Conectando…",
          j.total ? size(j.bytes) + " de " + size(j.total) : "",
          j.rate ? speed(j.rate) : "",
          j.rate && j.total
            ? "quedan " + left((j.total - j.bytes) / j.rate)
            : "",
        ]
      : j.state === "Verificando"
        ? ["Comprobando que el vídeo esté completo"]
        : j.state === "Pausada"
          ? ["En pausa", j.total ? percent + " %" : ""]
          : j.state === "En cola"
            ? [j.error || "En cola"]
            : [j.error || "No se pudo descargar"];
  const source = [
    j.provider,
    j.server,
    j.quality ? j.quality + "p" : "",
  ].filter(Boolean);
  const main = ["Error", "Pausada"].includes(j.state)
    ? {
        label: j.state === "Error" ? "Reintentar" : "Reanudar",
        to: "En cola",
        icon: j.state === "Error" ? <RotateCw /> : <Play />,
      }
    : { label: "Pausar", to: "Pausada", icon: <Pause /> };
  return (
    <div className="job">
      <div>
        <strong>
          {code} <small>{source.join(" · ")}</small>
        </strong>
        <small className={j.state === "Error" ? "problem" : ""}>
          {facts.filter(Boolean).join(" · ")}
        </small>
      </div>
      <button
        className="secondary"
        aria-label={main.label}
        onClick={() => act(post, [j], main.to)}
      >
        {main.icon}
        <b>{main.label}</b>
      </button>
      <Menu
        label={"Más opciones de " + code}
        actions={[
          {
            label: j.state === "Error" ? "Quitar de la lista" : "Cancelar",
            run: () => act(post, [j], "Cancelada"),
          },
        ]}
      />
      {(running(j) || (j.state === "Pausada" && percent > 0)) && (
        <progress
          className={j.state === "Pausada" ? "paused" : ""}
          aria-label={"Avance de " + code}
          max={j.total || 1}
          value={j.state === "Verificando" || !j.total ? undefined : j.bytes}
        />
      )}
    </div>
  );
}

function Series({
  id,
  summary,
  items,
  open,
  children,
}: {
  id: number;
  summary: string;
  children?: React.ReactNode;
} & Omit<Tools, "post">) {
  const a = items[id];
  return (
    <article className="batch">
      <button
        className="cover"
        aria-label={"Abrir " + (a?.title.romaji || "la ficha")}
        onClick={() => open(id)}
      >
        <Cover id={id} />
      </button>
      <div>
        <div className="top">
          <h3>{a?.title.romaji || "Serie " + id}</h3>
          <small>{summary}</small>
        </div>
        {children}
      </div>
    </article>
  );
}

export function Downloads({
  jobs,
  items,
  post,
  open,
  explore,
  online,
}: Tools & { jobs: Job[]; explore: () => void; online: boolean }) {
  const active = jobs.filter(pending),
    failed = jobs.filter((j) => j.state === "Error"),
    done = jobs.filter((j) => j.state === "Completa");
  const paused = active.filter((j) => j.state === "Pausada"),
    going = active.filter((j) => j.state !== "Pausada");
  const rate = active.reduce((n, j) => n + (running(j) ? j.rate : 0), 0);
  if (!active.length && !failed.length && !done.length)
    return (
      <div className="blank">
        <Download />
        <h2>No hay descargas</h2>
        <p>
          Abre un anime y elige «Descargar» en un episodio o en la temporada.
        </p>
        <button className="primary" onClick={explore}>
          Explorar anime
        </button>
      </div>
    );
  return (
    <>
      {!online && !!going.length && (
        <p className="calm">
          <WifiOff /> Sin conexión. Las descargas siguen solas cuando vuelva.
        </p>
      )}
      {!!active.length && (
        <section>
          <div className="row heading">
            <h2>En curso</h2>
            <small>
              {plural(active.length)}
              {rate ? " · " + speed(rate) : ""}
            </small>
            <span />
            <div className="tools">
              {!!paused.length && (
                <button onClick={() => act(post, paused, "En cola")}>
                  Reanudar todo
                </button>
              )}
              {!!going.length && (
                <button onClick={() => act(post, going, "Pausada")}>
                  Pausar todo
                </button>
              )}
            </div>
          </div>
          {groups(active).map(([id, list]) => {
            const queued = list.filter((j) => j.state === "En cola"),
              shown = list.filter((j) => j.state !== "En cola"),
              ready = done.filter((j) => media(j) === id).length;
            // Sin nada en marcha, el primero en cola explica qué se espera.
            if (!shown.length) shown.push(queued.shift()!);
            return (
              <Series
                key={id}
                {...{ id, items, open }}
                summary={
                  (ready ? plural(ready) + " listos · " : "") +
                  plural(list.length) +
                  " por descargar"
                }
              >
                {shown.map((j) => (
                  <Row key={j.key} {...{ j, items, post }} />
                ))}
                {!!queued.length && (
                  <details>
                    <summary>{queued.length} más en cola</summary>
                    {queued.map((j) => (
                      <Row key={j.key} {...{ j, items, post }} />
                    ))}
                  </details>
                )}
              </Series>
            );
          })}
        </section>
      )}
      {!!failed.length && (
        <section>
          <div className="row heading">
            <h2>
              <CircleAlert className="problem" /> Con error
            </h2>
            <small>{plural(failed.length)}</small>
            <span />
            <button onClick={() => act(post, failed, "En cola")}>
              Reintentar todo
            </button>
          </div>
          {groups(failed).map(([id, list]) => (
            <Series
              key={id}
              {...{ id, items, open }}
              summary={plural(list.length)}
            >
              {list.map((j) => (
                <Row key={j.key} {...{ j, items, post }} />
              ))}
            </Series>
          ))}
        </section>
      )}
      {!!done.length && (
        <section>
          <div className="row heading">
            <h2>
              <CircleCheck className="fine" /> Completas
            </h2>
            <small>{plural(done.length)}</small>
            <span />
            <button
              title="Los vídeos se quedan en tu biblioteca"
              onClick={() => post("clear", {})}
            >
              Limpiar lista
            </button>
          </div>
          <div className="batches">
            {groups(done).map(([id, list]) => (
              <Series
                key={id}
                {...{ id, items, open }}
                summary={
                  plural(list.length) +
                  " · " +
                  size(list.reduce((n, j) => n + j.bytes, 0))
                }
              >
                <details>
                  <summary>Ver episodios</summary>
                  <ul>
                    {list.map((j) => (
                      <li key={j.key}>
                        {display(items, j.key)} <small>{size(j.bytes)}</small>
                      </li>
                    ))}
                  </ul>
                </details>
              </Series>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

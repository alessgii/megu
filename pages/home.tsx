import React, { memo, useMemo } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Info,
  Play,
  Plus,
  Star,
  WifiOff,
  X,
} from "lucide-react";
import { useApp } from "../shared/app";
import { popular, useCarousel } from "./carousel";
import type { Airing, Anime } from "../shared/catalog";
import { Cover } from "../shared/cover";
import { explore } from "./explore";
import { display, leader, resume, units } from "../shared/series";
import {
  Blank,
  clock,
  descriptions,
  empty,
  genres,
  picture,
  plain,
  Posters,
  Rail,
  title,
} from "../shared/shared";

export function follows(p: ReturnType<typeof useApp>["d"]["p"], id: number) {
  const f = p.flags[id];
  return (
    !!f &&
    !["Terminado", "Abandonado"].includes(f.status) &&
    (f.list || f.favorite || !!f.status)
  );
}
export function Home({ running }: { running: boolean }) {
  const app = useApp(),
    { d, items, online, open, play, started, flag } = app,
    { p } = d;
  const { slides, at, go, box, swipe } = useCarousel(d, items, running);
  const a = slides[at];
  const next = useMemo(
    () => resume(items, p, d.files, d.durations, online),
    [items, p, d.files, d.durations, online],
  );
  const primary =
    a &&
    next.find(
      (k) => leader(items, items[+k.split(":")[0]]) === leader(items, a),
    );
  const f = (a && p.flags[a.id]) || empty;
  const count = a
    ? units(items, a).reduce((n, x) => n + (x.episodes || 0), 0)
    : 0;
  if (!a)
    return (
      <main>
        <Blank
          icon={<WifiOff />}
          title="Aún no hay nada por aquí"
          text="Escanea tu carpeta de vídeos o conéctate a internet para llenar el catálogo."
        >
          <button className="primary" onClick={() => app.go("Biblioteca")}>
            Ir a Biblioteca
          </button>
        </Blank>
      </main>
    );
  return (
    <>
      <div
        className="hero slides"
        ref={box}
        {...swipe}
        style={{ backgroundImage: "url(" + picture(a, true) + ")" }}
      >
        <div className="copy">
          <div className="eyebrow">{a.title.native}</div>
          <h1 className={title(a).length > 28 ? "long" : ""}>{title(a)}</h1>
          <div className="meta">
            {!!a.averageScore && (
              <b>
                <Star size={16} fill="currentColor" /> {a.averageScore / 10}
              </b>
            )}
            <span className="tag">
              {a.status === "RELEASING" ? "En emisión" : a.startDate.year}
            </span>
            {!!count && (
              <span>{count + (count === 1 ? " episodio" : " episodios")}</span>
            )}
            <span>
              {a.genres
                .slice(0, 2)
                .map((g) => genres[g] || g)
                .join(" · ")}
            </span>
          </div>
          <p>
            {descriptions[a.id] ||
              d.season?.about[a.id] ||
              plain(a.description)}
          </p>
          <div className="actions">
            {primary ? (
              <button className="primary" onClick={() => play(primary)}>
                <Play fill="currentColor" />
                {started(primary) ? "Continuar" : "Reproducir"}{" "}
                {display(items, primary)}
              </button>
            ) : (
              <button className="primary" onClick={() => open(a.id)}>
                <Info /> Ver detalles
              </button>
            )}
            <button
              className="secondary"
              aria-pressed={f.list}
              onClick={() => flag(a.id, { list: !f.list })}
            >
              {f.list ? <Check /> : <Plus />} Mi lista
            </button>
            <button
              className="round"
              aria-label="Favoritos"
              aria-pressed={f.favorite}
              onClick={() => flag(a.id, { favorite: !f.favorite })}
            >
              <Heart fill={f.favorite ? "#ff485d" : "none"} />
            </button>
          </div>
        </div>
        {slides.length > 1 && (
          <div className="dots">
            <button
              className="back"
              aria-label="Anime anterior"
              onClick={() => go(at - 1)}
            >
              <ChevronLeft />
            </button>
            {slides.map((h, i) => (
              <button
                key={h.id}
                aria-label={title(h)}
                className={i === at ? "dot lit" : "dot"}
                onClick={() => go(i)}
              />
            ))}
            <button
              className="on"
              aria-label="Anime siguiente"
              onClick={() => go(at + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <Shelves next={next} />
    </>
  );
}
// Aparte y con memoria: al pasar el carrusel no se vuelven a dibujar todas las portadas.
const Shelves = memo(function Shelves({ next }: { next: string[] }) {
  const app = useApp(),
    { d, items, online, play, finished, started, local } = app,
    { p } = d;
  const here = new Set(d.files.map((k) => +k.split(":")[0])),
    mine = Object.values(items).filter((x) => here.has(x.id));
  const now = Date.now(),
    day = new Date().toDateString(),
    week = d.season?.week || d.season?.today || [];
  const airings = (d.season?.today || []).filter(
    (x) => items[x.id] && new Date(x.at).toDateString() === day,
  );
  const code = (x: Airing) => display(items, x.id + ":1:" + x.ep);
  // Capítulos de la última semana de lo que se sigue, el más reciente de cada serie.
  const news = new Map<number, Airing>();
  for (const x of week)
    if (
      items[x.id] &&
      x.at <= now &&
      x.at > now - 7 * 864e5 &&
      !finished(x.id + ":1:" + x.ep) &&
      (follows(p, x.id) ||
        Object.keys(p.watch).some(
          (k) => k.startsWith(x.id + ":") && p.watch[k].at,
        ))
    )
      news.set(x.id, x);
  const fresh = [...news.values()].sort((x, y) => y.at - x.at);
  const list = (ids: number[]) => ids.map((i) => items[i]).filter(Boolean);
  const all = Object.values(items);
  const continuing = !!next.length && (
    <Rail label="Continuar viendo">
      {next.map((k) => {
        const x = items[+k.split(":")[0]],
          length = d.durations[k] || (x.duration || 24) * 60,
          pos = started(k) ? p.watch[k].pos : 0;
        return (
          <div className="resume" key={k}>
            <button className="episode" onClick={() => play(k)}>
              <span className="art">
                <Cover id={x.id} wide={!!x.bannerImage} />
                <Play fill="currentColor" />
                {pos > 0 && (
                  <i
                    className="bar"
                    style={{ width: Math.min(100, (pos / length) * 100) + "%" }}
                  />
                )}
              </span>
              <strong>{title(x)}</strong>
              <small>
                {display(items, k)} ·{" "}
                {pos
                  ? "quedan " +
                    Math.max(1, Math.ceil((length - pos) / 60)) +
                    " min"
                  : "Siguiente"}
                {!local(k) && " · En línea"}
              </small>
            </button>
            <button
              className="dismiss"
              aria-label={"Quitar " + title(x) + " de Continuar viendo"}
              title="Quitar de esta fila"
              onClick={() => app.post("dismiss", { id: leader(items, x) })}
            >
              <X />
            </button>
          </div>
        );
      })}
    </Rail>
  );
  return (
    <div className="shelves">
      {continuing}
      {!online && !!mine.length && (
        <Rail label="Descargado en este equipo">
          <Posters list={mine} />
        </Rail>
      )}
      {!online && (
        <p className="calm">
          <WifiOff /> Lo demás vuelve solo en cuanto haya conexión.
        </p>
      )}
      {online && (
        <>
          {!!fresh.length && (
            <Rail label="Nuevo de lo que sigues">
              <Posters
                list={fresh.map((x) => items[x.id])}
                notes={Object.fromEntries(
                  fresh.map((x) => [
                    x.id,
                    code(x) +
                      " · " +
                      new Date(x.at).toLocaleDateString("es", {
                        weekday: "long",
                      }),
                  ]),
                )}
              />
            </Rail>
          )}
          {!!airings.length && (
            <Rail
              label="Episodios de hoy"
              more={{ label: "Calendario", run: () => app.go("Calendario") }}
            >
              <Posters
                list={[...new Set(airings.map((x) => items[x.id]))]}
                notes={Object.fromEntries(
                  airings.map((x) => [
                    x.id,
                    code(x) +
                      (x.at <= now ? " · Salió a las " : " · Sale a las ") +
                      clock(x.at),
                  ]),
                )}
              />
            </Rail>
          )}
          {!!d.season?.ids.length && (
            <Rail label={"Temporada de " + d.season.name.toLowerCase()}>
              <Posters list={list(d.season.ids)} />
            </Rail>
          )}
          {!!mine.length && (
            <Rail label="Descargado en este equipo">
              <Posters list={mine} />
            </Rail>
          )}
          <section>
            <h2>Explora por género</h2>
            <div className="tiles">
              {[
                "Action",
                "Romance",
                "Comedy",
                "Fantasy",
                "Sci-Fi",
                "Horror",
                "Sports",
                "Slice of Life",
              ].map((g, i) => (
                <button
                  key={g}
                  style={{ "--hue": i * 45 } as React.CSSProperties}
                  onClick={() => {
                    explore({ genres: [g] });
                    app.go("Explorar");
                  }}
                >
                  {genres[g] || g}
                </button>
              ))}
              <button onClick={() => app.go("Calendario")}>
                <CalendarDays /> Calendario
              </button>
            </div>
          </section>
          <Rail label="Los más populares">
            <Posters list={list(popular)} />
          </Rail>
          <Rail label="Próximamente">
            <Posters
              list={all
                .filter((x) => x.status === "NOT_YET_RELEASED")
                .slice(0, 30)}
            />
          </Rail>
          <Rail label="Películas por ver">
            <Posters list={movies(all, p)} />
          </Rail>
        </>
      )}
    </div>
  );
});
const movies = (
  all: Anime[],
  p: ReturnType<typeof useApp>["d"]["p"],
): Anime[] =>
  all
    .filter(
      (x) =>
        x.format === "MOVIE" &&
        x.status === "FINISHED" &&
        !["Terminado", "Abandonado"].includes(p.flags[x.id]?.status) &&
        !p.watch[x.id + ":1:1"]?.seen,
    )
    .sort((a, b) => (b.averageScore || 0) - (a.averageScore || 0))
    .slice(0, 30);

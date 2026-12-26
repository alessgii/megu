import React, { useState } from "react";
import { ArrowLeft, Flame, ImageDown } from "lucide-react";
import { useApp } from "../shared/app";
import type { Anime } from "../shared/catalog";
import { Cover } from "../shared/cover";
import { back } from "../shared/route";
import { leader } from "../shared/series";
import { genres, minutes, picture, span, title } from "../shared/shared";

const month = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString("es", {
    month: "long",
    year: "numeric",
  });
  return s[0].toUpperCase() + s.slice(1);
};
const number = (n: number) => n.toLocaleString("es");
const top = (counts: Map<string, number>, n: number) =>
  [...counts].sort((a, b) => b[1] - a[1]).slice(0, n);
const add = (m: Map<string, number>, k: string, n: number) =>
  m.set(k, (m.get(k) || 0) + n);

export function Recap() {
  const { d, items, finished, open } = useApp(),
    { p } = d;
  const [period, choose] = useState("");
  // Lo importado o marcado sin reproducir no dice cuándo se vio: solo entra en el total.
  const watched = Object.keys(p.watch).filter(
    (k) => finished(k) && items[+k.split(":")[0]],
  );
  const dated = (k: string) => {
    const w = p.watch[k];
    if (!w.at || !w.seconds) return "";
    const day = new Date(w.at);
    return (
      day.getFullYear() + "-" + String(day.getMonth() + 1).padStart(2, "0")
    );
  };
  const days = Object.entries(p.days || {}).filter(([, v]) => v.seconds > 0);
  const months = [...new Set(days.map(([k]) => k.slice(0, 7)))]
      .sort()
      .reverse(),
    years = [...new Set(months.map((m) => m.slice(0, 4)))];
  const keys = watched.filter((k) => !period || dated(k).startsWith(period));
  const undated = watched.filter((k) => !dated(k)).length;
  const inside = days.filter(([k]) => k.startsWith(period));
  const measured = inside.reduce((n, [, v]) => n + v.seconds, 0);
  const estimate = keys.reduce(
    (n, k) => n + (d.durations[k] || minutes(items[+k.split(":")[0]]) * 60),
    0,
  );
  const total = period ? measured : Math.max(estimate, measured);
  const byGenre = new Map<string, number>(),
    byStudio = new Map<string, number>(),
    byDecade = new Map<string, number>(),
    bySeries = new Map<string, number>();
  const seen = new Set<number>();
  for (const k of keys) {
    const a = items[+k.split(":")[0]];
    add(bySeries, String(leader(items, a)), minutes(a) * 60);
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    for (const g of a.genres) add(byGenre, g, 1);
    for (const s of a.studios?.nodes || []) add(byStudio, s.name, 1);
    if (a.startDate.year)
      add(byDecade, Math.floor(a.startDate.year / 10) * 10 + "", 1);
  }
  const favorites = top(byGenre, 6),
    studios = top(byStudio, 5),
    longest = top(bySeries, 5),
    decades = [...byDecade].sort();
  const best = Object.keys(p.flags)
    .filter((id) => p.flags[id].rating >= 8 && items[+id])
    .sort((a, b) => p.flags[b].rating - p.flags[a].rating)
    .slice(0, 6)
    .map((id) => items[+id]);
  const completed = Object.keys(p.flags).filter(
    (id) => p.flags[id].status === "Terminado",
  ).length;
  // Días seguidos con algo reproducido, terminando hoy o ayer.
  const active = new Set(days.map(([k]) => k));
  const name = (n: number) => {
    const x = new Date();
    x.setDate(x.getDate() - n);
    return (
      x.getFullYear() +
      "-" +
      String(x.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(x.getDate()).padStart(2, "0")
    );
  };
  let streak = 0;
  for (let n = active.has(name(0)) ? 0 : 1; active.has(name(n)); n++) streak++;
  const recent = Array.from({ length: 30 }, (_, i) => {
    const key = name(29 - i);
    return { key, seconds: p.days?.[key]?.seconds || 0 };
  });
  const peak = Math.max(...recent.map((x) => x.seconds), 1);
  const cover = items[+longest[0]?.[0]];
  const label = !period
    ? "Todo tu anime"
    : period.length === 4
      ? "Tu " + period
      : month(period);
  const facts: [string, string][] = [
    [number(keys.length), keys.length === 1 ? "episodio" : "episodios"],
    [number(seen.size), seen.size === 1 ? "título" : "títulos"],
    ...(!period && completed
      ? [[number(completed), "terminados"] as [string, string]]
      : []),
    ...(streak > 1
      ? [[number(streak), "días seguidos"] as [string, string]]
      : []),
  ];
  const bars = (list: [string, number][], text = (k: string) => k) => {
    const most = Math.max(...list.map(([, n]) => n), 1);
    return (
      <ol className="bars">
        {list.map(([k, n]) => (
          <li key={k}>
            <span>{text(k)}</span>
            <i style={{ width: (n / most) * 100 + "%" }} />
            <b>{number(n)}</b>
          </li>
        ))}
      </ol>
    );
  };
  return (
    <main className="recap">
      <div className="row heading">
        <button className="return" onClick={back}>
          <ArrowLeft size={18} /> Volver
        </button>
        <span />
        {!!keys.length && (
          <button
            onClick={() =>
              share(
                label,
                p.name,
                total,
                facts,
                favorites.slice(0, 3).map(([g]) => genres[g] || g),
                longest.map(([id]) => items[+id]).filter(Boolean),
              )
            }
          >
            <ImageDown /> Guardar imagen
          </button>
        )}
      </div>
      <div className="chips tabs">
        {["", ...years, ...months].map((x) => (
          <button key={x} aria-pressed={period === x} onClick={() => choose(x)}>
            {!x ? "Todo" : x.length === 4 ? x : month(x)}
          </button>
        ))}
      </div>
      <section
        className="banner"
        style={{
          backgroundImage: cover && "url(" + picture(cover, true) + ")",
        }}
      >
        <small>{p.name}</small>
        <h1>{label}</h1>
        <strong>{total ? span(total) : "0 min"}</strong>
        <p>
          {period
            ? "reproducidos en MEGU"
            : "de anime visto, según la duración de cada capítulo"}
        </p>
        <div className="facts">
          {facts.map(([n, text]) => (
            <div key={text}>
              <b>{n}</b> {text}
            </div>
          ))}
        </div>
      </section>
      {!keys.length && (
        <p>
          Todavía no hay capítulos terminados en este periodo. Lo que veas a
          partir de ahora aparecerá aquí.
        </p>
      )}
      <div className="cards">
        {!!longest.length && (
          <section className="panel wide">
            <h2>Lo que más te acompañó</h2>
            <div className="podium">
              {longest.map(([id, seconds]) => {
                const a = items[+id];
                return (
                  a && (
                    <button key={id} onClick={() => open(a.id)}>
                      <Cover id={a.id} />
                      <strong>{title(a)}</strong>
                      <small>{span(seconds)}</small>
                    </button>
                  )
                );
              })}
            </div>
          </section>
        )}
        {!!favorites.length && (
          <section className="panel">
            <h2>Tus géneros</h2>
            <small>Títulos vistos de cada uno</small>
            {bars(favorites, (g) => genres[g] || g)}
          </section>
        )}
        {!!studios.length && (
          <section className="panel">
            <h2>Tus estudios</h2>
            <small>Títulos vistos de cada uno</small>
            {bars(studios)}
          </section>
        )}
        {decades.length > 1 && (
          <section className="panel">
            <h2>De qué época</h2>
            <small>Títulos vistos por década de estreno</small>
            {bars(decades, (y) => "Años " + y)}
          </section>
        )}
        {!period && (
          <section className="panel">
            <h2>
              Últimos 30 días {streak > 1 && <Flame className="problem" />}
            </h2>
            <small>
              {measured
                ? span(recent.reduce((n, x) => n + x.seconds, 0)) +
                  " reproducidos en MEGU"
                : "Aquí aparecerá lo que veas cada día"}
            </small>
            <div className="month">
              {recent.map((x) => (
                <i
                  key={x.key}
                  title={x.key + " · " + span(x.seconds)}
                  style={{
                    height: x.seconds
                      ? Math.max(6, (x.seconds / peak) * 100) + "%"
                      : 3,
                  }}
                  className={x.seconds ? "on" : ""}
                />
              ))}
            </div>
          </section>
        )}
        {!period && !!best.length && (
          <section className="panel wide">
            <h2>Tus mejores notas</h2>
            <div className="podium">
              {best.map((a) => (
                <button key={a.id} onClick={() => open(a.id)}>
                  <Cover id={a.id} />
                  <strong>{title(a)}</strong>
                  <small>★ {p.flags[a.id].rating}</small>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      {!period && undated > 0 && (
        <p className="calm">
          {number(undated)} episodios se importaron o se marcaron a mano, sin
          fecha ni tiempo medido. Cuentan en «Todo», pero no en un mes o año.
        </p>
      )}
    </main>
  );
}

// Imagen vertical para compartir. Se dibuja aquí mismo, no se envía a ningún sitio.
async function share(
  label: string,
  owner: string,
  total: number,
  facts: [string, string][],
  favorites: string[],
  list: Anime[],
) {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1920;
  const x = c.getContext("2d")!;
  await document.fonts.load("900 80px 'Manrope Variable'");
  await document.fonts.load("120px Anton");
  const image = (src: string) =>
    new Promise<HTMLImageElement | undefined>((ok) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ok(undefined);
      i.src = src;
    });
  const fill = (
    i: HTMLImageElement,
    left: number,
    y: number,
    w: number,
    h: number,
  ) => {
    const s = Math.max(w / i.width, h / i.height);
    x.save();
    x.beginPath();
    x.roundRect(left, y, w, h, 22);
    x.clip();
    x.drawImage(
      i,
      left + (w - i.width * s) / 2,
      y + (h - i.height * s) / 2,
      i.width * s,
      i.height * s,
    );
    x.restore();
  };
  const text = (
    s: string,
    y: number,
    font: string,
    color: string,
    left = 80,
    max = 920,
  ) => {
    x.font = font;
    x.fillStyle = color;
    x.fillText(s, left, y, max);
  };
  x.fillStyle = "#0b0c10";
  x.fillRect(0, 0, 1080, 1920);
  const back = list[0] && (await image(picture(list[0])));
  if (back) {
    x.globalAlpha = 0.5;
    const s = 1080 / back.width;
    x.drawImage(back, 0, -80, 1080, back.height * s);
    x.globalAlpha = 1;
    const g = x.createLinearGradient(0, 0, 0, 1150);
    g.addColorStop(0, "#0b0c1066");
    g.addColorStop(1, "#0b0c10");
    x.fillStyle = g;
    x.fillRect(0, 0, 1080, 1920);
  }
  text("megu", 150, "900 64px 'Manrope Variable'", "#ff4059");
  text(owner, 520, "700 40px 'Manrope Variable'", "#d5d5dc");
  text(label.toUpperCase(), 650, "120px Anton", "white");
  text(span(total), 850, "150px Anton", "#ff4059");
  facts.slice(0, 3).forEach(([n, name], i) => {
    text(n, 1010, "80px Anton", "white", 80 + i * 320, 300);
    text(
      name,
      1060,
      "600 34px 'Manrope Variable'",
      "#a7a8b1",
      80 + i * 320,
      300,
    );
  });
  if (favorites.length)
    text(favorites.join(" · "), 1180, "800 44px 'Manrope Variable'", "white");
  for (const [i, a] of list.slice(0, 4).entries()) {
    const art = await image(picture(a));
    if (art) fill(art, 80 + i * 235, 1290, 215, 307);
  }
  text(
    list[0] ? "Lo que más vi: " + title(list[0]) : "",
    1700,
    "700 38px 'Manrope Variable'",
    "#d5d5dc",
  );
  const link = document.createElement("a");
  link.download = "megu-" + label.toLowerCase().replace(/\s+/g, "-") + ".png";
  link.href = c.toDataURL("image/png");
  link.click();
}

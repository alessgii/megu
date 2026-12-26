import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Anime } from "../shared/catalog";
import { useApp } from "../shared/app";
import { Cover } from "../shared/cover";
import { leader } from "../shared/series";
import { clock, genres, picture, shuffle, title, type State } from "../shared/shared";

// KonoSuba, Re:Zero y Jigokuraku: salen más que el resto.
const beloved = [21202, 21355, 128893];
const every = 20000;
type Slide = { a: Anime; seen: boolean };

// Dos de cada seis son de las favoritas y una es algo que aún no se ha visto.
export function scenes(
  d: Pick<State, "p" | "season">,
  items: Record<number, Anime>,
  done: Map<number, number>,
): Slide[] {
  const all = Object.values(items).filter((a) => a.bannerImage),
    { flags } = d.p,
    group = (a: Anime) => leader(items, a);
  const watched = (a: Anime) =>
    !!done.get(a.id) || flags[a.id]?.status === "Terminado";
  const known = new Set(
    Object.values(items)
      .filter((a) => watched(a) || flags[a.id]?.status)
      .map(group),
  );
  const heads = new Set(
    beloved.filter((id) => items[id]).map((id) => group(items[id])),
  );
  const loved = shuffle(all.filter((a) => heads.has(group(a)))),
    seen = shuffle(
      all.filter(
        (a) =>
          watched(a) &&
          flags[a.id]?.status !== "Abandonado" &&
          !heads.has(group(a)),
      ),
    ),
    season = new Set(d.season?.ids),
    fresh = shuffle(
      all.filter(
        (a) =>
          a.status !== "NOT_YET_RELEASED" &&
          (a.averageScore >= 75 || season.has(a.id)) &&
          group(a) === a.id &&
          !known.has(a.id) &&
          !heads.has(a.id),
      ),
    );
  const list: Slide[] = [],
    total = Math.min(120, loved.length + seen.length + fresh.length);
  const from = [loved, seen, seen, fresh, loved, seen];
  for (let i = 0; list.length < total; i++) {
    const a =
      from[i % 6].shift() || seen.shift() || loved.shift() || fresh.shift();
    if (!a) break;
    list.push({ a, seen: watched(a) });
  }
  return list;
}

// Una imagen nueva puede tardar: MEGU la descarga la primera vez que se pide.
async function ready(src: string, stopped: () => boolean) {
  for (let n = 0; n < 5 && !stopped(); n++) {
    const image = new Image();
    image.src = src + "?v=" + n;
    try {
      await image.decode();
      return image.src;
    } catch {
      await new Promise((ok) => setTimeout(ok, 2500));
    }
  }
}

function Screen({ blur }: { blur: string }) {
  const { d, items, done } = useApp();
  const list = useMemo(() => scenes(d, items, done), []);
  const [now, tick] = useState(() => Date.now()),
    [layers, show] = useState<(Slide & { src: string })[]>([]),
    [spot, move] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    let stop = false,
      timer = 0;
    const wait = (ms: number) =>
      new Promise((ok) => (timer = window.setTimeout(ok, ms)));
    void (async () => {
      let shown = 0,
        missed = 0;
      for (let i = 0; !stop && list.length; i++) {
        const slide = list[i % list.length],
          src = await ready(picture(slide.a, true), () => stop);
        if (stop) return;
        if (!src) {
          // Sin conexión puede no haber ninguna: el reloj se sigue moviendo.
          if (++missed % 3 === 0) move((n) => n + 1);
          continue;
        }
        await wait(Math.max(0, shown + every - Date.now()));
        if (stop) return;
        shown = Date.now();
        // La anterior se queda debajo mientras aparece la nueva.
        show((old) => [...old.slice(-1), { ...slide, src }]);
        move((n) => n + 1);
      }
    })();
    const drift = list.length
      ? 0
      : window.setInterval(() => move((n) => n + 1), every);
    return () => {
      stop = true;
      clearTimeout(timer);
      clearInterval(drift);
    };
  }, []);
  const slide = layers.at(-1);
  return (
    <div
      className={"saver " + blur}
      data-spot={spot % 4}
      role="region"
      aria-label="Protector de pantalla"
    >
      {layers.map((x) => (
        <div
          className="scene"
          key={x.src + x.a.id}
          style={{ backgroundImage: "url(" + x.src + ")" }}
        />
      ))}
      <div className="hour" key={"h" + spot}>
        <time>{clock(now)}</time>
        <p>
          {new Date(now).toLocaleDateString("es", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </p>
      </div>
      {slide && (
        <div className="card" key={slide.a.id}>
          <Cover id={slide.a.id} />
          <div>
            <small>{slide.seen ? "Ya lo viste" : "¿Y si ves…?"}</small>
            <strong>{title(slide.a)}</strong>
            <p>
              {[
                slide.a.startDate.year,
                ...slide.a.genres.slice(0, 2).map((g) => genres[g] || g),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
      )}
      <div className="sign" key={"s" + spot}>
        megu
      </div>
    </div>
  );
}

// Aparece tras un rato sin tocar nada y sin vídeo en marcha. `busy`: se está abriendo algo.
export function Saver({ busy }: { busy: boolean }) {
  const { d } = useApp(),
    { saver: minutes = 3, blur = "strong" } = d.p.prefs;
  const [on, turn] = useState(false);
  const live = useRef({ on, busy, minutes });
  live.current = { on, busy, minutes };
  useEffect(() => {
    let last = Date.now(),
      since = 0,
      anchor: [number, number] | undefined;
    const wake = () => {
      last = Date.now();
      anchor = undefined;
      if (live.current.on) {
        turn(false);
        window.dispatchEvent(new Event("megu-awake"));
      }
    };
    const start = () => {
      since = Date.now();
      anchor = undefined;
      // Los juegos se ponen en pausa.
      window.dispatchEvent(new Event("megu-idle"));
      turn(true);
    };
    // Con un juego de otro programa delante, aquí no se toca nada, pero alguien está jugando.
    let native = false;
    const front = (e: Event) => {
      native = (e as CustomEvent<boolean>).detail;
      wake();
    };
    window.addEventListener("megu-native", front);
    const running = () =>
      native ||
      [...document.querySelectorAll("video")].some(
        (v) => !v.paused && !v.ended && !v.error,
      );
    const timer = setInterval(() => {
      const { on, busy, minutes } = live.current;
      if (busy || running()) wake();
      else if (
        !on &&
        minutes &&
        !document.hidden &&
        Date.now() - last >= minutes * 6e4
      )
        start();
    }, 1000);
    const move = (e: PointerEvent) => {
      if (!live.current.on) {
        last = Date.now();
        return;
      }
      // Un roce o la vibración de la mesa no cuentan.
      if (Date.now() - since < 800) return;
      anchor ??= [e.clientX, e.clientY];
      if (Math.hypot(e.clientX - anchor[0], e.clientY - anchor[1]) > 12) wake();
    };
    // Lo que despierta la pantalla no pulsa además lo que hay detrás.
    const press = (e: Event) => {
      if (live.current.on) {
        e.preventDefault();
        e.stopImmediatePropagation();
        // Al tocar se espera al clic, para que no caiga en lo de debajo.
        if (e.type === "pointerdown") return;
      }
      wake();
    };
    const visible = () => !document.hidden && wake();
    const presses = ["pointerdown", "click", "keydown", "wheel"];
    window.addEventListener("pointermove", move, true);
    for (const x of presses)
      window.addEventListener(x, press, { capture: true, passive: false });
    window.addEventListener("megu-wake", wake);
    window.addEventListener("megu-saver", start);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("megu-native", front);
      clearInterval(timer);
      window.removeEventListener("pointermove", move, true);
      for (const x of presses) window.removeEventListener(x, press, true);
      window.removeEventListener("megu-wake", wake);
      window.removeEventListener("megu-saver", start);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return on ? <Screen blur={blur} /> : null;
}

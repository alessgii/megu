import { useEffect, useMemo, useState } from "react";
import type { Anime } from "./catalog";
import { picture, type State } from "./shared";

export const popular = [
  16498, 101922, 113415, 154587, 11061, 21087, 1535, 21, 127230, 20605, 20,
  21519, 20958, 20665, 21355, 5114, 21459, 21507, 101759, 11757, 21856, 110277,
  99147, 20755, 20954,
];
const shuffle = <T>(list: T[]) =>
  list
    .map((x) => [Math.random(), x] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, x]) => x);

// Sobre todo lo que se emite esta temporada, con algún clásico que falte por ver.
export function choose(d: State): Anime[] {
  const { items, season, p } = d;
  const wanted = (ids: number[]) =>
    ids
      .map((id) => items[id])
      .filter(
        (a) =>
          a?.bannerImage &&
          a.status !== "NOT_YET_RELEASED" &&
          !["Terminado", "Abandonado"].includes(p.flags[a.id]?.status),
      );
  const today = season?.today.map((x) => x.id) || [];
  const fresh = [...new Set(wanted([...(season?.ids || []), ...today]))];
  const classics = shuffle(
    wanted(popular).filter((a) => !fresh.includes(a)),
  ).slice(0, fresh.length ? 2 : 7);
  // Las doce más seguidas, en un orden distinto cada vez.
  const list = shuffle(fresh.slice(0, 12)).slice(0, 7 - classics.length);
  classics.forEach((a, i) => list.splice(2 + i * 3, 0, a));
  return list.length ? list : popular.map((id) => items[id]).filter(Boolean);
}

export function useCarousel(d: State | undefined, running: boolean) {
  const [slide, show] = useState(0);
  const slides = useMemo(
    () => (d ? choose(d) : []),
    [!d, d?.season?.at, d?.active],
  );
  const at = slides.length ? slide % slides.length : 0;
  useEffect(() => {
    if (!running || slides.length < 2) return;
    const next = (at + 1) % slides.length;
    new Image().src = picture(slides[next], true);
    const timer = setInterval(() => {
      // Espera si se está a punto de pulsar algo.
      if (
        !document.hidden &&
        !document.querySelector(
          ".hero .actions:hover, .dots:hover, .hero :focus-visible",
        )
      )
        show(next);
    }, 8000);
    return () => clearInterval(timer);
  }, [at, slides, running]);
  return { slides, at, show };
}

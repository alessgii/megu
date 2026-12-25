import { useEffect, useMemo, useRef, useState } from "react";
import type { Anime } from "./catalog";
import type { Index } from "./series";
import { picture, shuffle, type State } from "./shared";

export const popular = [
  16498, 101922, 113415, 154587, 11061, 21087, 1535, 21, 127230, 20605, 20,
  21519, 20958, 20665, 21355, 5114, 21459, 21507, 101759, 11757, 21856, 110277,
  99147, 20755, 20954,
];

// Sobre todo lo que se emite esta temporada, con algún clásico que falte por ver.
export function choose(d: State, items: Index): Anime[] {
  const { season, p } = d;
  const wanted = (ids: number[]) =>
    ids
      .map((id) => items[id])
      .filter(
        (a) =>
          a?.bannerImage &&
          a.status !== "NOT_YET_RELEASED" &&
          !["Terminado", "Abandonado"].includes(p.flags[a.id]?.status),
      );
  // Sin conexión solo se propone lo que se puede ver.
  if (!d.online) {
    const ids = [...new Set(d.files.map((k) => +k.split(":")[0]))];
    const saved = shuffle(ids.map((id) => items[id]).filter(Boolean));
    if (saved.length) return saved.slice(0, 7);
  }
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

export function useCarousel(d: State, items: Index, running: boolean) {
  const [slide, show] = useState(0);
  const slides = useMemo(
    () => choose(d, items),
    [d.season?.at, d.active, d.online, !Object.keys(items).length],
  );
  const at = slides.length ? slide % slides.length : 0;
  // El bloque es siempre el mismo: conserva lo elegido y el gesto a medias.
  const box = useRef<HTMLDivElement>(null),
    seen = useRef(at),
    drag = useRef<{ id: number; x: number; y: number }>(undefined);
  const go = (to: number) => show((to + slides.length) % slides.length);
  useEffect(() => {
    if (seen.current === at) return;
    seen.current = at;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      box.current?.animate([{ opacity: 0.5 }, { opacity: 1 }], 450);
  }, [at]);
  // Con el dedo se arrastra a los lados; arriba y abajo sigue moviendo la página.
  const swipe = {
    onPointerDown(e: React.PointerEvent) {
      drag.current =
        e.pointerType === "mouse" || !e.isPrimary
          ? undefined
          : { id: e.pointerId, x: e.clientX, y: e.clientY };
    },
    onPointerUp(e: React.PointerEvent) {
      const from = drag.current;
      drag.current = undefined;
      if (from?.id !== e.pointerId || slides.length < 2) return;
      const x = e.clientX - from.x,
        y = e.clientY - from.y;
      if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5)
        go(at + (x < 0 ? 1 : -1));
    },
    onPointerCancel() {
      drag.current = undefined;
    },
  };
  // Dos dedos en el touchpad llegan como una rueda horizontal.
  const roll = useRef({ sum: 0, at: 0, last: 0, low: 0, fired: false });
  useEffect(() => {
    const e = box.current;
    if (!e || slides.length < 2) return;
    const wheel = (w: WheelEvent) => {
      if (w.ctrlKey || Math.abs(w.deltaX) <= Math.abs(w.deltaY)) return;
      // Sin esto, el navegador lo toma como «atrás».
      w.preventDefault();
      const r = roll.current,
        now = performance.now(),
        x = w.deltaX * (w.deltaMode ? 16 : 1),
        size = Math.abs(x);
      // Un gesto pasa uno solo, aunque siga con la inercia. El siguiente empieza
      // tras una pausa, o si la inercia ya bajaba y vuelve a tomar fuerza.
      if (
        now - r.last > 160 ||
        (r.fired && now - r.at > 220 && size > r.low * 3 + 8)
      )
        Object.assign(r, { sum: 0, fired: false });
      r.last = now;
      if (r.fired) return void (r.low = Math.min(r.low, size));
      r.sum += x;
      if (Math.abs(r.sum) < 50) return;
      Object.assign(r, { fired: true, at: now, low: size });
      go(at + (r.sum > 0 ? 1 : -1));
    };
    e.addEventListener("wheel", wheel, { passive: false });
    return () => e.removeEventListener("wheel", wheel);
  }, [at, slides]);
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
  return { slides, at, go, box, swipe };
}

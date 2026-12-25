import { useEffect } from "react";
import { back } from "./route";

// Las flechas de los carruseles son para el ratón: con el teclado se avanza tarjeta a tarjeta.
const controls =
  "button:not(:disabled), a[href], select:not(:disabled), input:not(:disabled), summary";
const skipped =
  "section > h2 button:not(.all), .dismiss, .dots button, [inert] *, [hidden]";
const directions: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const dialog = () =>
  [...document.querySelectorAll<HTMLElement>("[role=dialog]")].at(-1);
const reachable = () =>
  [...(dialog() || document).querySelectorAll<HTMLElement>(controls)].filter(
    (e) => !e.matches(skipped) && e.checkVisibility(),
  );
function opened(select: Element) {
  try {
    return select.matches(":open");
  } catch {
    // Sin forma de saberlo, el desplegable conserva sus propias teclas.
    return true;
  }
}

// La cabecera es fija, pero al recorrer la página cuenta como su principio.
function place(e: HTMLElement, from: HTMLElement) {
  const r = e.getBoundingClientRect();
  return e.closest("header") && !from.closest("header")
    ? new DOMRect(r.x, r.y - scrollY, r.width, r.height)
    : r;
}

export function closest(
  from: DOMRect,
  list: { rect: DOMRect; item: HTMLElement }[],
  [x, y]: [number, number],
  width: number,
  column = from.left,
) {
  const middle = (r: DOMRect) => r.left + r.width / 2;
  if (x)
    // A los lados solo cuenta lo que está en la misma fila.
    return list
      .filter(
        ({ rect: r }) =>
          (middle(r) - middle(from)) * x > 1 &&
          Math.min(r.bottom, from.bottom) - Math.max(r.top, from.top) >
            Math.min(r.height, from.height) / 3,
      )
      .sort(
        (a, b) =>
          Math.abs(middle(a.rect) - middle(from)) -
          Math.abs(middle(b.rect) - middle(from)),
      )[0]?.item;
  const gap = (r: DOMRect) =>
    y > 0 ? r.top - from.bottom : from.top - r.bottom;
  const ahead = list.filter(
    ({ rect: r }) => gap(r) > -8 && middle(r) > 0 && middle(r) < width,
  );
  // Primero la fila más próxima y, dentro de ella, lo más alineado.
  const near = Math.min(...ahead.map(({ rect }) => gap(rect)));
  const aside = (r: DOMRect) =>
    Math.max(0, r.left - column, column - r.right) * 1e4 +
    Math.abs(r.left - column);
  return ahead
    .filter(({ rect }) => gap(rect) < near + 40)
    .sort((a, b) => aside(a.rect) - aside(b.rect))[0]?.item;
}

export function useArrows() {
  useEffect(() => {
    // Al volver a una página se sigue desde el último elemento abierto.
    const last = new Map<string, { at: number; text: string }>();
    let busy = false,
      // Al subir y bajar se mantiene la columna, aunque una fila intermedia no la tenga.
      column = 0,
      moved: HTMLElement | undefined;
    const before = (e: KeyboardEvent) => {
      busy = !!dialog() || !!document.querySelector("[role=menu]");
      if (e.key !== "Enter" || busy) return;
      remember();
    };
    const remember = () => {
      const e = document.activeElement as HTMLElement;
      const at = reachable().indexOf(e);
      if (at >= 0) last.set(location.hash, { at, text: e.innerText });
    };
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
      const target = document.activeElement as HTMLElement | null;
      if (e.key === "Escape") {
        if (!busy && location.hash.startsWith("#/anime/")) back();
        return;
      }
      const way = directions[e.key];
      if (!way || e.shiftKey || document.querySelector(".player, .ma.vis, .room"))
        return;
      if (target?.closest("[role=menu]")) return;
      if (target?.matches("textarea, input[type=radio]")) return;
      if (target?.matches("input:not([type=checkbox])") && (way[0] || dialog()))
        return;
      if (target?.matches("select") && opened(target)) return;
      const list = reachable();
      let next: HTMLElement | undefined;
      if (target && (way[0] || target !== moved))
        column = target.getBoundingClientRect().left;
      if (target && list.includes(target))
        next = closest(
          target.getBoundingClientRect(),
          list
            .filter((x) => x !== target)
            .map((item) => ({ item, rect: place(item, target) })),
          way,
          innerWidth,
          column,
        );
      else {
        next = list.find(
          (x) => !x.closest("header") && x.getBoundingClientRect().top >= 0,
        );
      }
      if (!next) {
        // Al pasar por un desplegable cerrado no se cambia su valor.
        if (target?.matches("select")) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (way[0] || !target || !list.includes(target))
        column = next.getBoundingClientRect().left;
      moved = next;
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    // Lo abierto con el teclado recupera la selección al volver, cuando ya se ha dibujado.
    let waiting = 0;
    const returned = () => {
      const known = last.get(location.hash);
      last.delete(location.hash);
      clearInterval(waiting);
      if (!known) return;
      let tries = 0;
      waiting = window.setInterval(() => {
        const e = dialog() ? undefined : reachable()[known.at];
        if (e?.innerText === known.text) e.focus({ preventScroll: true });
        else if (++tries < 20) return;
        clearInterval(waiting);
      }, 50);
    };
    window.addEventListener("popstate", returned);
    window.addEventListener("keydown", before, true);
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(waiting);
      window.removeEventListener("popstate", returned);
      window.removeEventListener("keydown", before, true);
      window.removeEventListener("keydown", key);
    };
  }, []);
}

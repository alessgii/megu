import { useEffect, useRef } from "react";
import { useGamepad } from "./arcade/gamepad";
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

// Lo que hace cada botón del mando fuera del arcade. Los nombres no son teclas: nadie más los oye.
const map = {
  a: "MeguA",
  start: "MeguStart",
  b: "MeguB",
  x: "MeguX",
  y: "MeguY",
  l: "MeguL",
  r: "MeguR",
  lt: "MeguLT",
  rt: "MeguRT",
};
// En un episodio, el mando hace lo mismo que el control remoto.
const playing: Record<string, string> = {
  MeguA: "toggle",
  MeguX: "skip",
  MeguY: "next",
  MeguL: "back",
  MeguR: "forward",
  ArrowLeft: "back",
  ArrowRight: "forward",
  ArrowUp: "up",
  ArrowDown: "down",
};
const press = (key: string, to: EventTarget) =>
  to.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
// Un desplegable cerrado pasa a la opción siguiente: el del navegador no se maneja con mando.
function turn(select: HTMLSelectElement) {
  const some = [...select.options].filter((o) => !o.disabled),
    next = some[(some.indexOf(select.selectedOptions[0]) + 1) % some.length];
  if (!next || next.selected) return;
  Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    "value",
  )!.set!.call(select, next.value);
  select.dispatchEvent(new Event("change", { bubbles: true }));
}
// Con LB y RB se cambia de sección; al arcade se entra con la guía o eligiéndolo.
function section(by: 1 | -1) {
  const all = [
      ...document.querySelectorAll<HTMLElement>("header nav button"),
    ].filter((b) => !/^Arcade/.test(b.innerText)),
    at = all.findIndex((b) => b.hasAttribute("aria-current")),
    to = all[at < 0 ? 0 : (at + by + all.length) % all.length];
  to?.click();
  to?.focus({ preventScroll: true });
}

export function useArrows(pad: boolean, say: (text: string) => void) {
  useGamepad(map, pad);
  const tell = useRef(say);
  tell.current = say;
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
    // Lo que pide el mando. Devuelve si ya está atendido.
    const button = (e: KeyboardEvent) => {
      const box = dialog(),
        player = box?.matches(".player") ? box : undefined,
        // Start abre las opciones del episodio; en lo demás es como A.
        name = e.key === "MeguStart" && !player ? "MeguA" : e.key;
      const focused = document.activeElement as HTMLElement | null,
        menu = focused?.closest("[role=menu]");
      if (menu && (directions[name] || /B|Start/.test(name))) {
        press(directions[name] ? name : "Escape", focused!);
        return true;
      }
      if (menu && name === "MeguA") {
        focused!.click();
        return true;
      }
      if (player) {
        if (name === "MeguB")
          press("Escape", player.contains(focused) ? focused! : player);
        else if (name === "MeguStart")
          player.querySelector<HTMLElement>("[aria-haspopup=menu]")?.click();
        else if (playing[name])
          window.dispatchEvent(
            new CustomEvent("megu-remote", {
              detail: { action: playing[name] },
            }),
          );
        return true;
      }
      if (name === "MeguB") {
        if (box) press("Escape", document.activeElement || document.body);
        else if (location.hash.replace(/^#\/?/, "")) back();
      } else if (name === "MeguL" || name === "MeguR") {
        if (!box) section(name === "MeguR" ? 1 : -1);
      } else if (name === "MeguLT" || name === "MeguRT") {
        // El carrusel de Inicio, mientras se vea.
        const hero = document.querySelector(".hero:has(.dots)");
        if (!box && hero && hero.getBoundingClientRect().bottom > 160)
          hero
            .querySelector<HTMLElement>(
              name === "MeguRT" ? ".dots .on" : ".dots .back",
            )
            ?.click();
      } else if (name === "MeguA") {
        if (!focused || !reachable().includes(focused)) {
          // Aún no hay nada elegido: el primer toque lo elige.
          press("ArrowDown", window);
        } else if (focused.matches("select"))
          turn(focused as HTMLSelectElement);
        else if (
          focused.matches("textarea, input:not([type=checkbox], [type=radio])")
        )
          tell.current(
            "Para escribir hace falta un teclado, o el control remoto del teléfono.",
          );
        else {
          if (!box) remember();
          focused.click();
        }
      }
      return name.startsWith("Megu");
    };
    const key = (e: KeyboardEvent) => {
      const pad = !e.isTrusted && e.target === window;
      // Con el mando siempre se marca lo elegido; el ratón lo devuelve a su sitio.
      if (pad) document.documentElement.dataset.pad = "";
      if (pad && !e.defaultPrevented && button(e)) return;
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
      const target = document.activeElement as HTMLElement | null;
      if (e.key === "Escape") {
        if (!busy && location.hash.startsWith("#/anime/")) back();
        return;
      }
      const way = directions[e.key];
      if (
        !way ||
        e.shiftKey ||
        document.querySelector(".player, .ma.vis, .room")
      )
        return;
      if (target?.closest("[role=menu]")) return;
      // Con el mando no se escribe: las flechas siempre salen del campo.
      if (!pad) {
        if (target?.matches("textarea, input[type=radio]")) return;
        if (
          target?.matches("input:not([type=checkbox])") &&
          (way[0] || dialog())
        )
          return;
        if (target?.matches("select") && opened(target)) return;
      }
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
        // Con teclas, el navegador desplaza lo que quede de página. Con el mando se hace aquí.
        if (pad && way[1] && !dialog())
          scrollBy({ top: way[1] * innerHeight * 0.6, behavior: "smooth" });
        return;
      }
      e.preventDefault();
      if (way[0] || !target || !list.includes(target))
        column = next.getBoundingClientRect().left;
      moved = next;
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest", inline: "nearest" });
      // En el carrusel y en la cabecera ya no hay nada más arriba: se ve el principio entero.
      const r = next.getBoundingClientRect();
      if (
        way[1] < 0 &&
        (next.closest("header") ||
          (next.closest(".hero") && r.bottom + scrollY < innerHeight))
      )
        scrollTo({ top: 0, behavior: "smooth" });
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
    const mouse = () => delete document.documentElement.dataset.pad;
    window.addEventListener("pointerdown", mouse, true);
    window.addEventListener("popstate", returned);
    window.addEventListener("keydown", before, true);
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(waiting);
      window.removeEventListener("pointerdown", mouse, true);
      window.removeEventListener("popstate", returned);
      window.removeEventListener("keydown", before, true);
      window.removeEventListener("keydown", key);
    };
  }, []);
}

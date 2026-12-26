// Los mandos, siempre con el orden estándar. Chromium entrega en bruto los que no conoce.
import { outside } from "./outside.ts";

export type Pad = {
  pressed: (button: number) => boolean;
  x: number;
  y: number;
};
// Posición de cada botón estándar en los dos órdenes habituales de Linux.
const hid = [0, 1, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, -1, -1, -1, -1, 12],
  xpad = [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10, -1, -1, -1, -1, 8];

export const translate = (
  p: Pick<Gamepad, "mapping" | "axes"> & {
    id?: string;
    buttons: readonly { pressed: boolean }[];
  },
): Pad => {
  const [x = 0, y = 0] = p.axes,
    raw = p.mapping !== "standard" && p.axes.length === 8,
    order = !raw
      ? undefined
      : p.buttons.length >= 15
        ? hid
        : p.buttons.length === 11
          ? xpad
          : undefined;
  if (!order) {
    // Firefox en Linux cruza X e Y en los mandos genéricos, que numeran sus botones seguidos
    // (A, B, C, X, Y, Z). Se conocen por C y Z, que añade detrás de los 17 estándar.
    const crossed =
      /^[\da-f]{4}-[\da-f]{4}-/.test(p.id || "") && p.buttons.length >= 19;
    return {
      pressed: (i) =>
        !!p.buttons[crossed && (i === 2 || i === 3) ? 5 - i : i]?.pressed,
      x,
      y,
    };
  }
  // La cruceta llega como dos ejes.
  const [across, along] = p.axes.slice(6),
    cross = [along < -0.5, along > 0.5, across < -0.5, across > 0.5],
    // Con once botones, los gatillos también son ejes: de -1, sueltos, a 1.
    pull = order === xpad ? [p.axes[2] > 0, p.axes[5] > 0] : [];
  return {
    pressed: (i) =>
      cross[i - 12] ?? pull[i - 6] ?? !!p.buttons[order[i]]?.pressed,
    x,
    y,
  };
};

// ---------- Jugadores ----------
// El primero que pulsa un botón es P1, el siguiente P2. Quien se desconecta conserva su puesto:
// al volver, o al pulsar otro mando, se ocupa ese hueco.
export type Player = Pad & { player: number };
type Seat = { index: number; id: string; here: boolean };
const seats: Seat[] = [];
// Avisos para la pantalla: quién se sienta, quién se va y cuándo se pulsa la guía.
export type News = {
  text: string;
  more?: string;
  player?: number;
  gone?: boolean;
};
let soon = 0;
const tell = (detail: News) => {
  clearTimeout(soon);
  window.dispatchEvent(new CustomEvent("megu-pad", { detail }));
};
// Muchas veces el mando se enchufa y se usa a la vez: entonces basta con decir que está listo.
const greet = () => {
  clearTimeout(soon);
  soon = window.setTimeout(tell, 700, waiting);
};
const all = () => [...(navigator.getGamepads?.() || [])].filter((p) => !!p);
// También la cruceta y el palito: en Chromium, muchos mandos los entregan como ejes y no como botones.
const moved = (p: Gamepad) => {
  if (p.buttons.some((b) => b.pressed) || learned(p.id)?.on(p)) return true;
  const t = translate(p);
  return (
    Math.abs(t.x) > 0.6 ||
    Math.abs(t.y) > 0.6 ||
    [6, 7, 12, 13, 14, 15].some(t.pressed)
  );
};
function sit(p: Gamepad) {
  const free = { index: p.index, id: p.id, here: true };
  let i = seats.findIndex((s) => !s.here && s.id === p.id);
  if (i < 0) i = seats.findIndex((s) => !s.here);
  if (i < 0) i = seats.length;
  seats[i] = free;
  tell({ text: "Mando listo", player: i });
}
// Con un juego nativo delante, los botones son suyos.
let resting = false;
export const rest = (on: boolean) => void (resting = on);
export function pads(): Player[] {
  if (resting) return [];
  const list = all();
  for (const p of list)
    if (!seats.some((s) => s.here && s.index === p.index) && moved(p)) sit(p);
  return seats.flatMap((s, player) => {
    const p = s.here && list.find((x) => x.index === s.index);
    return p ? [{ ...translate(p), player }] : [];
  });
}
export const first = () => {
  const s = seats[0];
  return s?.here ? all().find((p) => p.index === s.index) : undefined;
};

// Hay algún mando enchufado, aunque aún no haya pulsado nada.
export const plugged = () => all().length > 0 || wired > 0;
// Los que ve el sistema, aunque el navegador aún no los enseñe.
let wired = 0;
// ---------- Botón guía ----------
// En el orden estándar es el 16. Si un mando lo entrega en otro sitio se aprende y se guarda.
const place = "arcade-guide:";
function learned(id: string) {
  let kept: string | null = null;
  try {
    kept = localStorage.getItem(place + id);
  } catch {}
  if (!kept) return;
  const i = Number(kept);
  return { on: (p: Gamepad) => !!p.buttons[i]?.pressed };
}
export const guides = (p: Gamepad) =>
  (learned(p.id)?.on(p) ?? translate(p).pressed(16)) ||
  (translate(p).pressed(8) && translate(p).pressed(9));
// Un mando que el navegador no reconoce puede no tenerlo donde se espera.
export const doubtful = (p: Gamepad) =>
  !learned(p.id) &&
  (p.mapping === "standard"
    ? p.buttons.length < 17
    : !(p.axes.length === 8 && [11, 15, 16, 17].includes(p.buttons.length)));
export const hasLearned = (p: Gamepad) => !!learned(p.id);
export const forget = (p: Gamepad) => localStorage.removeItem(place + p.id);
// Espera el próximo botón que se pulse en cualquier mando y lo guarda como guía de ese mando.
export function learn(done: (what: "ok" | "taken") => void) {
  let timer = 0,
    before: Set<string> | undefined;
  const look = () => {
    timer = window.setTimeout(look, 16);
    const now = new Set<string>();
    for (const p of all())
      p.buttons.forEach((b, i) => {
        if (b.pressed) now.add(p.index + ":" + i);
      });
    // Lo que ya estaba pulsado no cuenta hasta soltarlo.
    const fresh = before && [...now].find((k) => !before!.has(k));
    before = before ? now : new Set(now);
    if (!fresh) return;
    const [index, button] = fresh.split(":").map(Number),
      p = all().find((p) => p.index === index)!,
      t = translate(p);
    // Los que ya juegan no pueden ser también la guía.
    if (Array.from({ length: 16 }, (_, i) => i).some((i) => t.pressed(i)))
      return done("taken");
    try {
      localStorage.setItem(place + p.id, String(button));
    } catch {}
    clearTimeout(timer);
    still = true;
    done("ok");
  };
  busy = true;
  look();
  return () => {
    clearTimeout(timer);
    busy = false;
  };
}
let busy = false,
  // La guía ya está pulsada: no vuelve a contar hasta soltarla.
  still = false;
const waiting: News = {
  text: "Mando conectado",
  more: "Pulsa cualquier botón para usarlo",
};
const typing = (e: KeyboardEvent) =>
  (e.target as Element).matches?.("input, select, textarea");
// En el anime de la consola, mantener la guía es otra cosa: hasta soltarla no se sabe cuál de las dos era.
let patient = false;
export const waitGuide = (on: boolean) => void (patient = on);
// Mira los mandos siempre, también fuera del arcade, y avisa una vez por pulsación con «megu-guide»
// y, si no se suelta en medio segundo, con «megu-hold».
export function watchPads() {
  let timer = 0,
    holding = 0,
    // La guía o la tecla G están pulsadas y aún no han hecho nada.
    down = false;
  const hold = (key = false) => {
    clearTimeout(holding);
    holding = window.setTimeout(() => {
      if (outside() && !key) return;
      // Si alguien la atiende, al soltar ya no se abre la guía.
      if (!window.dispatchEvent(new Event("megu-hold", { cancelable: true })))
        down = false;
    }, 500);
  };
  const press = (key = false) => {
    // Con Megu Shell, el botón guía lo atiende él.
    if (outside() && !key) return;
    window.dispatchEvent(new Event("megu-wake"));
    window.dispatchEvent(new Event("megu-guide"));
  };
  const look = () => {
    const list = all();
    pads();
    const on = list.some(guides);
    if (on && !still && !busy) {
      if (patient && !outside()) {
        down = true;
        hold();
      } else press();
    } else if (!on && still) {
      clearTimeout(holding);
      if (down) press();
      down = false;
    }
    still = on;
    timer = window.setTimeout(look, plugged() ? 24 : 500);
  };
  // Mientras el navegador no enseñe ninguno, se le pregunta al sistema.
  let asking = 0;
  const ask = async () => {
    let more = true;
    try {
      if (!document.hidden && !all().length) {
        const r = await fetch("/mandos", { cache: "no-store" });
        more = r.ok;
        const now = r.ok ? ((await r.json()).plugged as number) : 0;
        if (!all().length) {
          if (now > wired) greet();
          else if (now < wired)
            tell({ text: "Mando desconectado", gone: true });
        }
        wired = now;
        if (now) {
          clearTimeout(timer);
          look();
        }
      }
    } catch {}
    if (more && !left) asking = window.setTimeout(ask, 1000);
  };
  let left = false;
  void ask();
  const joined = (e: GamepadEvent) => {
      clearTimeout(timer);
      look();
      if (!wired && !seats.some((s) => s.here && s.index === e.gamepad.index))
        greet();
    },
    gone = (e: GamepadEvent) => {
      wired = 0;
      const i = seats.findIndex((s) => s.here && s.index === e.gamepad.index);
      if (i < 0) return tell({ text: "Mando desconectado", gone: true });
      seats[i].here = false;
      tell({ text: "Mando desconectado", player: i, gone: true });
      // Sin P1 la partida espera.
      if (!i) window.dispatchEvent(new Event("megu-alone"));
    },
    key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "g" || typing(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey || busy) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      // La guía de Shell se queda con el teclado: abierta al pulsar, no se sabría cuándo se suelta.
      down = true;
      hold(true);
    },
    lift = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "g") return;
      clearTimeout(holding);
      if (down) press(true);
      down = false;
    },
    away = () => {
      clearTimeout(holding);
      down = false;
    };
  look();
  window.addEventListener("gamepadconnected", joined);
  window.addEventListener("gamepaddisconnected", gone);
  window.addEventListener("keydown", key, true);
  window.addEventListener("keyup", lift, true);
  window.addEventListener("blur", away);
  return () => {
    left = true;
    clearTimeout(holding);
    clearTimeout(timer);
    clearTimeout(asking);
    clearTimeout(soon);
    window.removeEventListener("gamepadconnected", joined);
    window.removeEventListener("gamepaddisconnected", gone);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("keyup", lift, true);
    window.removeEventListener("blur", away);
  };
}

import { useEffect, useRef } from "react";
import { pads, plugged } from "./pads";

const buttons: Record<number, string> = {
  0: "a",
  1: "b",
  2: "x",
  3: "y",
  4: "l",
  5: "r",
  6: "lt",
  7: "rt",
  8: "select",
  9: "start",
  12: "up",
  13: "down",
  14: "left",
  15: "right",
};
const arrows: Record<string, string> = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
};
// El mando pulsa teclas: así cada juego se controla igual con uno que con otro.
export function useGamepad(map: Record<string, string>, enabled: boolean) {
  const live = useRef(map);
  live.current = map;
  useEffect(() => {
    if (!enabled) return;
    const down = new Map<
      string,
      { key: string; since: number; next: number }
    >();
    // Lo que ya estaba pulsado al llegar no cuenta hasta soltarlo.
    let stale: Set<string> | undefined,
      frame = 0;
    const send = (type: string, key: string, repeat = false) =>
      window.dispatchEvent(
        new KeyboardEvent(type, { key, repeat, cancelable: true }),
      );
    const loop = () => {
      const now = performance.now(),
        all = pads();
      // Sin mando conectado basta con mirar de vez en cuando.
      frame = window.setTimeout(loop, plugged() ? 12 : 500);
      const held = new Set<string>();
      for (const p of all) {
        // Select y Start a la vez son la guía, no dos botones del juego.
        const both = p.pressed(8) && p.pressed(9);
        for (const [i, name] of Object.entries(buttons))
          if (p.pressed(+i) && !(both && (+i === 8 || +i === 9)))
            held.add(name);
        const { x, y } = p;
        if (x < -0.6) held.add("left");
        if (x > 0.6) held.add("right");
        if (y < -0.6) held.add("up");
        if (y > 0.6) held.add("down");
      }
      stale ??= new Set(held);
      for (const name of stale) if (!held.has(name)) stale.delete(name);
      for (const name of held) {
        if (stale.has(name)) continue;
        const old = down.get(name);
        if (!old) {
          const key = live.current[name] || arrows[name];
          if (!key) continue;
          down.set(name, { key, since: now, next: now + 340 });
          send("keydown", key);
        } else if (arrows[name] && now > old.next) {
          old.next = now + 90;
          send("keydown", old.key, true);
        }
      }
      for (const [name, { key }] of down)
        if (!held.has(name)) {
          down.delete(name);
          send("keyup", key);
        }
    };
    loop();
    return () => {
      clearTimeout(frame);
      for (const { key } of down.values()) send("keyup", key);
    };
  }, [enabled]);
}

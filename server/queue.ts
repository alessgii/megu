import { z } from "zod";
import { key } from "../shared/model.ts";

// Lo que se verá a continuación. La comparten esta pantalla y el control remoto.
export type Queue = { keys: string[]; marathon: boolean };
export type Sleep = { at?: number; episode?: boolean } | null;
const limit = 500;
const order = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set"),
    keys: z.array(key).max(limit),
    marathon: z.boolean().default(false),
  }),
  z.object({ action: z.literal("add"), keys: z.array(key).min(1).max(limit) }),
  z.object({ action: z.enum(["remove", "up", "first", "playing"]), key }),
  z.object({ action: z.enum(["next", "clear"]) }),
]);
export function playlist(
  start: Queue | undefined,
  save: (q: Queue) => void,
  playable: (key: string) => boolean,
) {
  const q: Queue = start || { keys: [], marathon: false };
  function apply(input: unknown): { key: string | null } {
    const o = order.parse(input);
    let next: string | null = null;
    if (o.action === "set") {
      q.keys = [...new Set(o.keys)];
      q.marathon = o.marathon;
    } else if (o.action === "add") {
      q.keys = [...new Set([...q.keys, ...o.keys])];
      if (q.keys.length > limit) {
        q.keys.length = limit;
      }
    } else if (o.action === "clear") q.keys = [];
    else if (o.action === "next") {
      // Sin conexión se salta lo que no está descargado, pero sigue en la cola.
      const at = q.keys.findIndex(playable);
      if (at >= 0) next = q.keys.splice(at, 1)[0];
    } else if ("key" in o) {
      const at = q.keys.indexOf(o.key);
      if (at >= 0) {
        q.keys.splice(at, 1);
        if (o.action === "up") q.keys.splice(Math.max(0, at - 1), 0, o.key);
        if (o.action === "first") q.keys.unshift(o.key);
      }
    }
    // Al empezar el último, el maratón sigue activo hasta que se pida otro.
    if (!q.keys.length && o.action !== "playing" && !next) q.marathon = false;
    save(q);
    return { key: next };
  }
  return { q, apply };
}

import { z } from "zod";
import type { Anime } from "../shared/catalog.ts";
import type { Entry } from "../shared/list.ts";
import { flag, type Profile } from "../shared/model.ts";
import { episodeKey } from "../shared/series.ts";

const status = z.enum([
  "",
  "Pendiente",
  "En emisión",
  "Terminado",
  "Abandonado",
]);
export const entry = z.object({
  mal: z.int().positive(),
  title: z.string().max(500),
  favorite: z.boolean(),
  status,
  episodes: z.int().min(0).max(5000),
  rating: z.int().min(0).max(10),
});

// Solo rellena huecos: nunca cambia un estado, una nota o un capítulo que ya existan.
export function addList(
  p: Profile,
  entries: Entry[],
  media: Anime[],
  seen: boolean,
) {
  const known = new Map(media.map((a) => [a.idMal, a]));
  let added = 0,
    marked = 0;
  const missing: string[] = [];
  for (const e of entries) {
    const a = known.get(e.mal);
    if (!a) {
      missing.push(e.title);
      continue;
    }
    const old = p.flags[a.id];
    const next = flag.parse({
      favorite: old?.favorite || e.favorite,
      list: old?.list || (!old?.status && e.status !== "Abandonado"),
      status: old?.status || e.status,
      rating: old?.rating || e.rating,
      at: old?.at ?? 0,
    });
    if (JSON.stringify(old) !== JSON.stringify(next)) {
      p.flags[a.id] = { ...next, at: Date.now() };
      added++;
    }
    // Si aquí tiene otro estado, manda el de aquí y no se marca como visto.
    const until = !seen
      ? 0
      : e.status === "Terminado" && next.status === "Terminado"
        ? Math.min(5000, a.episodes || e.episodes)
        : Math.min(e.episodes, a.episodes || e.episodes);
    for (let n = 1; n <= until; n++) {
      const k = episodeKey(a.id, n);
      if (p.watch[k]) continue;
      // Sin fecha conocida: cualquier reproducción posterior tiene prioridad.
      p.watch[k] = { pos: 0, seen: true, at: 0, seconds: 0 };
      marked++;
    }
  }
  return { added, marked, missing };
}

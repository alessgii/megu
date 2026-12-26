import { related } from "../shared/series.ts";
import { z } from "zod";
import type { Anime } from "../shared/catalog.ts";
import type { Profile } from "../shared/model.ts";
const text = z
  .string()
  .max(100000)
  .nullish()
  .transform((s) => s ?? "");
const integer = z
  .int()
  .nonnegative()
  .nullish()
  .transform((n) => n ?? 0);
const id = z.int().positive();
const image = text.refine((s) => !s || s.startsWith("https://s4.anilist.co/"));
const anime = z.object({
  id,
  idMal: id.nullish(),
  nextAiringEpisode: z.object({ episode: id }).nullish(),
  airingSchedule: z
    .object({
      nodes: z.array(z.object({ episode: integer, airingAt: integer })),
    })
    .optional(),
  title: z.object({ romaji: z.string().min(1), english: text, native: text }),
  synonyms: z.array(z.string()),
  description: text,
  genres: z.array(z.string()),
  episodes: integer,
  status: text,
  startDate: z.object({ year: integer, month: integer, day: integer }),
  bannerImage: image,
  coverImage: z.object({ extraLarge: image }),
  averageScore: integer,
  duration: z.number().nullish(),
  seasonYear: z.number().nullish(),
  format: text,
  relations: z.object({
    edges: z.array(
      z.object({
        relationType: text,
        node: z.object({ id, type: text, title: z.object({ romaji: text }) }),
      }),
    ),
  }),
});
export function backup(
  p: Profile,
  items: Record<number, Anime>,
  files: string[],
) {
  const ids = new Set(
    [...Object.keys(p.flags), ...Object.keys(p.watch), ...files].map(
      (k) => +k.split(":")[0],
    ),
  );
  for (const i of [...ids])
    if (items[i]) for (const a of related(items, items[i])) ids.add(a.id);
  return { ...p, catalog: [...ids].map((i) => items[i]).filter(Boolean) };
}
export function restored(input: unknown): Anime[] {
  return z.object({ catalog: z.array(anime).default([]) }).parse(input).catalog;
}

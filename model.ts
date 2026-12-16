import { z } from "zod";
export const number = z.int().min(1).max(9999999),
  key = z.string().regex(/^\d{1,10}:\d{1,4}:\d{1,6}$/);
export const flag = z.object({
  favorite: z.boolean(),
  list: z.boolean(),
  status: z.enum([
    "",
    "Pendiente",
    "En emisión",
    "Próximamente",
    "Terminado",
    "Abandonado",
  ]),
  rating: z.int().min(0).max(10),
  at: z.number(),
});
export const progress = z.object({
  pos: z.number().min(0).max(1e6),
  seen: z.boolean(),
  at: z.number(),
  seconds: z.number().nonnegative().default(0),
});
export const prefs = z.object({
  speed: z.number().min(0.25).max(3),
  auto: z.boolean(),
  audio: z.string().max(12).default("jpn"),
  sub: z.string().max(12).default("spa"),
});
export const name = z.string().trim().min(1).max(40);
export const profile = z.object({
  version: z.literal(2),
  name,
  flags: z.record(z.string().regex(/^\d{1,10}$/), flag),
  watch: z.record(key, progress),
  prefs,
});
export type Profile = z.infer<typeof profile>;
export function fresh(name: string): Profile {
  return profile.parse({
    version: 2,
    name,
    flags: {},
    watch: {},
    prefs: { speed: 1, auto: true },
  });
}
export function merge(
  old: Profile,
  input: unknown,
  mode: "latest" | "replace" | "keep",
) {
  const raw = z
    .object({
      version: z.literal(1),
      name,
      watch: profile.shape.watch,
      flags: profile.shape.flags.optional(),
    })
    .safeParse(input);
  const p = raw.success
    ? profile.parse({ ...fresh(raw.data.name), ...raw.data, version: 2 })
    : profile.parse(input);
  if (mode === "replace") return p;
  const result = structuredClone(old);
  for (const [k, v] of Object.entries(p.watch))
    if (!result.watch[k] || (mode === "latest" && result.watch[k].at < v.at))
      result.watch[k] = v;
  for (const [k, v] of Object.entries(p.flags))
    if (!result.flags[k] || (mode === "latest" && result.flags[k].at < v.at))
      result.flags[k] = v;
  if (mode === "latest") result.prefs = p.prefs;
  return result;
}
export const source = z.object({
  episode: z.int().min(1).max(999999),
  url: z.url({ protocol: /^https?$/ }).max(4096),
  quality: z.int().min(0).max(16000).default(0),
  provider: name.default("Directo"),
  audio: name.default("und"),
  sub: name.default("und"),
});
export type Source = z.infer<typeof source>;
// Adaptación de select_quality, ani-cli y ani-cli-mx (GPL-3.0)
export function select(rows: Source[], quality: number, provider: string) {
  return rows
    .filter((x) => !provider || x.provider === provider)
    .sort((a, b) => {
      const rank = (s: Source) =>
        Number(quality > 0 && s.quality === quality) * 8 +
        Number(/^ja|^jpn/.test(s.audio)) * 2 +
        Number(/^es|^spa/.test(s.sub));
      return rank(b) - rank(a) || b.quality - a.quality;
    })[0];
}
export function identify(path: string) {
  const parts = path
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\.[^.]+$/, "")
    .split("/");
  const file = parts.pop()!.trim(),
    parent = parts.pop() || "";
  const m =
    file.match(/Episode\s+(\d{1,5})$/i) ||
    file.match(/S(\d{1,4})[ ._-]*E(\d{1,5})(?!\d)/i) ||
    file.match(/(?:^|[ ._-])(?:E(?:p(?:isodio)?)?[ ._-]*|)(\d{1,5})$/i);
  const s = parent.match(/^(?:season|temporada|s)\s*(\d+)$/i);
  const title = (
    file
      .slice(0, m?.index ?? file.length)
      .trim()
      .replace(/[ ._-]+$/, "") ||
    (s ? parts.pop() : parent) ||
    file
  )
    .replace(/[._]/g, " ")
    .trim();
  return {
    title,
    season: Number((m?.[2] ? m[1] : undefined) || s?.[1] || 1),
    episode: Number(m?.[2] || m?.[1] || 1),
  };
}

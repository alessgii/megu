import { lower } from "../arcade/scores.ts";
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
  // Opening, ending y resúmenes: preguntar con un botón, saltarlos o dejarlos.
  skip: z.enum(["button", "auto", "off"]).default("button"),
  // Minutos sin actividad hasta el protector de pantalla (0, nunca) y su fondo.
  saver: z.int().min(0).max(60).default(3),
  blur: z.enum(["strong", "soft", "none"]).default("strong"),
  // Subtítulos: tamaño en tanto por ciento y caja negra detrás.
  subSize: z.int().min(50).max(250).default(100),
  subBox: z.boolean().default(true),
});
// Récords y partidas de Megu Arcade.
export const game = z.string().regex(/^[a-z0-9-]{1,30}$/);
export const chessGame = z.object({
  // Jugadas en notación de coordenadas: «e2e4 e7e5».
  moves: z.string().max(12000),
  side: z.enum(["w", "b"]),
  rival: z.enum(["engine", "friend"]),
  level: z.int().min(1).max(9),
  elo: z.int().min(1320).max(3190),
  think: z.int().min(100).max(10000),
  at: z.number(),
  // Cuándo empezó, para la fecha del PGN.
  began: z.number().optional(),
});
export type ChessGame = z.infer<typeof chessGame>;
export const arcade = z.object({
  best: z.record(game, z.number().min(0).max(1e9)).default({}),
  stats: z
    .record(game, z.object({ played: z.int().min(0), won: z.int().min(0) }))
    .default({}),
  chess: chessGame.nullable().default(null),
});
export const name = z.string().trim().min(1).max(40);
export const profile = z.object({
  version: z.literal(2),
  name,
  flags: z.record(z.string().regex(/^\d{1,10}$/), flag),
  watch: z.record(key, progress),
  prefs,
  // Tiempo reproducido y capítulos terminados por día, para el resumen.
  days: z
    .record(
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      z.object({ seconds: z.number().nonnegative(), episodes: z.int().min(0) }),
    )
    .default({}),
  // Series quitadas de «Continuar viendo» hasta que se vuelvan a ver.
  dismissed: z.record(z.string().regex(/^\d{1,10}$/), z.number()).default({}),
  arcade: arcade.default({ best: {}, stats: {}, chess: null }),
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
export const today = (at = Date.now()) => {
  const d = new Date(at),
    two = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
};
// Completa los perfiles guardados por versiones anteriores.
export function upgrade(p: Profile) {
  p.dismissed ??= {};
  p.arcade ??= { best: {}, stats: {}, chess: null };
  p.prefs.skip ??= "button";
  p.prefs.saver ??= 3;
  p.prefs.blur ??= "strong";
  p.prefs.subSize ??= 100;
  p.prefs.subBox ??= true;
  if (!p.days) {
    p.days = {};
    for (const w of Object.values(p.watch)) {
      if (!w.at || !w.seconds) continue;
      const day = (p.days[today(w.at)] ??= { seconds: 0, episodes: 0 });
      day.seconds += w.seconds;
      if (w.seen) day.episodes++;
    }
  }
  return p;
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
  // El mismo día en los dos perfiles es la misma actividad: no se suma.
  for (const [k, v] of Object.entries(p.days)) {
    const old = result.days[k];
    result.days[k] = {
      seconds: Math.max(old?.seconds || 0, v.seconds),
      episodes: Math.max(old?.episodes || 0, v.episodes),
    };
  }
  for (const [k, v] of Object.entries(p.arcade.best)) {
    const old = result.arcade.best[k];
    result.arcade.best[k] =
      old === undefined ? v : lower(k) ? Math.min(old, v) : Math.max(old, v);
  }
  for (const [k, v] of Object.entries(p.arcade.stats)) {
    const old = result.arcade.stats[k];
    result.arcade.stats[k] = {
      played: Math.max(old?.played || 0, v.played),
      won: Math.max(old?.won || 0, v.won),
    };
  }
  const saved = result.arcade.chess;
  if (!saved || (mode === "latest" && (p.arcade.chess?.at || 0) > saved.at))
    result.arcade.chess = p.arcade.chess;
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

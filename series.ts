import type { Profile } from "./model.ts";
import { identify } from "./identify.ts";
import type { Anime } from "./catalog.ts";
export type Index = Record<number, Anime>;
export const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\d]/gu, "");
export const serial = (a: Anime) =>
  ["TV", "TV_SHORT", "ONA"].includes(a.format);
export function numbering(a: Anime) {
  // La web oficial de UBW numera ambos bloques de forma continua (#00–#25).
  if (a.id === 20792)
    return {
      name: "Fate/stay night: Unlimited Blade Works",
      season: 1,
      part: 2,
      end: 2,
    };
  const title = a.title.romaji;
  const part = title.match(/\s+(?:part|cour)\s+(\d+)(?:\s*&\s*(\d+))?$/i);
  const name = title.slice(0, part?.index ?? title.length);
  const match = name.match(
    /\s+(?:(\d+)(?:st|nd|rd|th) season|season (\d+)|([2-9]))$/i,
  );
  const season = Number(match?.[1] || match?.[2] || match?.[3] || 1);
  return {
    name: name.slice(0, match?.index ?? name.length),
    season,
    part: Number(part?.[1] || 1),
    end: Number(part?.[2] || part?.[1] || 1),
  };
}
export function franchise(items: Index, a: Anime) {
  const ids = new Set([a.id]);
  for (const id of ids)
    for (const e of items[id].relations.edges)
      if (
        e.node.type === "ANIME" &&
        items[e.node.id] &&
        [
          "PREQUEL",
          "SEQUEL",
          "SIDE_STORY",
          "PARENT",
          "SPIN_OFF",
          "ALTERNATIVE",
          "OTHER",
        ].includes(e.relationType)
      )
        ids.add(e.node.id);
  return [...ids].map((id) => items[id]);
}
export function related(items: Index, a: Anime) {
  const found = new Set([a.id]);
  for (const id of found) {
    const x = items[id];
    if (!x) continue;
    for (const e of x.relations.edges)
      if (
        e.node.type === "ANIME" &&
        ["PREQUEL", "SEQUEL"].includes(e.relationType) &&
        items[e.node.id]
      )
        found.add(e.node.id);
  }
  return [...found].map((i) => items[i]);
}
export function series(items: Index, a: Anime) {
  if (!serial(a)) return [a];
  const base = norm(numbering(a).name);
  return related(items, a)
    .filter((x) => serial(x) && norm(numbering(x).name) === base)
    .sort(
      (x, y) =>
        numbering(x).season - numbering(y).season ||
        numbering(x).part - numbering(y).part ||
        x.id - y.id,
    );
}
// Primera entrega de la serie, que identifica a todas sus temporadas.
const leaders = new WeakMap<Index, Map<number, number>>();
export function leader(items: Index, a: Anime) {
  let known = leaders.get(items);
  if (!known) leaders.set(items, (known = new Map()));
  let id = known.get(a.id);
  if (id === undefined) known.set(a.id, (id = series(items, a)[0]?.id ?? a.id));
  return id;
}
export function units(items: Index, a: Anime, season = numbering(a).season) {
  return series(items, a).filter((x) => numbering(x).season === season);
}
export function offset(items: Index, a: Anime) {
  let sum = a.id === 19603 || a.id === 20792 ? -1 : 0,
    part = 1;
  for (const x of units(items, a)) {
    const n = numbering(x);
    if (n.part !== part) return undefined;
    if (x.id === a.id) return sum;
    if (!x.episodes) return undefined;
    sum += x.episodes;
    part = n.end + 1;
  }
}
export const label = (a: Anime) =>
  serial(a)
    ? "Temporada " + numbering(a).season
    : (
        { MOVIE: "Película", SPECIAL: "Especial", OVA: "OVA" } as Record<
          string,
          string
        >
      )[a.format] || a.format;
// Un capítulo cuenta como visto al llegar al 90 %, antes de los créditos.
export const complete = (pos = 0, duration = 0) =>
  duration > 0 && pos / duration >= 0.9;
// El segmento 1 es el espacio local de la ficha AniList, nunca una temporada visible.
export const episodeKey = (id: number, ep: number) => id + ":1:" + ep;
export function atEpisode(items: Index, a: Anime, season: number, ep: number) {
  const matches = units(items, a, season).flatMap((x) => {
    const start = offset(items, x);
    if (
      start === undefined ||
      ep <= start ||
      (x.episodes && ep > start + x.episodes)
    )
      return [];
    return [episodeKey(x.id, ep - start)];
  });
  return matches.length === 1 ? matches[0] : undefined;
}
export function legacy(items: Index, k: string) {
  const [id, s, e] = k.split(":").map(Number);
  if (!items[id] || s === 1) return k;
  return atEpisode(items, items[id], s, e) || k;
}
export function display(items: Index, k: string) {
  const [id, , ep] = k.split(":").map(Number),
    a = items[id];
  if (!a) return k;
  const n = numbering(a),
    start = offset(items, a);
  return (
    (serial(a)
      ? "T" + n.season + (start === undefined ? " P" + n.part : "")
      : label(a)) +
    " E" +
    (ep + (start ?? 0))
  );
}
export function aired(a: Anime, ep: number) {
  if (a.status === "NOT_YET_RELEASED" || (a.episodes && ep > a.episodes))
    return false;
  const entry = a.airingSchedule?.nodes.find((x) => x.episode === ep);
  if (entry) return entry.airingAt <= Date.now() / 1000;
  if (
    a.status === "FINISHED" ||
    (a.nextAiringEpisode && ep < a.nextAiringEpisode.episode)
  )
    return true;
  if (a.nextAiringEpisode && ep >= a.nextAiringEpisode.episode) return false;
  return undefined;
}
export function episodes(items: Index, a: Anime, extra: string[]) {
  return units(items, a).flatMap((x) => {
    const nums = new Set(
      Array.from(
        {
          length: Math.min(
            5000,
            x.episodes || (x.nextAiringEpisode?.episode || 1) - 1,
          ),
        },
        (_, i) => i + 1,
      ),
    );
    for (const entry of x.airingSchedule?.nodes || [])
      if (entry.episode > 0) nums.add(entry.episode);
    for (const key of extra)
      if (key.startsWith(x.id + ":1:")) nums.add(+key.split(":")[2]);
    return [...nums].sort((m, n) => m - n).map((ep) => episodeKey(x.id, ep));
  });
}
export function exact(items: Index, title: string) {
  const match = (s: string) => s && norm(s) === norm(title);
  const all = Object.values(items);
  const main = all.filter((x) => match(x.title.romaji));
  const candidates = main.length
    ? main
    : all.filter((x) => [...Object.values(x.title), ...x.synonyms].some(match));
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function episodeMeta(a: Anime, ep: number) {
  if (a.id === 19603 || a.id === 20792) ep += a.id === 19603 ? -1 : 12;
  const list = (a.streamingEpisodes || []).flatMap((e) => {
    const m = e.title?.match(/^Episode (\d+)\s+-\s+(.+)$/i);
    return m && +m[1] === ep ? [{ title: m[2], thumbnail: e.thumbnail }] : [];
  });
  return list.length === 1 ? list[0] : undefined;
}
// ani-cli-mx playback_media_title escribe "%sEpisode %s" incluso si el título acaba en un número.
export function relinkCli(
  items: Index,
  files: Record<string, string>,
  profiles: Profile[],
  durations: Record<string, number>,
) {
  let changed = false;
  for (const [old, path] of Object.entries(files)) {
    if (!/Episode\s+\d+\.[a-z\d]+$/i.test(path)) continue;
    const { title, episode } = identify(path),
      a = exact(items, title);
    if (!a || !episode || aired(a, episode) === false) continue;
    const to = episodeKey(a.id, episode);
    if (old === to || (files[to] && files[to] !== path)) continue;
    files[to] = path;
    delete files[old];
    if (durations[old]) {
      durations[to] = durations[old];
      delete durations[old];
    }
    for (const p of profiles) {
      const v = p.watch[old];
      if (
        !v ||
        p.watch[to] ||
        !v.seconds ||
        !v.pos ||
        !durations[to] ||
        v.pos > durations[to] + 1
      )
        continue;
      p.watch[to] = v;
      delete p.watch[old];
    }
    changed = true;
  }
  return changed;
}

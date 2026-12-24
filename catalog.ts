import { get } from "./net.ts";
export type Anime = {
  id: number;
  idMal?: number | null;
  nextAiringEpisode?: { episode: number } | null;
  airingSchedule?: { nodes: { episode: number; airingAt: number }[] };
  streamingEpisodes?: { title: string; thumbnail: string }[];
  title: { romaji: string; english: string; native: string };
  synonyms: string[];
  description: string;
  genres: string[];
  episodes: number;
  status: string;
  startDate: { year: number; month: number; day: number };
  bannerImage: string;
  coverImage: { extraLarge: string };
  averageScore: number;
  format: string;
  relations: {
    edges: {
      relationType: string;
      node: { id: number; title: { romaji: string }; type: string };
    }[];
  };
};
export async function catalog(
  term = "",
  upcoming = false,
  ids: number[] = [],
  mal = false,
) {
  const filter = ids.length
    ? mal
      ? "idMal_in:$ids"
      : "id_in:$ids"
    : term
      ? "search:$q"
      : upcoming
        ? "status:NOT_YET_RELEASED,sort:POPULARITY_DESC"
        : "sort:POPULARITY_DESC";
  const query =
    "query" +
    (ids.length ? "($ids:[Int])" : term ? "($q:String)" : "") +
    "{Page(perPage:" +
    (mal ? 50 : 24) +
    "){media(type:ANIME,isAdult:false," +
    filter +
    "){id idMal nextAiringEpisode{episode} airingSchedule(perPage:50){nodes{episode airingAt}} streamingEpisodes{title thumbnail} title{romaji english native} synonyms description genres episodes status startDate{year month day} bannerImage coverImage{extraLarge} averageScore format relations{edges{relationType node{id type title{romaji}}}}}}}";
  const r = await get("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { q: term, ids } }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error("AniList HTTP " + r.status);
  return (await r.json()).data.Page.media as Anime[];
}
import fs from "node:fs";
export const data = process.env.MEGU_DATA || "data";
fs.mkdirSync(data + "/art", { recursive: true, mode: 0o700 });
export async function art(a: Anime, only?: string) {
  for (const [kind, url] of [
    ["cover", a.coverImage?.extraLarge],
    ["wide", a.bannerImage],
  ]) {
    const path = data + "/art/" + a.id + kind + ".jpg";
    if (
      (only && kind !== only) ||
      !url?.startsWith("https://s4.anilist.co/") ||
      fs.existsSync(path)
    )
      continue;
    try {
      const r = await get(url, { signal: AbortSignal.timeout(20000) });
      if (r.ok && r.headers.get("content-type")?.startsWith("image/"))
        fs.writeFileSync(path, new Uint8Array(await r.arrayBuffer()));
    } catch {}
  }
}

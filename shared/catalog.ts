import { get } from "../server/net.ts";
import { setTimeout as delay } from "node:timers/promises";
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
  duration?: number | null;
  seasonYear?: number | null;
  studios?: { nodes: { name: string }[] };
  trailer?: { id: string; site: string } | null;
  format: string;
  relations: {
    edges: {
      relationType: string;
      node: { id: number; title: { romaji: string }; type: string };
    }[];
  };
};
const fields =
  "id idMal nextAiringEpisode{episode} airingSchedule(perPage:50){nodes{episode airingAt}} streamingEpisodes{title thumbnail} title{romaji english native} synonyms description genres episodes status startDate{year month day} bannerImage coverImage{extraLarge} averageScore format duration seasonYear studios(isMain:true){nodes{name}} trailer{id site} relations{edges{relationType node{id type title{romaji}}}}";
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
    "){" +
    fields +
    "}}}";
  return (await ask(query, { q: term, ids })).Page.media as Anime[];
}
async function ask(query: string, variables: object) {
  const r = await get("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error("AniList HTTP " + r.status);
  return (await r.json()).data;
}
export type Airing = { id: number; ep: number; at: number };
export type Season = {
  at: number;
  name: string;
  ids: number[];
  today: Airing[];
  // Seis días hacia atrás y siete hacia delante, para el calendario.
  week?: Airing[];
  // Sinopsis en español del proveedor: AniList solo las tiene en inglés.
  about: Record<number, string>;
};
// Lo más popular de la temporada actual y los episodios que salen hoy, en la hora de este equipo.
export async function onAir(now = new Date()) {
  const quarter = Math.floor(now.getMonth() / 3),
    year = now.getFullYear();
  const midnight = (days: number) =>
    new Date(year, now.getMonth(), now.getDate() + days).getTime() / 1000;
  const season = (
    await ask(
      "query($season:MediaSeason,$year:Int){Page(perPage:24){media(type:ANIME,isAdult:false,season:$season,seasonYear:$year,sort:POPULARITY_DESC){" +
        fields +
        "}}}",
      { season: ["WINTER", "SPRING", "SUMMER", "FALL"][quarter], year },
    )
  ).Page.media as Anime[];
  const today: { episode: number; airingAt: number; media: any }[] = [];
  for (let page = 1; page < 5; page++) {
    const { airingSchedules, pageInfo } = (
      await ask(
        "query($from:Int,$to:Int,$page:Int){Page(page:$page,perPage:50){pageInfo{hasNextPage} airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){episode airingAt media{isAdult popularity " +
          fields +
          "}}}}",
        { from: midnight(0) - 1, to: midnight(1), page },
      )
    ).Page;
    today.push(...airingSchedules);
    if (!pageInfo.hasNextPage) break;
  }
  // Se omiten los estrenos que casi nadie sigue, como cortos infantiles sin portada.
  const known = today
    .filter((x) => !x.media.isAdult && x.media.popularity >= 1000)
    .sort((a, b) => b.media.popularity - a.media.popularity);
  return {
    name: ["Invierno", "Primavera", "Verano", "Otoño"][quarter] + " " + year,
    season,
    today: known.map((x) => ({
      id: x.media.id as number,
      ep: x.episode,
      at: x.airingAt * 1000,
    })),
    media: [
      ...season,
      ...known.map(({ media: { isAdult, popularity, ...a } }) => a as Anime),
    ],
  };
}
// Datos ligeros: los títulos que falten se piden aparte.
export async function schedule(from: number, to: number, keep: Set<number>) {
  const rows: Airing[] = [];
  for (let page = 1; page <= 16; page++) {
    const { airingSchedules, pageInfo } = (
      await ask(
        "query($from:Int,$to:Int,$page:Int){Page(page:$page,perPage:50){pageInfo{hasNextPage} airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){episode airingAt media{id isAdult popularity}}}}",
        { from: Math.floor(from / 1000), to: Math.floor(to / 1000), page },
      )
    ).Page;
    for (const { episode, airingAt, media } of airingSchedules)
      if (!media.isAdult && (media.popularity >= 3000 || keep.has(media.id)))
        rows.push({ id: media.id, ep: episode, at: airingAt * 1000 });
    if (!pageInfo.hasNextPage) break;
    await delay(1200);
  }
  return rows;
}
// Duración, año y estudio de fichas guardadas antes de que MEGU los pidiera.
export async function extras(ids: number[]) {
  return (
    await ask(
      "query($ids:[Int]){Page(perPage:50){media(id_in:$ids){id idMal duration seasonYear studios(isMain:true){nodes{name}} trailer{id site}}}}",
      { ids },
    )
  ).Page.media as Pick<
    Anime,
    "id" | "duration" | "seasonYear" | "studios" | "trailer"
  >[];
}
export type Search = {
  genres: string[];
  year: number;
  season: string;
  format: string;
  status: string;
  sort: string;
  page: number;
};
export async function explore(s: Search) {
  const filters = [
    "type:ANIME",
    "isAdult:false",
    "sort:" + s.sort,
    // Sin un mínimo de seguidores mandan títulos con un puñado de votos.
    s.sort === "SCORE_DESC" ? "popularity_greater:8000" : "",
    s.sort === "START_DATE_DESC"
      ? "popularity_greater:1500,status_in:[RELEASING,FINISHED]"
      : "",
    s.genres.length ? "genre_in:$genres" : "",
    s.year ? "seasonYear:$year" : "",
    s.season ? "season:" + s.season : "",
    s.format ? "format:" + s.format : "",
    s.status && s.sort !== "START_DATE_DESC" ? "status:" + s.status : "",
  ].filter(Boolean);
  const { media, pageInfo } = (
    await ask(
      "query($page:Int" +
        (s.genres.length ? ",$genres:[String]" : "") +
        (s.year ? ",$year:Int" : "") +
        "){Page(page:$page,perPage:30){pageInfo{hasNextPage} media(" +
        filters.join(",") +
        "){" +
        fields +
        "}}}",
      { page: s.page, genres: s.genres, year: s.year },
    )
  ).Page;
  return { media: media as Anime[], more: !!pageInfo.hasNextPage };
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

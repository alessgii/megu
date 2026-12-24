import { API, File } from "megajs";
import { Readable } from "node:stream";
import { get } from "./net.ts";
import type { Anime } from "./catalog.ts";
import {
  atEpisode,
  units,
  type Index,
  norm,
  numbering,
  episodeKey,
  aired,
} from "./series.ts";
import { source, type Source } from "./model.ts";
export type Offer = {
  provider: string;
  episode: number;
  url: string;
  thumbnail?: string;
  sha1?: string;
};
export type Listing = {
  at: number;
  offers: Record<string, Offer>;
  description?: string;
  error?: string;
};
export const agent =
  "Megu/1.0 (personal anime library for Fedora; user-initiated media downloads)";
const av = "https://animeav1.com";
async function page(url: string, signal?: AbortSignal) {
  const r = await get(url, {
    headers: { "User-Agent": agent },
    redirect: "manual",
    signal: AbortSignal.any([
      AbortSignal.timeout(15000),
      ...(signal ? [signal] : []),
    ]),
  });
  if (!r.ok)
    throw Error(
      new URL(url).hostname +
        " HTTP " +
        r.status +
        (r.status === 403 ? " · Acceso denegado" : ""),
    );
  return r.text();
}
// Adaptación de search_animeav1, episodes_list_animeav1 y pick_animeav1_language (GPLv3).
export function matches(html: string, a: Anime) {
  const names = [
    a.title.romaji,
    a.title.english,
    a.title.romaji.replace(/ Part 1(?: & 2)?$/i, ""),
  ]
    .filter(Boolean)
    .map(norm);
  return html
    .split('<article class="group/item')
    .slice(1)
    .flatMap((chunk) => {
      const title = chunk.match(/<h3[^>]*>([^<]+)/)?.[1],
        slug = chunk.match(/href="\/media\/([a-z0-9-]+)"/)?.[1];
      return title && slug && names.includes(norm(title)) ? [slug] : [];
    });
}
export function listing(
  html: string,
  slug: string,
  a: Anime,
  items: Index = { [a.id]: a },
): Listing {
  const mal = html.match(new RegExp('slug:"' + slug + '",malId:(\\d+)'))?.[1];
  if (!mal || +mal !== a.idMal)
    throw Error("AnimeAV1 · Identificador MAL sin confirmar");
  const out: Listing = { at: Date.now(), offers: {} };
  const synopsis = html.match(/synopsis:("(?:[^"\\]|\\.)*")/)?.[1];
  if (synopsis)
    try {
      out.description = JSON.parse(synopsis);
    } catch {}
  const thumbs = new Map(
    [
      ...html.matchAll(
        /src="(https:\/\/cdn\.animeav1\.com\/screenshots\/\d+\/(\d+)\.jpg)"/g,
      ),
    ].map((m) => [+m[2], m[1]]),
  );
  const numbers = [
    ...html.matchAll(new RegExp('href="/media/' + slug + '/(\\d+)"', "g")),
  ].map((m) => +m[1]);
  const first = a.id === 19603 ? 0 : 1;
  const unique = [...new Set(numbers)].sort((a, b) => a - b);
  const combined = !!a.episodes && unique.length > a.episodes;
  if (!unique.length || unique[0] !== first)
    throw Error("AnimeAV1 · Numeración no verificable");
  if (combined) {
    const blocks = units(items, a).filter(
      (x) => x.status !== "NOT_YET_RELEASED",
    );
    if (
      blocks[0]?.id !== a.id ||
      blocks.some((x) => !x.episodes) ||
      unique.length !== blocks.reduce((n, x) => n + x.episodes, 0) ||
      unique.some((ep, i) => ep !== first + i)
    )
      throw Error("AnimeAV1 · Partes sin confirmar");
  }
  for (const ep of unique) {
    const key = combined
      ? atEpisode(items, a, numbering(a).season, ep)
      : episodeKey(a.id, ep - first + 1);
    if (!key) throw Error("AnimeAV1 · Correspondencia ambigua");
    const [id, , local] = key.split(":").map(Number);
    if (aired(items[id], local) !== false)
      out.offers[key] = {
        provider: "AnimeAV1",
        episode: ep,
        url: av + "/media/" + slug + "/" + ep,
        thumbnail: thumbs.get(ep),
      };
  }
  return out;
}
export async function discover(
  a: Anime,
  items: Index = { [a.id]: a },
): Promise<Listing> {
  const out: Listing = { at: Date.now(), offers: {} };
  if (a.status === "NOT_YET_RELEASED") return out;
  const archives: Record<number, string> = {
    101429: "katsudo-shashin-1907",
    3990: "kumo-to-tulip-eng-sub-redvilla-version",
  };
  const identifier = archives[a.id];
  if (identifier) {
    const info = JSON.parse(
      await page("https://archive.org/metadata/" + identifier),
    );
    if (
      info.metadata.identifier !== identifier ||
      info.metadata.licenseurl !==
        "https://creativecommons.org/publicdomain/mark/1.0/" ||
      info.metadata["access-restricted-item"] ||
      !/^([a-z0-9-]+\.)+archive\.org$/.test(info.d1) ||
      !info.dir.endsWith("/items/" + identifier)
    )
      throw Error("Internet Archive · Publicación sin validar");
    const file = info.files.find(
      (x: any) =>
        x.source === "original" &&
        /\.(mp4|webm)$/i.test(x.name) &&
        /^[a-f0-9]{40}$/.test(x.sha1),
    );
    if (file)
      out.offers[episodeKey(a.id, 1)] = {
        provider: "Internet Archive",
        episode: 1,
        url:
          "https://" + info.d1 + info.dir + "/" + encodeURIComponent(file.name),
        sha1: file.sha1,
      };
    return out;
  }
  if (a.id === 6654) {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      titles:
        "File:Kouichi Jun'ichi - Namakura Gatana (1917) - 4-minute restored version.webm",
      prop: "imageinfo",
      iiprop: "url|extmetadata",
    });
    const body = JSON.parse(
      await page("https://commons.wikimedia.org/w/api.php?" + params),
    );
    const info = Object.values<any>(body.query.pages)[0].imageinfo[0];
    if (
      info.extmetadata.LicenseShortName.value === "Public domain" &&
      info.url.startsWith("https://upload.wikimedia.org/")
    )
      out.offers[episodeKey(a.id, 1)] = {
        provider: "Wikimedia Commons",
        episode: 1,
        url: info.url,
      };
    return out;
  }
  if (!a.idMal) throw Error("Sin identificador MAL");
  const html = await page(
    av +
      "/catalogo?search=" +
      encodeURIComponent(numbering(a).name).replaceAll("%20", "+"),
  );
  const slugs = matches(html, a);
  if (slugs.length !== 1) throw Error("AnimeAV1 · Sin coincidencia inequívoca");
  return listing(await page(av + "/media/" + slugs[0]), slugs[0], a, items);
}
export const mega = (url: string) =>
  /^https:\/\/mega\.nz\/file\/[\w-]{8}#[\w-]{43}$/.test(url);
export function downloads(html: string, episode: number) {
  const area = html.split("downloads:{")[1]?.split("}},uses:")[0] || "";
  const rows: Source[] = [];
  for (const [, lang, group] of area.matchAll(
    /(SUB|ESP|LAT|DUB):\[([^\]]+)\]/g,
  )) {
    for (const [, url] of group.matchAll(/url:"(https:\/\/[^"\\]+)"/g)) {
      if (!mega(url) && !/^https:\/\/[^?]+\.(mp4|webm|mkv)(\?|$)/i.test(url))
        continue;
      rows.push(
        source.parse({
          url,
          episode,
          provider: "AnimeAV1",
          audio: lang === "SUB" ? "ja" : "es",
          sub: lang === "SUB" ? "es" : "und",
        }),
      );
    }
  }
  return rows;
}
export async function resolve(o: Offer, signal?: AbortSignal) {
  if (o.provider !== "AnimeAV1") return source.parse(o);
  const choices = downloads(await page(o.url, signal), o.episode);
  if (!choices.length)
    throw Error("Sin descarga directa autorizada compatible");
  return choices[0];
}
export class Quota extends Error {
  until: number;
  constructor(seconds: number) {
    super("Cuota de MEGA agotada");
    this.until = Date.now() + seconds * 1000;
  }
}
// megajs lee el cuerpo en una promesa sin capturar: al cortar la descarga (cuota agotada, pausa)
// el rechazo termina el proceso. Un Readable usa su rama pipe y además respeta la contrapresión.
const megaApi = new API(false, {
  fetch: async (url: string, init: RequestInit = {}) => {
    if (init.method === "POST") return get(url, init);
    const r = await fetch(url, init);
    if (r.status !== 200) {
      void r.body?.cancel().catch(() => {});
      if (r.status === 509)
        throw new Quota(Number(r.headers.get("x-mega-time-left")) || 3600);
      throw Error("MEGA HTTP " + r.status);
    }
    if (!r.body) throw Error("MEGA no devolvió datos");
    const body = Readable.fromWeb(r.body as any);
    return {
      status: r.status,
      headers: r.headers,
      body: {
        pipe(target: import("node:stream").Duplex) {
          body.on("error", (e) => target.destroy(e));
          return body.pipe(target);
        },
      },
    };
  },
} as any);
export async function megaFile(url: string) {
  const file = File.fromURL(url, { api: megaApi } as any);
  await file.loadAttributes();
  if (!file.size || !file.name?.match(/\.(mp4|mkv|webm|m4v)$/i))
    throw Error("Archivo no compatible");
  return file;
}

// Solo medios de reproducción publicados directamente. Las descargas siguen su flujo independiente.
export async function avStreams(url: string) {
  const html = await page(url);
  const area = html.split("embeds:{")[1]?.split("},downloads:{")[0] || "";
  const variants: import("./jkanime.ts").Variant[] = [];
  for (const [, server, link] of area.matchAll(
    /server:"([^"]+)",url:"(https:\/\/[^"\\]+)"/g,
  )) {
    if (!/\.(mp4|m3u8)(?:\?|$)/i.test(link)) continue;
    variants.push({
      server,
      url: link,
      quality: 0,
      kind: /\.m3u8(?:\?|$)/i.test(link) ? "hls" : "mp4",
    });
  }
  return variants;
}

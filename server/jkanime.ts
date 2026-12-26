// Adaptación GPL-3.0 de ani-cli-mx-core: search_jkanime, jkanime_catalog_open/page,
// jkanime_internal_player_name, extract_jkanime_links y resolve_jkanime_episode.
import { explain, get } from "./net.ts";
import { agent, mega, type Offer } from "./providers.ts";
import {
  named,
  searches,
  numbering,
  episodeKey,
  atEpisode,
  units,
  aired,
  type Index,
} from "../shared/series.ts";
import type { Anime } from "../shared/catalog.ts";
import { setTimeout as delay } from "node:timers/promises";
const origin = "https://jkanime.net";
let blocked = 0;
async function site(
  url: string,
  init: RequestInit = {},
  redirects = 2,
): Promise<Response> {
  if (Date.now() < blocked)
    throw Error("JKAnime HTTP 429 · Espera antes de consultar");
  if (
    !url.startsWith(origin + "/") &&
    !url.startsWith("https://c1.jkplayers.com/d/")
  )
    throw Error("Dominio de catálogo inválido");
  const r = await get(url, {
    ...init,
    headers: { "User-Agent": agent, ...init.headers },
    redirect: "manual",
    signal: AbortSignal.timeout(12000),
  });
  if (r.status === 429)
    blocked =
      Date.now() +
      Math.max(65, Number(r.headers.get("retry-after")) || 0) * 1000;
  if (r.status >= 300 && r.status < 400 && r.headers.has("location")) {
    if (url.startsWith("https://c1.jkplayers.com/d/")) return r;
    const to = new URL(r.headers.get("location")!, url);
    if (redirects && to.origin === origin && !init.method)
      return site(to.href, init, redirects - 1);
  }
  if (!r.ok) throw Error("JKAnime HTTP " + r.status);
  return r;
}
export function slugFor(html: string, a: Anime) {
  const rows = [
    ...html.matchAll(
      /<h5>\s*<a\s+href="https:\/\/jkanime\.net\/([a-z0-9-]+)\/"[^>]*>([^<]+)<\/a>/gi,
    ),
  ].map((m) => ({
    slug: m[1],
    title: m[2].replace(/&amp;/gi, "&").replace(/\s+\(TV\)$/i, ""),
  }));
  const slugs = named(rows, a);
  return slugs.length === 1 ? slugs[0] : undefined;
}
const cache = new Map<
  number,
  { until: number; task: Promise<Record<string, Offer>> }
>();
async function lookup(a: Anime, items: Index) {
  let slug: string | undefined;
  for (const name of searches(a)) {
    const html = await (
      await site(origin + "/buscar?q=" + encodeURIComponent(name))
    ).text();
    slug = slugFor(html, a);
    if (slug) break;
  }
  if (!slug) return {};
  const r = await site(origin + "/" + slug + "/"),
    view = await r.text();
  const id = view.match(/anime_checks\('[^']+',\s*'(\d+)'/)?.[1],
    token = view.match(/name="csrf-token" content="([^"]+)"/)?.[1];
  if (!id || !token) throw Error("JKAnime · Catálogo no reconocido");
  const cookies = new Map<string, string>();
  const remember = (res: Response) => {
    for (const v of res.headers.getSetCookie()) {
      const part = v.split(";")[0];
      cookies.set(part.split("=")[0], part);
    }
  };
  remember(r);
  const numbers = new Set<number>();
  let last = 1;
  for (let page = 1; page <= last; page++) {
    if (page > 1) await delay(1000);
    const res = await site(origin + "/ajax/episodes/" + id + "/" + page, {
      method: "POST",
      headers: {
        Cookie: [...cookies.values()].join("; "),
        "X-Requested-With": "XMLHttpRequest",
      },
      body: new URLSearchParams({ _token: token }),
    });
    remember(res);
    const data = await res.json();
    if (
      !Array.isArray(data.data) ||
      !Number.isSafeInteger(data.last_page) ||
      data.last_page < 1 ||
      data.last_page > 200 ||
      data.current_page !== page
    )
      throw Error("JKAnime · Paginación inválida");
    last = data.last_page;
    for (const row of data.data)
      if (
        Number.isSafeInteger(row.number) &&
        row.number >= 0 &&
        row.number < 100000
      )
        numbers.add(row.number);
  }
  const first = a.id === 19603 ? 0 : 1,
    combined = !!a.episodes && Math.max(...numbers) >= a.episodes + first;
  if (combined) {
    const parts = units(items, a).filter(
      (x) => x.status !== "NOT_YET_RELEASED",
    );
    if (
      parts[0].id !== a.id ||
      parts.some((x) => !x.episodes) ||
      parts.reduce((n, x) => n + x.episodes, 0) !== numbers.size ||
      Math.max(...numbers) !== first + numbers.size - 1
    )
      throw Error("JKAnime · Numeración ambigua");
  }
  const out: Record<string, Offer> = {};
  for (const n of numbers) {
    if (n < first) continue;
    const k = combined
      ? atEpisode(items, a, numbering(a).season, n)
      : episodeKey(a.id, n - first + 1);
    if (k && aired(items[+k.split(":")[0]], +k.split(":")[2]) !== false)
      out[k] = {
        provider: "JKAnime",
        url: origin + "/" + slug + "/" + n + "/",
        episode: n,
      };
  }
  return out;
}
export async function jkCatalog(items: Index, id: number) {
  const offers: Record<string, Offer> = {},
    errors: string[] = [];
  if (!items[id]) throw Error("Ficha inexistente");
  for (const a of units(items, items[id])) {
    if (
      a.status === "NOT_YET_RELEASED" ||
      Object.keys(offers).some((k) => k.startsWith(a.id + ":1:"))
    )
      continue;
    let entry = cache.get(a.id);
    if (!entry || entry.until < Date.now()) {
      entry = { until: Date.now() + 300000, task: lookup(a, items) };
      cache.set(a.id, entry);
    }
    try {
      Object.assign(offers, await entry.task);
    } catch (e: any) {
      cache.delete(a.id);
      errors.push(
        "JKAnime · " + explain(e).message.replace(/^JKAnime(?: · | )/, ""),
      );
    }
  }
  return { offers, errors };
}
export type Variant = {
  url: string;
  server: string;
  quality: number;
  kind: "mp4" | "hls" | "mega";
  // MPV puede abrirlo, pero el navegador no reconoce sus fragmentos como vídeo.
  external?: boolean;
};
function quality(label: string) {
  return Number(label.match(/\b(\d{3,4})p?\b/i)?.[1] || 0);
}
function direct(url: string) {
  try {
    const u = new URL(url);
    return (
      (u.protocol === "https:" ||
        (process.env.MEGU_TEST === "1" &&
          u.hostname === "127.0.0.1" &&
          u.protocol === "http:")) &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}
export async function jkVariants(
  page: string,
  mode: "download" | "stream",
  server = "",
) {
  if (!/^https:\/\/jkanime\.net\/[a-z0-9-]+\/\d+\/$/.test(page))
    throw Error("Ficha de episodio inválida");
  const html = await (await site(page)).text();
  const rows: Variant[] = [];
  function add(url: string, name: string, q: number, hls = false) {
    url = url.replaceAll("&amp;", "&").trim();
    if (!direct(url) || (server && server !== name)) return;
    const kind = mega(url)
      ? "mega"
      : hls || /\.m3u8(?:[?#]|$)/i.test(url)
        ? "hls"
        : "mp4";
    if (
      (kind === "hls" && mode === "download") ||
      (kind === "mega" && mode === "stream") ||
      rows.some((r) => r.url === url)
    )
      return;
    rows.push({ url, server: name, quality: q, kind });
  }
  if (mode === "download") {
    for (const m of html.matchAll(
      /<a\b([^>]*?)href=["']([^"']+)["']([^>]*)>\s*Descargar([^<]*)/gi,
    )) {
      if (/\.mp4(?:[?#]|$)/i.test(m[2]) || mega(m[2]))
        add(m[2], mega(m[2]) ? "Mega" : "Directo", quality(m[4]));
    }
    const raw = html.match(/var servers\s*=\s*(\[[^;]*\]);/)?.[1];
    if (
      raw &&
      html.includes("Enlaces de descarga") &&
      html.includes(".download tr") &&
      /var remote\s*=\s*['"]https:\/\/c1\.jkplayers\.com['"]/.test(html)
    ) {
      for (const x of JSON.parse(raw)) {
        if (
          !/^[a-zA-Z0-9_-]{1,80}$/.test(x.slug) ||
          !["Mega", "Directo"].includes(x.server) ||
          (server && x.server !== server)
        )
          continue;
        const r = await site("https://c1.jkplayers.com/d/" + x.slug + "/");
        const url = r.headers.get("location") || "";
        if (mega(url) || /\.mp4(?:[?#]|$)/i.test(url))
          add(url, x.server, quality(String(x.quality || "")));
      }
    }
  } else {
    const names: Record<string, string> = {
      um: "Desu",
      umv: "Magi",
      jk: "Desuka",
      tengu: "Tengu",
    };
    for (const m of html.matchAll(
      /video\[\d+\]\s*=\s*'<iframe[^']*?src="([^"]+)"/g,
    )) {
      const u = new URL(m[1], origin),
        name = names[u.pathname.split("/")[2]];
      if (
        u.origin !== origin ||
        !u.pathname.startsWith("/jkplayer/") ||
        !name ||
        (server && name !== server)
      )
        continue;
      const view = (await (await site(u.href)).text()).replaceAll("\0", "");
      for (const src of view.matchAll(
        /<source\s+[^>]*?src=["']([^"']+)["']([^>]*)>/gi,
      ))
        add(
          src[1],
          name,
          quality(src[2].match(/(?:label|res)=['"]([^'"]+)/)?.[1] || ""),
          /mpegurl/i.test(src[2]),
        );
      for (const src of view.matchAll(
        /hls\.loadSource\(\s*['"](https?:[^'"]+)['"]/g,
      ))
        add(src[1], name, 0, true);
      for (const src of view.matchAll(
        /\burl:\s*['"](https?:[^'"]+\.mp4(?:\?[^'"]*)?)['"]/g,
      ))
        add(src[1], name, 0);
    }
  }
  return rows;
}
export function pick(rows: Variant[], server = "", q = 0) {
  const v = rows
    .filter((x) => (!server || server === x.server) && (!q || q === x.quality))
    .sort(
      (a, b) =>
        Number(!!a.external) - Number(!!b.external) || b.quality - a.quality,
    )[0];
  if (!v)
    throw Error(
      "Sin fuente compatible para el servidor y calidad seleccionados",
    );
  return v;
}

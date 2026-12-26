// AniList y MEGA simulados. Lo cargan los servidores aislados de las pruebas con --import.
import { existsSync, readFileSync } from "node:fs";
import { File } from "megajs";
if (process.env.MEGU_TEST !== "1") throw Error("Fixture aislada");
const list = JSON.parse(readFileSync("tests/fixtures/catalog.json", "utf8")).map(
  (a) => ({
    ...a,
    idMal: a.id,
  }),
);
const real = globalThis.fetch,
  asked = new Set();
File.prototype.loadAttributes = async function () {
  this.size = 5e7;
  this.name = "video.mp4";
  return this;
};
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  // Las pruebas cortan internet creando este archivo.
  if (existsSync(process.env.MEGU_DATA + "/offline"))
    throw Object.assign(new TypeError("fetch failed"), {
      cause: { code: "ENOTFOUND" },
    });
  if (init.method === "HEAD") return new Response("");
  if (url.startsWith("https://api.aniskip.com/")) {
    const [, mal, ep] = url.match(/skip-times\/(\d+)\/(\d+)/);
    if (mal !== "20" || Number(ep) > 2)
      return Response.json({ found: false, results: [] }, { status: 404 });
    const at = (skipType, startTime, endTime) => ({
      skipType,
      interval: { startTime, endTime },
      episodeLength: 100,
    });
    return Response.json({
      found: true,
      results: [at("op", 3, 20), at("ed", 80, 99)],
    });
  }
  if (url.startsWith("https://graphql.anilist.co")) {
    if (!init.body) return new Response("");
    const { query, variables } = JSON.parse(init.body),
      { ids, q } = variables,
      field = query.includes("idMal_in") ? "idMal" : "id";
    const airing = list.map((a) => ({ ...a, status: "RELEASING" }));
    if (query.includes("$season:"))
      return Response.json({ data: { Page: { media: airing.slice(0, 4) } } });
    if (query.includes("$genres") || !(ids || "q" in variables))
      if (!query.includes("airingSchedules"))
        return Response.json({
          data: {
            Page: {
              pageInfo: { hasNextPage: false },
              media: list
                .filter((a) =>
                  (variables.genres || []).every((g) => a.genres.includes(g)),
                )
                .map((a) => ({ ...a, id: a.id + 5e6 })),
            },
          },
        });
    if (query.includes("airingSchedules"))
      return Response.json({
        data: {
          Page: {
            pageInfo: { hasNextPage: false },
            airingSchedules: airing.slice(4, 7).map((media, i) => ({
              episode: 3,
              airingAt: variables.from + 1 + i,
              media: {
                ...media,
                isAdult: i === 1,
                popularity: i === 2 ? 5 : 5e4,
              },
            })),
          },
        },
      });
    // Las pruebas estrenan un capítulo más creando este archivo.
    const more = existsSync(process.env.MEGU_DATA + "/estreno") ? 1 : 0;
    const media = ids.length
      ? list
          .filter((a) => ids.includes(a[field]))
          .map((a) => ({ ...a, episodes: a.episodes + more }))
      : list.filter((a) =>
          a.title.romaji.toLowerCase().includes(q.toLowerCase()),
        );
    return Response.json({ data: { Page: { media } } });
  }
  if (url.startsWith("https://g.api.mega.co.nz/")) {
    const id = JSON.parse(init.body)[0].p;
    return Response.json([{ g: "http://mega.test/" + id, s: 5e7 }]);
  }
  if (url.startsWith("http://mega.test/")) {
    const body = new ReadableStream({
      async pull(c) {
        await new Promise((ok) => setTimeout(ok, 20));
        if (init.signal?.aborted) c.error(init.signal.reason);
        else c.enqueue(new Uint8Array(65536));
      },
    });
    return url.includes("/quota")
      ? new Response(body, {
          status: 509,
          headers: { "x-mega-time-left": "120" },
        })
      : new Response(body);
  }
  if (url.startsWith("https://s4.anilist.co/"))
    return process.env.MEGU_SEASON
      ? new Response("", { status: 404 })
      : new Response(readFileSync("tests/portada.png"), {
          headers: { "Content-Type": "image/png" },
        });
  // Portadas: un catálogo de dos, una de ellas cortada la primera vez.
  if (url.includes("libretro-thumbnails")) {
    if (url.startsWith("https://api.github.com/"))
      return Response.json({
        tree: url.endsWith("Named_Boxarts")
          ? [
              "Kirby Super Star (USA)",
              "Final Fantasy - Mystic Quest (USA)",
            ].map((n) => ({ path: n + ".png" }))
          : [],
      });
    const png = readFileSync("tests/portada.png"),
      first = !asked.has(url);
    asked.add(url);
    return new Response(first ? png.subarray(0, 60) : png);
  }
  if (url.includes("libretro-database"))
    return new Response(
      'game (\n\tcomment "Kirby Super Star (USA)"\n\treleaseyear "1996"\n)',
    );
  if (/jkanime\.net|animeav1\.com/.test(url))
    return new Response("", { status: 503 });
  return real(input, init);
};

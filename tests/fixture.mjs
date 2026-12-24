// AniList y MEGA simulados. Lo cargan los servidores aislados de las pruebas con --import.
import { readFileSync } from "node:fs";
import { File } from "megajs";
if (process.env.MEGU_TEST !== "1") throw Error("Fixture aislada");
const list = JSON.parse(readFileSync("data/discover.json", "utf8")).map(
  (a) => ({
    ...a,
    idMal: a.id,
  }),
);
const real = globalThis.fetch;
File.prototype.loadAttributes = async function () {
  this.size = 5e7;
  this.name = "video.mp4";
  return this;
};
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url.startsWith("https://graphql.anilist.co")) {
    const { query, variables } = JSON.parse(init.body),
      { ids, q } = variables,
      field = query.includes("idMal_in") ? "idMal" : "id";
    const airing = list.map((a) => ({ ...a, status: "RELEASING" }));
    if (query.includes("seasonYear"))
      return Response.json({ data: { Page: { media: airing.slice(0, 4) } } });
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
    const media = ids.length
      ? list.filter((a) => ids.includes(a[field]))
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
  if (process.env.MEGU_SEASON && url.startsWith("https://s4.anilist.co/"))
    return new Response("", { status: 404 });
  if (/jkanime\.net|animeav1\.com/.test(url))
    return new Response("", { status: 503 });
  return real(input, init);
};

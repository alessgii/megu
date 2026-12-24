// Only loaded by streaming.test.ts. Catalog/players are simulated, video bytes use HTTP.
const cdn = process.env.MEGU_FIXTURE;
if (process.env.MEGU_TEST !== "1" || !cdn?.startsWith("http://127.0.0.1:"))
  throw Error("Fixture aislada");
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  if (url.hostname !== "jkanime.net") return new Response("", { status: 503 });
  const p = url.pathname;
  if (p === "/buscar")
    return Response.redirect("https://jkanime.net/buscar/One-Punch-Man");
  if (p.startsWith("/buscar/"))
    return new Response(
      '<h5><a href="https://jkanime.net/opm-2/">One Punch Man 2nd Season</a></h5><h5><a href="https://jkanime.net/opm/">One Punch Man</a></h5>',
    );
  if (p === "/opm/")
    return new Response(
      `<meta name="csrf-token" content="test">anime_checks('opm', '50',`,
      { headers: { "Set-Cookie": "sid=test" } },
    );
  if (p.startsWith("/ajax/episodes/50/")) {
    if (
      init.headers.Cookie !== "sid=test" ||
      String(init.body) !== "_token=test"
    )
      return new Response("", { status: 403 });
    const current_page = Number(p.split("/").at(-1));
    return Response.json({
      current_page,
      last_page: 2,
      data: Array.from({ length: 6 }, (_, i) => ({
        number: (current_page - 1) * 6 + i + 1,
      })),
    });
  }
  if (/^\/opm\/\d+\/$/.test(p)) {
    const n = Number(p.split("/")[2]);
    // El segundo capítulo tiene un servidor disfrazado de imagen, otro roto y uno bueno.
    return new Response(`${n === 2 ? `video[2] = '<iframe src="/jkplayer/jk?e=2"></iframe>'` : ""}
video[0] = '<iframe src="/jkplayer/um?e=${n}"></iframe>'
video[1] = '<iframe src="/jkplayer/umv?e=${n}"></iframe>'
<a href="${cdn}/dl-${n}.mp4">Descargar 180p</a>`);
  }
  if (p === "/jkplayer/um")
    return new Response(
      `<source src='${cdn}/movie.mp4' type="video/mp4" label="180p">`,
    );
  if (p === "/jkplayer/jk")
    return new Response(
      `<source src='${cdn}/masked.m3u8' type="application/x-mpegURL">`,
    );
  if (p === "/jkplayer/umv" && url.searchParams.get("e") === "2")
    return new Response(
      `<source src='${cdn}/broken.mp4' type="video/mp4" label="720p">`,
    );
  if (p === "/jkplayer/umv")
    return new Response(
      `<source src='${cdn}/master.m3u8' type="application/x-mpegURL">`,
    );
  return new Response("", { status: 404 });
};

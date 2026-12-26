import type { FastifyInstance } from "fastify";
import { request } from "./download.ts";
import type { Variant } from "./jkanime.ts";
type Resource = { url: string; list: boolean };
type Session = {
  key: string;
  expires: number;
  resources: Resource[];
  paths: Map<string, string>;
  quality: number;
};
const sessions = new Map<string, Session>();
const ttl = 2 * 3600 * 1000;
setInterval(() => {
  for (const [id, s] of sessions)
    if (s.expires < Date.now()) sessions.delete(id);
}, 60000).unref();
async function playlist(url: string, signal: AbortSignal) {
  const r = await request(url, 0, signal);
  if (r.statusCode !== 200) {
    r.destroy();
    throw Error("HLS HTTP " + r.statusCode);
  }
  let body = "";
  r.setEncoding("utf8");
  for await (const chunk of r) {
    body += chunk;
    if (body.length > 2e6) throw Error("Manifiesto demasiado grande");
  }
  if (
    !body.trimStart().startsWith("#EXTM3U") ||
    /#EXT-X-(?:SESSION-)?KEY:(?!METHOD=NONE)|#EXT-X-CONTENT-STEERING/i.test(
      body,
    )
  )
    throw Error("HLS protegido o no compatible");
  return body.trim().split(/\r?\n/);
}
function height(line: string) {
  return Number(line.match(/RESOLUTION=\d+x(\d+)/i)?.[1] || 0);
}
// Algunos servidores entregan imágenes donde debería ir el vídeo. Se mira el primer fragmento.
async function watchable(url: string, lines: string[], signal: AbortSignal) {
  const first = (list: string[], from: string) => {
    const line = list.find((l) => l.trim() && !l.startsWith("#"));
    return line && new URL(line.trim(), from).href;
  };
  let part = first(lines, url);
  if (part && lines.some((l) => l.startsWith("#EXT-X-STREAM-INF:")))
    part = first(await playlist(part, signal), part);
  if (!part) return false;
  const r = await request(part, 0, signal, undefined, "bytes=0-15");
  try {
    if (![200, 206].includes(r.statusCode || 0))
      throw Error("HLS HTTP " + r.statusCode);
    for await (const chunk of r)
      // PNG, JPEG, GIF, WebP o una página.
      return !/^(?:89504e47|ffd8ff|47494638|52494646|3c)/.test(
        (chunk as Buffer).subarray(0, 4).toString("hex"),
      );
    return false;
  } finally {
    r.destroy();
  }
}
export async function expand(rows: Variant[]) {
  const errors: string[] = [];
  const result = (
    await Promise.all(
      rows.map(async (v) => {
        if (v.kind !== "hls") return [v];
        try {
          const signal = AbortSignal.timeout(12000),
            lines = await playlist(v.url, signal);
          const one = (await watchable(v.url, lines, signal))
            ? v
            : { ...v, external: true };
          const heights = new Set(
            lines.filter((l) => l.startsWith("#EXT-X-STREAM-INF:")).map(height),
          );
          return [
            one,
            ...[...heights]
              .filter((q) => q > 0 && q !== v.quality)
              .map((quality) => ({ ...one, quality })),
          ];
        } catch (e: any) {
          errors.push(e.message);
          return [];
        }
      }),
    )
  ).flat();
  if (!result.length && errors.length) throw Error(errors.join(" · "));
  return result;
}
function add(s: Session, token: string, url: string, list: boolean) {
  const u = new URL(url);
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
    throw Error("URL de medio inválida");
  const key = String(list) + u.href;
  let path = s.paths.get(key);
  if (path) return path;
  if (s.resources.length >= 20000) throw Error("Demasiados segmentos");
  const ext = list
    ? "m3u8"
    : u.pathname.match(/\.(mp4|ts|m4s|aac|vtt|webm|m4a)$/i)?.[1] || "mp4";
  path = "/media/" + token + "/" + s.resources.length + "." + ext;
  s.resources.push({ url: u.href, list });
  s.paths.set(key, path);
  return path;
}
export function session(key: string, v: Variant) {
  if (v.kind === "mega") throw Error("Fuente solo para descarga");
  const token = crypto.randomUUID();
  const s: Session = {
    key,
    expires: Date.now() + ttl,
    resources: [],
    paths: new Map(),
    quality: v.quality,
  };
  if (sessions.size >= 128) throw Error("Demasiadas sesiones de vídeo");
  sessions.set(token, s);
  return {
    path: add(s, token, v.url, v.kind === "hls"),
    hls: v.kind === "hls",
  };
}
export function mpvPath(key: string, path: string) {
  const m = path.match(/^\/media\/([a-f0-9-]+)\/0\.(?:mp4|m3u8|webm)$/);
  if (!m || sessions.get(m[1])?.key !== key) throw Error("Sesión inválida");
  return path;
}
export function gateway(app: FastifyInstance) {
  app.get("/media/:token/:file", async (req, res) => {
    const { token, file } = req.params as { token: string; file: string };
    const s = sessions.get(token),
      r = s?.resources[Number(file.split(".")[0])];
    if (!s || !r || s.expires < Date.now()) return res.code(410).send();
    s.expires = Date.now() + ttl;
    const c = new AbortController();
    res.raw.on("close", () => c.abort());
    res.header("Cache-Control", "no-store");
    if (r.list) {
      const lines = await playlist(r.url, c.signal);
      const output: string[] = [];
      let stream = false,
        drop = false;
      for (const raw of lines) {
        let line = raw.trim();
        if (!line) continue;
        if (line.startsWith("#EXT-X-STREAM-INF:")) {
          stream = true;
          drop = !!s.quality && !!height(line) && height(line) !== s.quality;
          if (drop) continue;
        } else if (!line.startsWith("#")) {
          if (drop) {
            drop = false;
            stream = false;
            continue;
          }
          line = add(
            s,
            token,
            new URL(line, r.url).href,
            stream || /\.m3u8(\?|$)/i.test(line),
          );
          stream = false;
        } else if (/URI\s*=/i.test(line)) {
          if (!/^#EXT-X-(MEDIA|MAP|I-FRAME-STREAM-INF):/.test(line)) continue;
          const child = !line.startsWith("#EXT-X-MAP:");
          line = line.replace(
            /\bURI="([^"]+)"/g,
            (_, uri) =>
              'URI="' + add(s, token, new URL(uri, r.url).href, child) + '"',
          );
          if (/URI\s*=\s*(?!"\/media\/)/i.test(line))
            throw Error("Referencia HLS inválida");
        }
        output.push(line);
      }
      return res
        .type("application/vnd.apple.mpegurl")
        .send(output.join("\n") + "\n");
    }
    const range = req.headers.range;
    if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
      return res.code(416).send();
    const upstream = await request(r.url, 0, c.signal, undefined, range);
    const code = upstream.statusCode || 502;
    if (![200, 206].includes(code)) {
      upstream.destroy();
      return res.code(code >= 400 ? code : 502).send();
    }
    const mime = upstream.headers["content-type"]?.split(";")[0] || "";
    if (/html|javascript|mpegurl|xml|json/i.test(mime)) {
      upstream.destroy();
      return res.code(415).send();
    }
    for (const h of ["content-length", "content-range", "accept-ranges"])
      if (upstream.headers[h]) res.header(h, upstream.headers[h]!);
    return res
      .code(code)
      .type(
        /^(video|audio)\/|^text\/vtt$/.test(mime)
          ? mime
          : "application/octet-stream",
      )
      .send(upstream);
  });
}

import Fastify, { type FastifyInstance } from "fastify";
import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { addresses } from "./net.ts";
import type { playlist, Sleep } from "./queue.ts";
import { html, script } from "./remote-page.ts";
import { z } from "zod";
import { key } from "../shared/model.ts";
import { mobilePlayback } from "./routes/mobile-playback.ts";

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("play"), key }),
  z.object({ action: z.literal("marathon"), id: z.int().positive() }),
  z.object({
    action: z.literal("sleep"),
    value: z.union([z.enum(["off", "episode"]), z.int().min(1).max(600)]),
  }),
  z.object({ action: z.literal("seek"), value: z.number().min(0).max(1) }),
  z.object({ action: z.literal("volume"), value: z.number().min(0).max(1) }),
  z.object({
    action: z.enum([
      "toggle",
      "back",
      "forward",
      "up",
      "down",
      "next",
      "skip",
      "mute",
      "fullscreen",
      "close",
    ]),
  }),
]);

type Episode = { key: string; title: string; episode: string; local: boolean };
const videoStatus = z.object({
  key,
  pos: z.number().nonnegative(),
  duration: z.number().nonnegative(),
  volume: z.number().min(0).max(1),
  paused: z.boolean(),
  muted: z.boolean().default(false),
  // Texto del botón que ofrece la pantalla: «Saltar opening», por ejemplo.
  skip: z.string().max(40).nullable().default(null),
});
type Screen = {
  library: () => Episode[];
  explore: (query: string) => Promise<Episode[]>;
  resume: () => Episode[];
  marathon: (id: number) => string[];
  identify: (key: string) => Episode | undefined;
  art: string;
  mobile: Parameters<typeof mobilePlayback>[1];
  queue: ReturnType<typeof playlist>;
  online: () => boolean;
  sleep: () => Sleep;
  setSleep: (value: unknown) => void;
};
const current = () =>
  addresses()
    .filter((a) => a.family === "IPv4")
    .map((a) => a.address);
// La dirección escrita tiene preferencia. Si ya no existe se usa la de la red local actual.
export function chooseHost(host: string, addresses: string[]) {
  if (host === "0.0.0.0" || host.startsWith("127.") || addresses.includes(host))
    return host;
  return addresses.find((a) =>
    /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a),
  );
}
export async function remote(app: FastifyInstance, screen: Screen) {
  const { library, explore, identify, queue } = screen;
  if (!process.env.MEGU_REMOTE_HOST) {
    app.get("/remote-poll", async () => ({ enabled: false }));
    app.post("/remote-info", async () => ({
      urls: [],
      error:
        "El control remoto está desactivado. Escribe la IP de esta computadora en data/remote-host y reinicia MEGU.",
    }));
    return;
  }
  const host = process.env.MEGU_REMOTE_HOST;
  const port = z.coerce
    .number()
    .int()
    .min(1024)
    .max(65535)
    .parse(process.env.MEGU_REMOTE_PORT || 8080);
  let bound: string | undefined;
  const urls = () =>
    (host === "0.0.0.0" ? current() : bound ? [bound] : []).map(
      (ip) => "http://" + ip + ":" + port,
    );
  let lastScreen = 0;
  let pending: z.infer<typeof command>[] = [];
  let now: z.infer<typeof videoStatus> | null = null;
  let loading: string | null = null,
    failure = "",
    listening = false,
    problem = "Iniciando el control remoto…";
  const listed = () => queue.q.keys.flatMap((k) => identify(k) || []);
  app.post("/remote-screen", async (req) => {
    const report = z
      .object({
        video: videoStatus.nullable(),
        loading: key.nullable().default(null),
        error: z.string().max(500).default(""),
      })
      .parse(req.body);
    now = report.video;
    loading = report.loading;
    failure = report.error;
    return { ok: true };
  });
  app.post("/remote-info", async () =>
    listening ? { urls: urls() } : { urls: [], error: problem },
  );
  app.get("/remote-poll", async (_, reply) => {
    lastScreen = Date.now();
    const batch = pending;
    pending = [];
    return reply.header("Cache-Control", "no-store").send(batch);
  });

  const lan = Fastify({ bodyLimit: 4096 });
  lan.addHook("onRequest", async (req, res) => {
    res
      .header("Cache-Control", "no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; media-src 'self'; frame-ancestors 'none'",
      );
    if (
      !urls().includes("http://" + req.headers.host) ||
      (req.method === "POST" &&
        (req.headers.origin !== "http://" + req.headers.host ||
          req.headers["content-type"] !== "application/json"))
    )
      return res.code(403).send();
  });
  lan.get("/", async (_, res) => res.type("text/html").send(html));
  lan.get("/remote.js", async (_, res) =>
    res.type("application/javascript").send(script),
  );
  lan.get("/:kind/:id", async (req, res) => {
    const kind = z
      .enum(["cover", "wide"])
      .parse((req.params as { kind: string }).kind);
    const id = z
      .string()
      .regex(/^\d{1,10}$/)
      .parse((req.params as { id: string }).id);
    const file = [kind, "cover"]
      .map((name) => path.join(screen.art, id + name + ".jpg"))
      .find((name) => existsSync(name));
    if (!file) return res.code(404).send();
    return res.type("image/jpeg").send(createReadStream(file));
  });
  for (const subset of ["latin", "latin-ext"]) {
    lan.get("/manrope-" + subset + ".woff2", async (_, reply) =>
      reply
        .type("font/woff2")
        .send(
          createReadStream(
            new URL(
              "../node_modules/@fontsource-variable/manrope/files/manrope-" +
                subset +
                "-wght-normal.woff2",
              import.meta.url,
            ),
          ),
        ),
    );
  }
  lan.get("/status", async () => {
    const connected = Date.now() - lastScreen <= 4000;
    return {
      connected,
      online: screen.online(),
      queue: listed(),
      marathon: queue.q.marathon,
      sleep: screen.sleep(),
      loading: connected && loading ? identify(loading) || null : null,
      error: connected ? failure : "",
      video: connected && now ? { ...now, episode: identify(now.key) } : null,
    };
  });
  lan.get("/explore", async (req) => {
    const query = z
      .string()
      .trim()
      .min(1)
      .max(100)
      .parse((req.query as { q: string }).q);
    try {
      return { online: true, files: await explore(query) };
    } catch {
      return {
        online: false,
        files: library().filter((row) =>
          row.title.toLowerCase().includes(query.toLowerCase()),
        ),
      };
    }
  });
  lan.post("/queue", async (req, reply) => {
    const order = z
      .object({
        action: z.enum(["add", "remove", "up", "first", "clear"]),
        key: key.optional(),
      })
      .parse(req.body);
    if (order.action === "add") {
      if (!order.key || !identify(order.key))
        return reply.code(404).send({ error: "Capítulo no disponible" });
      queue.apply({ action: "add", keys: [order.key] });
    } else queue.apply(order);
    return { ok: true };
  });
  lan.get("/home", async () => ({ resume: screen.resume() }));
  lan.get("/library", async () => ({ files: library() }));
  lan.post("/command", async (req, res) => {
    const parsed = command.safeParse(req.body);
    if (!parsed.success) return res.code(400).send({ error: "Orden inválida" });
    const value = parsed.data;
    if (value.action === "sleep") {
      screen.setSleep(value.value);
      return { ok: true };
    }
    if (Date.now() - lastScreen > 4000)
      return res
        .code(409)
        .send({ error: "Abre MEGU en la computadora para poder controlarlo" });
    if (value.action === "play" && !identify(value.key))
      return res.code(404).send({ error: "Episodio no disponible" });
    if (pending.length >= 20)
      return res
        .code(429)
        .send({ error: "Espera a que responda el reproductor" });
    if (value.action === "marathon") {
      const [first, ...rest] = screen.marathon(value.id);
      if (!first)
        return res
          .code(404)
          .send({ error: "No hay capítulos disponibles para el maratón" });
      queue.apply({ action: "set", keys: rest, marathon: true });
      pending.push({ action: "play", key: first });
      return { ok: true };
    }
    if (value.action === "next") {
      const next = queue.apply({ action: "next" }).key;
      if (next) {
        pending.push({ action: "play", key: next });
        return { ok: true };
      }
    }
    if (value.action === "play")
      queue.apply({ action: "playing", key: value.key });
    pending.push(value);
    return { ok: true };
  });
  await mobilePlayback(lan, screen.mobile);
  await lan.ready();
  function report(text: string) {
    if (text !== problem) console.error("Control remoto ·", text);
    problem = text;
  }
  function listen(address: string) {
    const failed = (error: NodeJS.ErrnoException) => {
        lan.server.off("listening", ready);
        report(
          error.code === "EADDRINUSE"
            ? "El puerto " + port + " está ocupado por otro programa."
            : "No se pudo iniciar el control remoto (" + error.code + ").",
        );
      },
      ready = () => {
        lan.server.off("error", failed);
        bound = address;
        listening = true;
        problem = "";
      };
    lan.server.once("error", failed);
    lan.server.once("listening", ready);
    lan.server.listen({ host: address, port });
  }
  // El router puede cambiar la dirección, y la red aparecer después que MEGU.
  function check() {
    const address = chooseHost(host, current());
    if (listening && address === bound) return;
    if (listening) {
      listening = false;
      bound = undefined;
      lan.server.close();
      lan.server.closeAllConnections();
    }
    if (address) listen(address);
    else
      report(
        current().length
          ? "Esta red no es una red local. Conéctate a un Wi-Fi o router para usar el control remoto."
          : "Esta computadora no está conectada a ninguna red.",
      );
  }
  return () => {
    check();
    setInterval(check, process.env.MEGU_TEST === "1" ? 300 : 15000).unref();
  };
}

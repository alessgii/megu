import { randomUUID } from "node:crypto";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import statics from "@fastify/static";
import { z } from "zod";
import { key } from "../../shared/model.ts";

type Playback = {
  file: () => Promise<string>;
  position: number;
  save: (value: { pos: number; seen: boolean }) => Promise<unknown>;
};

export async function mobilePlayback(
  app: FastifyInstance,
  start: (key: string) => Promise<Playback | undefined>,
) {
  await app.register(statics, { serve: false });
  const sessions = new Map<string, Playback & { expires: number }>();
  const lifetime = 2 * 3600 * 1000;

  app.post("/mobile/session", async (req, reply) => {
    const { key: episode } = z.object({ key }).parse(req.body);
    const playback = await start(episode);
    if (!playback)
      return reply.code(404).send({ error: "El capítulo no está descargado" });

    for (const [token, session] of sessions)
      if (session.expires <= Date.now()) sessions.delete(token);
    if (sessions.size >= 128) {
      const oldest = sessions.keys().next();
      if (!oldest.done) sessions.delete(oldest.value);
    }
    const token = randomUUID();
    sessions.set(token, { ...playback, expires: Date.now() + lifetime });
    return {
      token,
      position: playback.position,
      url: "/mobile/video/" + token,
    };
  });

  function find(token: string) {
    const session = sessions.get(token);
    if (!session || session.expires <= Date.now()) return;
    return session;
  }

  app.get("/mobile/video/:token", async (req, reply) => {
    const { token } = req.params as { token: string };
    const session = find(token);
    if (!session) return reply.code(404).send();
    const file = await session.file().catch(() => undefined);
    if (!file) return reply.code(404).send();
    return reply
      .header("Cross-Origin-Resource-Policy", "same-origin")
      .sendFile(path.basename(file), path.dirname(file), {
        cacheControl: false,
      });
  });

  app.post("/mobile/progress", async (req, reply) => {
    const { token, pos, seen } = z
      .object({
        token: z.uuid(),
        pos: z.number().min(0).max(1e6),
        seen: z.boolean(),
      })
      .parse(req.body);
    const session = find(token);
    if (!session)
      return reply.code(404).send({ error: "Vuelve a abrir el capítulo" });
    await session.save({ pos, seen });
    return { ok: true };
  });
}

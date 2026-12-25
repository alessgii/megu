// Lo que Megu guarda en el navegador (ajustes del arcade, recientes y partidas a medias) también
// vive en data/, un archivo por navegador: así una copia de data/ se lo lleva todo.
import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const shape = z.object({
  id: z.uuid(),
  data: z.record(
    z.string().regex(/^(arcade-|megu-)/),
    z.string().max(2_000_000),
  ),
});
export function browserData(app: FastifyInstance, data: string) {
  const dir = path.resolve(data, "navegador");
  // El del navegador que se usó por última vez.
  app.get("/navegador", async (_, res) => {
    res.header("cache-control", "no-store");
    const files = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
      .filter((f) => f.endsWith(".json"))
      .map((f) => path.join(dir, f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    for (const file of files)
      try {
        return shape.parse(JSON.parse(fs.readFileSync(file, "utf8"))).data;
      } catch {}
    return {};
  });
  app.put("/navegador", async (req) => {
    const saved = shape.parse(req.body),
      file = path.join(dir, saved.id + ".json");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + ".tmp", JSON.stringify(saved));
    fs.renameSync(file + ".tmp", file);
    return { ok: true };
  });
}

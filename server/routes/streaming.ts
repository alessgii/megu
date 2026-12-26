import fs from "node:fs";
import { z } from "zod";
import type { Anime } from "../../shared/catalog.ts";
import { jkCatalog, jkVariants, pick, type Variant } from "../jkanime.ts";
import { key } from "../../shared/model.ts";
import { avStreams, type Offer } from "../providers.ts";
import { expand, session } from "../streaming.ts";

export function streamResolver(
  items: Record<number, Anime>,
  files: Record<string, string>,
  availability: (
    id: number,
  ) => Promise<{ offers: Record<string, Offer>; errors: string[] }>,
) {
  const playable = new Map<string, { until: number; rows: Variant[] }>();
  setInterval(() => {
    for (const [url, v] of playable)
      if (v.until < Date.now()) playable.delete(url);
  }, 60000).unref();

  return async (op: "variants" | "stream", b: Record<string, unknown>) => {
    const k = key.parse(b.key),
      id = +k.split(":")[0];
    if (files[k] && fs.existsSync(files[k]))
      return { local: true, path: "/play/" + k, hls: false };
    const mode =
      op === "stream" ? "stream" : z.enum(["stream", "download"]).parse(b.mode);
    const jk = b.provider === "JKAnime";
    const { offers, errors } = jk
      ? await jkCatalog(items, id)
      : await availability(id);
    const offer = offers[k];
    if (!offer)
      throw Error(
        errors.join(" · ") || "Episodio no disponible en este proveedor",
      );
    const cached = playable.get(offer.url);
    let rows: Variant[] = [];
    if (op === "stream" && cached && cached.until > Date.now())
      rows = cached.rows;
    else {
      if (jk) rows = await jkVariants(offer.url, mode);
      else if (offer.provider === "AnimeAV1") rows = await avStreams(offer.url);
      else if (mode === "stream")
        rows = [
          { server: offer.provider, url: offer.url, kind: "mp4", quality: 0 },
        ];
      if (mode === "stream") {
        rows = (await expand(rows)).sort(
          (a, b) => Number(!!a.external) - Number(!!b.external),
        );
        if (rows.length && op === "variants")
          playable.set(offer.url, { rows, until: Date.now() + 45000 });
      }
    }
    if (op === "stream") playable.delete(offer.url);
    if (!rows.length)
      throw Error(
        mode === "stream"
          ? "No se publicó un vídeo MP4 o HLS compatible"
          : "Sin descargas autorizadas compatibles",
      );
    if (op === "variants")
      return {
        rows: rows.map(({ server, quality, kind, external }) => ({
          server,
          quality,
          kind,
          external,
        })),
      };
    // Servidores que ya fallaron en el reproductor.
    const avoid = z
      .array(z.string().max(80))
      .max(20)
      .parse(b.avoid || []);
    rows = rows.filter((x) => !avoid.includes(x.server));
    const requested = z
      .string()
      .max(80)
      .parse(b.server || "");
    const quality = z
      .int()
      .min(0)
      .max(16000)
      .parse(b.quality ?? 0);
    const v =
      // Sin un servidor elegido, lo que solo abre MPV queda para el final.
      (requested || rows.every((x) => x.external)
        ? rows
        : rows.filter((x) => !x.external)
      )
        .filter((x) => !b.kind || x.kind === b.kind)
        .find(
          (x) =>
            (!requested || x.server === requested) && x.quality === quality,
        ) || pick(rows, requested, quality);
    return { ...session(k, v), server: v.server, external: !!v.external };
  };
}

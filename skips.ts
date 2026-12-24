import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { get } from "./net.ts";

export type Skip = {
  type: "op" | "ed" | "recap";
  start: number;
  end: number;
  // Duración del vídeo con el que se midió: otra edición puede ir desfasada.
  length: number;
};
const kinds: Record<string, Skip["type"]> = {
  op: "op",
  "mixed-op": "op",
  ed: "ed",
  "mixed-ed": "ed",
  recap: "recap",
};
const seconds = z.number().min(0).max(1e5);
const answer = z.object({
  results: z
    .array(
      z.object({
        interval: z.object({ startTime: seconds, endTime: seconds }),
        skipType: z.string(),
        episodeLength: seconds,
      }),
    )
    .default([]),
});
const valid = (s: Skip) => s.end - s.start >= 5 && s.end - s.start < 400;
// AniSkip: tiempos marcados por la comunidad, por identificador de MyAnimeList.
export async function aniskip(mal: number, ep: number): Promise<Skip[]> {
  const types = Object.keys(kinds)
    .map((t) => "types=" + t)
    .join("&");
  const r = await get(
    "https://api.aniskip.com/v2/skip-times/" +
      mal +
      "/" +
      ep +
      "?" +
      types +
      "&episodeLength=0",
    { signal: AbortSignal.timeout(12000) },
  );
  if (r.status === 404) return [];
  if (!r.ok) throw Error("AniSkip HTTP " + r.status);
  return answer
    .parse(await r.json())
    .results.flatMap(({ interval, skipType, episodeLength }) =>
      kinds[skipType]
        ? [
            {
              type: kinds[skipType],
              start: interval.startTime,
              end: interval.endTime,
              length: episodeLength,
            },
          ]
        : [],
    )
    .filter(valid);
}
const names: [RegExp, Skip["type"]][] = [
  [/^(op|opening|intro)\b(?!duction)/i, "op"],
  [/^(ed|ending|outro|credits|créditos)\b/i, "ed"],
  [/^(recap|resumen|previously)\b/i, "recap"],
];
// Algunos archivos traen capítulos con nombre: son exactos para esa edición.
export async function chapters(file: string): Promise<Skip[]> {
  const { stdout } = await promisify(execFile)(
    "ffprobe",
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
      "-format_whitelist",
      "mov,matroska,webm,avi",
      "-show_chapters",
      "-show_entries",
      "format=duration",
      "-of",
      "json",
      file,
    ],
    { timeout: 15000 },
  );
  const { chapters = [], format } = JSON.parse(stdout);
  return chapters
    .flatMap((c: any) => {
      const type = names.find(([test]) => test.test(c.tags?.title || ""))?.[1];
      return type
        ? [
            {
              type,
              start: Number(c.start_time),
              end: Number(c.end_time),
              length: Number(format?.duration) || 0,
            },
          ]
        : [];
    })
    .filter(valid);
}

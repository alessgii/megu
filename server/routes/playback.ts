import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import f from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { key, today, type Profile } from "../../shared/model.ts";
import { complete } from "../../shared/series.ts";
import { mpvPath } from "../streaming.ts";
import type { open } from "../store.ts";

const run = promisify(execFile);
export const video = /\.(mp4|m4v|webm|mkv|avi|mov)$/i;
export const safe = [
  "-protocol_whitelist",
  "file",
  "-format_whitelist",
  "mov,matroska,webm,avi",
];

export function playback(
  app: FastifyInstance,
  {
    data,
    files,
    port,
    owners,
    profiles,
    activeOwner,
    advance,
  }: {
    data: string;
    files: Record<string, string>;
    port: number;
    owners: number[];
    profiles: Profile[];
    activeOwner: () => number;
    advance: ReturnType<typeof open>["advance"];
  },
) {
  async function local(k: string) {
    const file = files[k];
    if (!file || !video.test(file) || (await f.realpath(file)) !== file)
      throw Error("Archivo no disponible");
    return file;
  }
  // Cada copia pesa casi lo mismo que el episodio: se conservan las usadas más recientemente.
  const audioLimit = Number(process.env.MEGU_AUDIO_LIMIT) || 5e9,
    converting = new Map<string, Promise<void>>();
  async function trimAudio(dir: string, keep: string) {
    const list = await Promise.all(
      (await f.readdir(dir)).map(async (name) => {
        const stat = await f.stat(path.join(dir, name)).catch(() => undefined);
        return { name, size: stat?.size || 0, at: stat?.mtimeMs || 0 };
      }),
    );
    let total = 0;
    for (const x of list.sort((a, b) => b.at - a.at)) {
      total += x.size;
      const busy =
        x.name === keep ||
        [...converting.keys()].some((k) => x.name.startsWith(k));
      if (total > audioLimit && !busy)
        await f.unlink(path.join(dir, x.name)).catch(() => {});
    }
  }
  app.get("/audio/:key/:index", async (req, res) => {
    const p = req.params as any,
      file = await local(key.parse(p.key));
    const index = z.coerce.number().int().nonnegative().parse(p.index);
    const stat = await f.stat(file);
    const dir = path.resolve(data, "audio");
    await f.mkdir(dir, { recursive: true });
    const name =
        p.key + "-" + stat.ino + "-" + stat.mtimeMs + "-" + index + ".mp4",
      cached = path.join(dir, name);
    if (!fs.existsSync(cached)) {
      // El navegador puede pedir el mismo audio varias veces mientras se prepara.
      let task = converting.get(name);
      if (!task) {
        task = (async () => {
          const tmp = cached + crypto.randomUUID() + ".mp4";
          const { stdout: codec } = await run("ffprobe", [
            "-v",
            "error",
            ...safe,
            "-select_streams",
            String(index),
            "-show_entries",
            "stream=codec_name",
            "-of",
            "csv=p=0",
            file,
          ]);
          try {
            await run("ffmpeg", [
              "-nostdin",
              "-v",
              "error",
              ...safe,
              "-i",
              file,
              "-map",
              "0:v:0",
              "-map",
              "0:" + index,
              "-c:v",
              "copy",
              "-c:a",
              // Si el navegador ya lo entiende se copia: segundos en vez de medio minuto.
              /^aac\b/.test(codec) ? "copy" : "aac",
              tmp,
            ]);
            await f.rename(tmp, cached);
          } finally {
            await f.unlink(tmp).catch(() => {});
          }
        })().finally(() => converting.delete(name));
        converting.set(name, task);
      }
      await task;
      await trimAudio(dir, name);
    } else await f.utimes(cached, new Date(), new Date()).catch(() => {});
    return res.sendFile(name, dir);
  });
  app.get("/play/:key", async (req, res) => {
    const file = await local(key.parse((req.params as any).key));
    return res.sendFile(path.basename(file), path.dirname(file));
  });
  app.get("/sub/:key/:index", async (req, res) => {
    const p = req.params as any,
      file = await local(key.parse(p.key));
    const v = await run(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        ...safe,
        "-i",
        file,
        "-map",
        "0:" + z.coerce.number().int().nonnegative().parse(p.index),
        "-f",
        "webvtt",
        "-",
      ],
      { maxBuffer: 8e6 },
    );
    return res.type("text/vtt").send(v.stdout);
  });

  async function player(
    op: "mpv" | "tracks",
    b: Record<string, unknown>,
    p: Profile,
  ) {
    const k = key.parse(b.key),
      file =
        op === "mpv" && b.stream && !(files[k] && fs.existsSync(files[k]))
          ? "http://127.0.0.1:" + port + mpvPath(k, z.string().parse(b.stream))
          : await local(k);
    if (op === "tracks")
      return JSON.parse(
        (
          await run("ffprobe", [
            "-v",
            "error",
            ...safe,
            "-show_streams",
            "-of",
            "json",
            file,
          ])
        ).stdout,
      ).streams;
    const args = [
      "--no-config",
      "--load-scripts=no",
      "--ytdl=no",
      ...(file.startsWith("http:")
        ? [
            "--demuxer=lavf",
            "--demuxer-lavf-format=" +
              (file.endsWith(".m3u8")
                ? "hls"
                : file.endsWith(".webm")
                  ? "matroska"
                  : "mov"),
          ]
        : []),
      "--term-status-msg=MEGU:${=time-pos}:${=duration}",
      ...(process.env.MEGU_TEST === "1"
        ? ["--vo=null", "--ao=null", "--frames=30"]
        : []),
      "--alang=" + p.prefs.audio,
      "--slang=" + p.prefs.sub,
      "--start=" + (p.watch[k]?.seen ? 0 : p.watch[k]?.pos || 0),
      "--speed=" + p.prefs.speed,
      "--",
      file,
    ];
    const child = spawn("mpv", args, { stdio: ["ignore", "pipe", "ignore"] }),
      // Importar datos sustituye el perfil: se busca cada vez por su número.
      mine = activeOwner();
    let last = Date.now(),
      saved = last,
      position = -1,
      duration = 0,
      seconds = 0;
    function update() {
      const at = owners.indexOf(mine),
        p = profiles[at];
      if (position < 0 || !p) return;
      const seen = complete(position, duration),
        day = (p.days[today()] ??= { seconds: 0, episodes: 0 });
      day.seconds += seconds;
      if (seen && !p.watch[k]?.seen) day.episodes++;
      p.watch[k] = {
        pos: position,
        seen,
        at: Date.now(),
        seconds: (p.watch[k]?.seconds || 0) + seconds,
      };
      seconds = 0;
      saved = Date.now();
      advance(at, p, [k], today());
    }
    child.stdout.on("data", (chunk) => {
      for (const match of String(chunk).matchAll(/MEGU:([\d.]+):([\d.]+)/g)) {
        const now = Date.now();
        if (position !== Number(match[1]))
          seconds += Math.min(1, (now - last) / 1000);
        last = now;
        position = Number(match[1]);
        duration = Number(match[2]);
        if (now - saved > 4000) update();
      }
    });
    child.once("close", update);
    await new Promise((ok, no) => {
      const timer = setTimeout(() => {
        child.kill();
        no(Error("MPV no inició la reproducción"));
      }, 20000);
      const done = () => {
        clearTimeout(timer);
        ok(true);
      };
      child.once("error", (e) => {
        clearTimeout(timer);
        no(e);
      });
      child.once("close", () => {
        clearTimeout(timer);
        no(Error("MPV no pudo abrir el vídeo"));
      });
      child.stdout.on("data", () => {
        if (position >= 0) done();
      });
    });

    return { ok: true };
  }
  return { local, player };
}

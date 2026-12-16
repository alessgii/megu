import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import ip from "ipaddr.js";
import fs from "node:fs/promises";
import { agent, mega, megaFile } from "./providers.ts";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import type { Source } from "./model.ts";
export type Job = Source & {
  key: string;
  path: string;
  partial: string;
  page?: string;
  server?: string;
  requestedQuality?: number;
  sha1?: string;
  state: string;
  bytes: number;
  total: number;
  rate: number;
  error: string;
  tries: number;
  etag?: string;
};
export async function request(
  url: string,
  offset: number,
  signal: AbortSignal,
  etag?: string,
  range?: string,
) {
  const u = new URL(url),
    host = u.hostname.replace(/^\[|\]$/g, "");
  const { address, family } = await lookup(host);
  if (
    u.username ||
    u.password ||
    !["http:", "https:"].includes(u.protocol) ||
    (ip.process(address).range() !== "unicast" &&
      !(process.env.MEGU_TEST === "1" && address === "127.0.0.1"))
  )
    throw Error("Destino no permitido");
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const req = (u.protocol === "https:" ? https : http).get(
      u,
      {
        signal,
        family,
        lookup: (_, opts, cb) => cb(null, address, family),
        headers: {
          "User-Agent": agent,
          ...(range
            ? { Range: range }
            : offset
              ? {
                  Range: "bytes=" + offset + "-",
                  ...(etag ? { "If-Range": etag } : {}),
                }
              : {}),
        },
      },
      resolve,
    );
    req
      .on("error", reject)
      .setTimeout(30000, () => req.destroy(Error("Tiempo agotado")));
  });
}
export async function transfer(j: Job, signal: AbortSignal) {
  const tmp = j.partial;
  let offset = (await fs.lstat(tmp).catch(() => null))?.size || 0;
  if (mega(j.url)) {
    const file = await megaFile(j.url);
    signal.throwIfAborted();
    j.total = file.size!;
    j.bytes = 0;
    const handle = await fs.open(
      tmp,
      fs.constants.O_NOFOLLOW |
        fs.constants.O_CREAT |
        fs.constants.O_WRONLY |
        fs.constants.O_TRUNC,
      0o600,
    );
    const stream = file.download({
      forceHttps: true,
      maxConnections: 1,
      handleRetries: (_, error, cb) => cb(error),
    });
    const start = Date.now();
    stream.on("data", (chunk: Buffer) => {
      j.bytes += chunk.length;
      j.rate = (j.bytes * 1000) / Math.max(1, Date.now() - start);
    });
    await pipeline(stream, handle.createWriteStream(), { signal });
  } else {
    const r = await request(j.url, offset, signal, j.etag);
    const status = r.statusCode;
    if (status !== 200 && status !== 206) {
      r.destroy();
      if (status === 416) await fs.unlink(tmp).catch(() => {});
      throw Error(
        "HTTP " +
          status +
          " · " +
          new URL(j.url).hostname +
          (status === 403
            ? " · Acceso denegado por el servidor. Comprueba permisos o caducidad."
            : ""),
      );
    }
    if (status === 200) offset = 0;
    else if (!r.headers["content-range"]?.startsWith("bytes " + offset + "-")) {
      r.destroy();
      throw Error("Rango incorrecto");
    }
    j.etag = r.headers.etag;
    j.total =
      Number(
        r.headers["content-range"]?.split("/")[1] ||
          r.headers["content-length"],
      ) || 0;
    j.bytes = offset;
    const handle = await fs.open(
      tmp,
      fs.constants.O_NOFOLLOW |
        fs.constants.O_CREAT |
        fs.constants.O_WRONLY |
        (offset ? fs.constants.O_APPEND : fs.constants.O_TRUNC),
      0o600,
    );
    const start = Date.now();
    r.on("data", (c) => {
      j.bytes += c.length;
      j.rate = ((j.bytes - offset) * 1000) / Math.max(1, Date.now() - start);
    });
    await pipeline(r, handle.createWriteStream(), { signal });
  }
  if ((await fs.stat(tmp)).size !== j.bytes || (j.total && j.total !== j.bytes))
    throw Error("Archivo incompleto");
  j.state = "Verificando";
  if (j.sha1) {
    const hash = createHash("sha1");
    for await (const part of createReadStream(tmp, { signal }))
      hash.update(part);
    if (hash.digest("hex") !== j.sha1) {
      await fs.unlink(tmp);
      throw Error("Archivo corrupto · SHA-1 distinto del catálogo");
    }
  }
  await new Promise<void>((ok, fail) => {
    const child = spawn(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "mov,matroska,webm,avi",
        "-i",
        tmp,
        "-map",
        "0:v:0",
        "-map",
        "0:a?",
        "-f",
        "null",
        "-",
      ],
      { signal, stdio: "ignore" },
    );
    child
      .on("error", fail)
      .on("exit", (code) =>
        code === 0 ? ok() : fail(Error("Vídeo corrupto o incompatible")),
      );
  }).catch(async (e) => {
    if (!signal.aborted) await fs.unlink(tmp);
    throw e;
  });
  signal.throwIfAborted();
  await fs.link(tmp, j.path);
  await fs.unlink(tmp);
}

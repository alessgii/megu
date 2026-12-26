import fs from "node:fs";
import f from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Anime } from "../../shared/catalog.ts";
import { transfer, forgetQuota, type Job } from "../download.ts";
import { jkCatalog, jkVariants, pick } from "../jkanime.ts";
import { key, number, source, select, type Source } from "../../shared/model.ts";
import { explain, Offline, online, probe as checkNetwork } from "../net.ts";
import { Quota, resolve, type Offer } from "../providers.ts";
import { aired, atEpisode, numbering } from "../../shared/series.ts";
import { video } from "./playback.ts";

export function downloadOperations({
  jobs,
  files,
  config,
  items,
  save,
  directory,
  probe,
  skips,
  availability,
  inside,
}: {
  jobs: Job[];
  files: Record<string, string>;
  config: { root: string; limit: number };
  items: Record<number, Anime>;
  save: (key: string, value: unknown) => void;
  directory: (path: string) => Promise<string>;
  probe: (key: string, file: string) => Promise<void>;
  skips: (key: string) => Promise<unknown>;
  availability: (
    id: number,
  ) => Promise<{ offers: Record<string, Offer>; errors: string[] }>;
  inside: (root: string, path: string) => boolean;
}) {
  const workers = new Map<string, AbortController>();
  let noted = 0;
  const commit = () => {
    noted = Date.now();
    save("jobs", jobs);
  };
  for (const j of jobs)
    if (["Descargando", "Verificando"].includes(j.state)) j.state = "En cola";
  async function work(j: Job) {
    const c = new AbortController();
    workers.set(j.key, c);
    j.state = "Descargando";
    j.error = "";
    j.notBefore = undefined;
    commit();
    try {
      await directory(path.dirname(j.path));
      if (fs.existsSync(j.path))
        throw Error("Archivo existente. Escanea la biblioteca.");
      if (j.page && j.provider === "JKAnime") {
        const direct = pick(
          await jkVariants(j.page, "download", j.server),
          j.server,
          j.requestedQuality,
        );
        c.signal.throwIfAborted();
        if (j.url !== direct.url && j.bytes > 0)
          await f.unlink(j.partial).catch(() => {});
        j.url = direct.url;
        j.quality = direct.quality;
        j.server = direct.server;
      } else if (j.page) {
        const direct = await resolve(
          { provider: "AnimeAV1", episode: j.episode, url: j.page },
          c.signal,
        );
        j.url = direct.url;
        j.audio = direct.audio;
        j.sub = direct.sub;
      }
      await transfer(j, c.signal);
      void probe(j.key, j.path);
      files[j.key] = j.path;
      save("files", files);
      j.state = "Completa";
      void skips(j.key).catch(() => {});
    } catch (e: any) {
      // Perder la conexión no gasta intentos: la tarea espera a que vuelva.
      const lost =
        !c.signal.aborted &&
        !(e instanceof Quota) &&
        (e instanceof Offline || explain(e).status === 502) &&
        !(await checkNetwork()) &&
        // Se pudo pausar o cancelar mientras se comprobaba.
        !c.signal.aborted;
      if (lost) {
        j.state = "En cola";
        j.error = "";
      } else if (e instanceof Quota && !c.signal.aborted) {
        j.state = "En cola";
        j.notBefore = e.until;
        j.error =
          "Cuota de MEGA agotada. Se reintentará a las " +
          new Date(e.until).toLocaleTimeString("es", {
            hour: "2-digit",
            minute: "2-digit",
          });
      } else if (!c.signal.aborted) {
        j.error = explain(e).message;
        j.state =
          ++j.tries < 3 &&
          !/HTTP (?:40[0134]|3)|403|429|509|Sin fuente|Sin descarga|no permitido|existente|corrupto/i.test(
            j.error,
          )
            ? "En cola"
            : "Error";
        if (j.state === "En cola") j.notBefore = Date.now() + 2000 * j.tries;
      }
    } finally {
      workers.delete(j.key);
      j.rate = 0;
      commit();
    }
  }
  setInterval(() => {
    for (const j of jobs)
      if (
        j.state === "En cola" &&
        !workers.has(j.key) &&
        (j.notBefore || 0) <= Date.now() &&
        workers.size < config.limit &&
        online()
      )
        void work(j);
    // Los avances viven en memoria; cada cambio de estado ya se guarda al momento.
    if (workers.size && Date.now() - noted > 5000) commit();
  }, 750);
  // Pone en la cola lo elegido, o lo que ofrezca un proveedor.
  async function enqueue(b: Record<string, unknown>, auto: boolean) {
    const id = number.parse(b.id),
      a = items[id];
    if (!a) throw Error("Ficha inexistente");
    const season = numbering(a).season;
    const pending: { k: string; s: Source; page?: string; sha1?: string }[] =
      [];
    if (auto) {
      const { offers, errors } =
        b.provider === "JKAnime"
          ? await jkCatalog(items, id)
          : await availability(id);
      const requested = b.key ? key.parse(b.key) : undefined;
      for (const [k, o] of Object.entries(offers)) {
        if (requested && requested !== k) continue;
        pending.push({
          k,
          s: source.parse({ ...o, episode: +k.split(":")[2] }),
          sha1: o.sha1,
          page: ["AnimeAV1", "JKAnime"].includes(o.provider)
            ? o.url
            : undefined,
        });
      }
      if (!pending.length)
        throw Error(
          errors.join(" · ") || "Sin descargas publicadas para esta selección",
        );
    } else {
      const { rows, provider, quality } = z
        .object({
          rows: z.array(source).min(1).max(5000),
          provider: z.string().max(40),
          quality: z.int().nonnegative(),
        })
        .parse(b);
      if (season !== b.season)
        throw Error("La temporada no corresponde a la ficha");
      for (const ep of new Set(rows.map((r) => r.episode))) {
        const s = select(
          rows.filter((r) => r.episode === ep),
          quality,
          provider,
        );
        const k = atEpisode(items, a, season, ep);
        if (!k)
          throw Error("Episodio fuera de la temporada o numeración ambigua");
        if (s) pending.push({ s, k });
      }
    }
    const server = z
      .string()
      .max(80)
      .parse(b.server || "");
    const requestedQuality = z
      .int()
      .min(0)
      .max(16000)
      .parse(b.quality ?? 0);
    let added = 0;
    for (const { s, k, page, sha1 } of pending) {
      const [media, , ep] = k.split(":").map(Number),
        unit = items[media];
      if (!unit || aired(unit, ep) === false) continue;
      const title =
        unit.title.romaji
          .replace(/[^\p{L}\d -]/gu, "")
          .trim()
          .slice(0, 55) || "Anime";
      if (
        !s ||
        workers.has(k) ||
        (files[k] && fs.existsSync(files[k])) ||
        jobs.some(
          (j) => j.key === k && !["Cancelada", "Completa"].includes(j.state),
        )
      )
        continue;
      const i = jobs.findIndex((j) => j.key === k);
      if (i >= 0) jobs.splice(i, 1);
      const ext = new URL(s.url).pathname.match(video)?.[0] || ".mp4";
      const dest = path.join(
        config.root,
        title + " [AL" + media + "]",
        "Temporada " + season,
        "S" + season + "E" + ep + ext,
      );
      jobs.push({
        ...s,
        server,
        requestedQuality,
        episode: ep,
        page,
        sha1,
        key: k,
        path: dest,
        partial: dest + "." + crypto.randomUUID() + ".part",
        state: "En cola",
        rate: 0,
        total: 0,
        bytes: 0,
        error: "",
        tries: 0,
      });
      added++;
    }
    commit();
    if (!added) throw Error("Duplicado o proveedor sin episodios disponibles");
  }
  async function task(op: "task" | "tasks", b: Record<string, unknown>) {
    const keys =
      op === "task" ? [key.parse(b.key)] : z.array(key).min(1).parse(b.keys);
    const action = z.enum(["Pausada", "Cancelada", "En cola"]).parse(b.action);
    const list = jobs.filter(
      (j) =>
        keys.includes(j.key) && !["Completa", "Cancelada"].includes(j.state),
    );
    if (!list.length) throw Error("Tarea no disponible");
    if (op === "task" && action === "En cola" && workers.has(list[0].key))
      throw Error("Espera a que se detenga");
    if (action === "En cola") forgetQuota();
    for (const j of list) {
      if (action === "En cola" && workers.has(j.key)) continue;
      j.state = action;
      j.tries = 0;
      j.notBefore = undefined;
      j.error = "";
      workers.get(j.key)?.abort();
    }
    commit();
    if (action === "Cancelada")
      for (const j of list)
        if (
          inside(config.root, j.path) &&
          (await f.realpath(path.dirname(j.path)).catch(() => "")) ===
            path.dirname(j.path)
        )
          await f.unlink(j.partial).catch(() => {});
  }
  async function clear() {
    // Solo vacía la lista: los vídeos siguen en la biblioteca.
    for (let i = jobs.length - 1; i >= 0; i--)
      if (
        ["Completa", "Cancelada"].includes(jobs[i].state) &&
        !workers.has(jobs[i].key)
      )
        jobs.splice(i, 1);
    commit();
  }

  return { workers, commit, enqueue, task, clear };
}

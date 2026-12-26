import { profileOperations } from "./server/routes/profiles.ts";
import { downloadOperations } from "./server/routes/downloads.ts";
import {
  explain,
  get as download,
  Offline,
  online,
  probe as checkNetwork,
  watchNetwork,
} from "./server/net.ts";
import { playlist, type Queue, type Sleep } from "./server/queue.ts";
import { aniskip, chapters, type Skip } from "./server/skips.ts";
import { remote } from "./server/remote.ts";
import { gateway } from "./server/streaming.ts";
import { playback, safe, video } from "./server/routes/playback.ts";
import { streamResolver } from "./server/routes/streaming.ts";
import { jkCatalog } from "./server/jkanime.ts";
import {
  display,
  episodes,
  relinkCli,
  episodeMeta,
  atEpisode,
  episodeKey,
  exact,
  numbering,
  legacy,
  units,
  aired,
  offset,
  serial,
  marathon,
  resume,
  viewed,
} from "./shared/series.ts";
import { discover, type Listing, type Offer } from "./server/providers.ts";
import { backup } from "./server/backup.ts";
import { saves } from "./arcade/saves.ts";
import { consoles } from "./arcade/biblioteca-roms.ts";
import { volume } from "./server/volume.ts";
import Fastify from "fastify";
import statics from "@fastify/static";
import { news, open } from "./server/store.ts";
import { z } from "zod";
import fs from "node:fs";
import f from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  catalog,
  art,
  data,
  type Anime,
  onAir,
  type Season,
  explore,
  extras,
  schedule,
} from "./shared/catalog.ts";
import { key, number, fresh, type Profile, today, upgrade } from "./shared/model.ts";
import { browserData } from "./server/browser-data.ts";
import { energy, kiosk } from "./server/energy.ts";
import { consola } from "./server/ajustes-equipo.ts";
import { copies } from "./server/copias.ts";
import { shell } from "./kiosko/kiosko-shell.ts";
import { gamepads } from "./server/gamepads.ts";
import { identify } from "./shared/identify.ts";
import type { Job } from "./server/download.ts";
const port = Number(process.env.PORT || 4317);
const localUrl = "http://127.0.0.1:" + port;
async function existingMegu() {
  try {
    const response = await fetch(localUrl + "/state", {
      redirect: "error",
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return false;
    const state = await response.json();
    return (
      Array.isArray(state?.profiles) &&
      Array.isArray(state?.files) &&
      typeof state?.config?.root === "string" &&
      typeof state?.items === "object"
    );
  } catch {
    return false;
  }
}
function alreadyRunning() {
  console.log("MEGU ya está en ejecución en " + localUrl);
  process.exit(0);
}
if (await existingMegu()) alreadyRunning();

// Una promesa suelta de una dependencia no debe tumbar la reproducción ni las descargas.
process.on("unhandledRejection", (e) =>
  console.error("Error en segundo plano", e),
);
const run = promisify(execFile);
const base = open(data + "/megu.sqlite"),
  { db, get } = base,
  told = news();
function save(k: string, v: unknown) {
  if (k === "items") told.changed(base.saveItems(items));
  else if (k === "profiles") base.saveProfiles(profiles);
  else base.save(k, v);
}
const seed: Anime[] = fs.existsSync(data + "/discover.json")
  ? JSON.parse(fs.readFileSync(data + "/discover.json", "utf8"))
  : [];
const items = base.items(seed);
const config = get<{
  root: string;
  limit: number;
  follow?: "off" | "night" | "always";
}>("config", {
  root: path.join(homedir(), "Vídeos", "Megu"),
  limit: 2,
});
const profiles = base.profiles([fresh("Ales")]);
for (const p of profiles) upgrade(p);
let active = get("active", 0);
if (!profiles[active]) active = 0;
// Borrar un perfil recorre las posiciones: cada uno conserva su número hasta reiniciar.
const owners = profiles.map((_, i) => i);
const files = get<Record<string, string>>("files", {});
const jobs = get<Job[]>("jobs", []);
const inside = (root: string, p: string) => p.startsWith(root + "/");
async function directory(p: string, create = true) {
  if (
    !path.isAbsolute(p) ||
    p.includes("\0") ||
    p !== path.normalize(p) ||
    ![
      homedir(),
      "/mnt",
      "/media",
      "/run/media",
      ...(process.env.MEGU_TEST ? ["/tmp"] : []),
    ].some((r) => inside(r, p))
  )
    throw Error(
      "Usa una subcarpeta absoluta de tu carpeta personal o disco montado",
    );
  let base = "/";
  for (const part of p.split("/").filter(Boolean)) {
    base = path.join(base, part);
    if (part.startsWith(".")) throw Error("Ruta oculta");
    try {
      if (create) await f.mkdir(base);
      else await f.stat(base);
    } catch (e: any) {
      if (e.code === "ENOENT")
        throw Error(
          "No se encuentra " + p + ". Comprueba que el disco esté conectado.",
        );
      if (e.code !== "EEXIST") throw e;
    }
    if ((await f.realpath(base)) !== base)
      throw Error("Enlace simbólico no permitido");
  }
  return base;
}
const durations = get<Record<string, number>>("durations", {});
async function probe(k: string, file: string) {
  try {
    const { stdout } = await run(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "mov,matroska,webm,avi",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
        file,
      ],
      { timeout: 15000 },
    );
    if (+stdout > 0 && Number.isFinite(+stdout)) {
      durations[k] = Math.round(+stdout);
      save("durations", durations);
    }
  } catch {}
}
const downloads = downloadOperations({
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
});
const { workers, commit } = downloads;
function migrate() {
  let dirty = false;
  for (const p of profiles)
    for (const [k, v] of Object.entries(p.watch)) {
      const canonical = legacy(items, k);
      if (canonical === k) continue;
      if (!p.watch[canonical] || p.watch[canonical].at < v.at)
        p.watch[canonical] = v;
      delete p.watch[k];
      dirty = true;
    }
  for (const [k, file] of Object.entries(files)) {
    const canonical = legacy(items, k);
    if (k === canonical) continue;
    files[canonical] ??= file;
    delete files[k];
    dirty = true;
  }
  for (const j of jobs) {
    const canonical = legacy(items, j.key);
    if (j.key === canonical || workers.has(j.key)) continue;
    if (jobs.some((x) => x.key === canonical)) {
      j.state = "Cancelada";
      continue;
    }
    j.key = canonical;
    j.episode = +canonical.split(":")[2];
    dirty = true;
  }
  if (dirty) {
    save("profiles", profiles);
    save("files", files);
    commit();
  }
}
for (const [k, file] of Object.entries(files))
  if (
    /Episode\s+\d+\.[a-z0-9]+$/i.test(file) &&
    !durations[k] &&
    fs.existsSync(file) &&
    fs.realpathSync(file) === file
  )
    await probe(k, file);
if (relinkCli(items, files, profiles, durations)) {
  db.exec("BEGIN IMMEDIATE");
  save("profiles", profiles);
  save("files", files);
  save("durations", durations);
  db.exec("COMMIT");
}
migrate();
const listings = get<Record<number, Listing>>("listings", {});
// Cuándo se pidió cada ficha: con Megu encendido semanas, hay que volver a preguntar.
const fetched = new Map<number, number>(),
  stale = Number(process.env.MEGU_STALE) || 6 * 36e5,
  current = (id: number) => Date.now() - (fetched.get(id) || 0) < stale;
async function hydrate(id: number) {
  if (current(id)) return;
  // Lo que ya se sabía sigue valiendo si no se puede actualizar.
  if (fetched.has(id)) return refetch(id).catch(() => {});
  return refetch(id);
}
async function refetch(id: number) {
  const queue = new Set([id]);
  for (let depth = 0; queue.size && depth < 10; depth++) {
    const batch = [...queue].slice(0, 24);
    queue.clear();
    const list = await catalog("", false, batch);
    for (const x of list) {
      items[x.id] = x;
      fetched.set(x.id, Date.now());
    }
    for (const x of list)
      for (const e of x.relations.edges)
        if (
          e.node.type === "ANIME" &&
          ["PREQUEL", "SEQUEL"].includes(e.relationType) &&
          !current(e.node.id)
        )
          queue.add(e.node.id);
    save("items", items);
    migrate();
    void (async () => {
      for (const x of list) await art(x);
    })();
  }
}
async function availability(id: number) {
  const a = items[id];
  if (!a) throw Error("Ficha inexistente");
  const offers: Record<string, Offer> = {},
    errors: string[] = [];
  let description = "";
  for (const unit of units(items, a)) {
    if (
      unit.status === "NOT_YET_RELEASED" ||
      Object.keys(offers).some((k) => k.startsWith(unit.id + ":1:"))
    )
      continue;
    let group = listings[unit.id];
    if (!group || Date.now() - group.at > 900000) {
      try {
        group = await discover(unit, items);
        listings[unit.id] = group;
        save("listings", listings);
      } catch (e: any) {
        errors.push(explain(e).message);
        if (!group) continue;
        if (/403|429/.test(e.message)) continue;
      }
    }
    if (unit.id === id || !description) description = group.description || "";
    Object.assign(offers, group.offers);
  }
  return { offers, errors, description };
}

async function search(q: string) {
  const requested = q.match(/\s+(?:season|temporada)\s+(\d+)$/i);
  const list = await catalog(requested ? q.slice(0, requested.index) : q);
  for (const a of list) items[a.id] = a;
  migrate();
  save("items", items);
  void (async () => {
    for (const a of list) await art(a);
  })();
  return requested
    ? list.filter((a) => numbering(a).season === Number(requested[1]))
    : list;
}
let season = get<Season | undefined>("season", undefined),
  checking = false,
  recheck = 0;
async function refreshSeason() {
  const now = Date.now();
  const current =
    season &&
    now - season.at < 6 * 36e5 &&
    new Date(season.at).toDateString() === new Date(now).toDateString();
  if (current || checking || now < recheck || !online()) return;
  checking = true;
  try {
    const found = await onAir(new Date(now));
    for (const a of found.media) items[a.id] = a;
    migrate();
    // El carrusel necesita la imagen lista: un fondo no se vuelve a pedir si falta.
    // Las portadas se bajan al mostrarse.
    await Promise.all(found.season.slice(0, 16).map((a) => art(a, "wide")));
    const ids = found.season.map((a) => a.id);
    season = {
      at: now,
      name: found.name,
      ids,
      today: found.today,
      about: Object.fromEntries(
        ids.flatMap((id) =>
          season?.about[id] ? [[id, season.about[id]]] : [],
        ),
      ),
    };
    save("items", items);
    save("season", season);
    await calendar(season);
    await describe(season);
  } catch (e) {
    // Sin conexión se sigue mostrando lo último conocido.
    recheck = Date.now() + 15 * 6e4;
    console.error("Temporada actual ·", explain(e).message);
  } finally {
    checking = false;
  }
}
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms).unref());
async function calendar(target: Season) {
  const followed = new Set(
    profiles.flatMap((p) =>
      Object.keys(p.flags)
        .filter((id) => p.flags[id].status !== "Abandonado")
        .map(Number),
    ),
  );
  const start = new Date().setHours(0, 0, 0, 0);
  target.week = await schedule(start - 6 * 864e5, start + 8 * 864e5, followed);
  const missing = [...new Set(target.week.map((x) => x.id))].filter(
    (id) => !items[id],
  );
  while (missing.length) {
    await pause(1500);
    for (const a of await catalog("", false, missing.splice(0, 24)))
      items[a.id] = a;
  }
  save("items", items);
  save("season", target);
}
// Fichas guardadas por versiones anteriores, sin duración ni estudio.
async function fillItems() {
  const old = Object.values(items)
    .filter((a) => a.duration === undefined || a.idMal === undefined)
    .map((a) => a.id);
  while (old.length && online()) {
    const batch = old.splice(0, 50);
    try {
      const found = new Map((await extras(batch)).map((a) => [a.id, a]));
      for (const id of batch)
        items[id] = {
          ...items[id],
          duration: null,
          idMal: null,
          ...found.get(id),
        };
    } catch {
      return;
    }
    save("items", items);
    await pause(2500);
  }
}
type Skips = Record<string, { at: number; rows: Skip[] }>;
const skipTimes = get<Skips>("skips", {});
async function skips(k: string) {
  const [id, , ep] = k.split(":").map(Number),
    known = skipTimes[k],
    file = files[k];
  if (file && fs.existsSync(file)) {
    const own = await chapters(file).catch(() => []);
    if (own.length) return own;
  }
  const age = Date.now() - (known?.at || 0);
  // Los capítulos recientes pueden tardar unos días en tener tiempos.
  if (known && age < (known.rows.length ? 60 : 1) * 864e5) return known.rows;
  if (!items[id] || !online()) return known?.rows || [];
  try {
    // Las fichas que venían con MEGU no traen el número que usa AniSkip.
    if (items[id].idMal === undefined) {
      const [more] = await extras([id]);
      items[id] = { ...items[id], idMal: null, ...more };
      save("items", items);
    }
    const mal = items[id].idMal;
    if (!mal) return known?.rows || [];
    const rows = await aniskip(mal, ep);
    skipTimes[k] = { at: Date.now(), rows };
    save("skips", skipTimes);
    return rows;
  } catch {
    return known?.rows || [];
  }
}
// Deja listos los tiempos de lo descargado, para que funcionen sin conexión.
async function prepareSkips() {
  for (const k of Object.keys(files)) {
    if (skipTimes[k]?.rows.length || !online()) continue;
    await skips(k);
    await pause(1500);
  }
}
// Una copia de cada perfil al día; se conservan las siete últimas de cada uno.
async function dailyCopy() {
  const dir = path.join(data, "copias");
  await f.mkdir(dir, { recursive: true, mode: 0o700 });
  for (const p of profiles) {
    const label = p.name.replace(/[^\p{L}\d]+/gu, "-"),
      name = today() + " " + label + ".json";
    if (fs.existsSync(path.join(dir, name))) continue;
    await f.writeFile(
      path.join(dir, name),
      JSON.stringify(backup(p, items, Object.keys(files))),
      { mode: 0o600 },
    );
    const mine = (await f.readdir(dir))
      .filter((x) => /^\d{4}-\d{2}-\d{2} /.test(x))
      .filter((x) => x.slice(11) === label + ".json")
      .sort();
    for (const old of mine.slice(0, -7)) await f.unlink(path.join(dir, old));
  }
}
async function describe(target: Season) {
  const missing = target.ids
    .filter(
      (id) =>
        !target.about[id] &&
        items[id].bannerImage &&
        items[id].status !== "NOT_YET_RELEASED",
    )
    .slice(0, 12);
  for (const id of missing) {
    // Despacio: son consultas de fondo a servicios con límite de peticiones.
    await pause(3000);
    try {
      await hydrate(id);
      const { description } = await availability(id);
      if (!description) continue;
      target.about[id] = description;
      save("season", target);
    } catch {}
  }
}

let scanning = false,
  report = "";
const indexed = (root: string) =>
  Object.values(files).some((p) => inside(root, p));
async function scan(root: string) {
  scanning = true;
  report = "Escaneando…";
  const found: Record<string, string> = {},
    missing = new Set<string>(),
    unreadable: string[] = [];
  async function walk(dir: string, depth = 0) {
    if (depth > 10) return;
    let entries;
    try {
      entries = await f.readdir(dir, { withFileTypes: true });
    } catch (e) {
      if (!depth) throw e;
      unreadable.push(dir);
      missing.add("Carpeta sin acceso " + path.relative(root, dir));
      return;
    }
    if (!depth && !entries.length && indexed(root))
      throw Error(
        "La carpeta está vacía. Se conserva la biblioteca por si el disco está desconectado.",
      );
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(file, depth + 1);
        continue;
      }
      if (!entry.isFile() || !video.test(file)) continue;
      const { title, season, episode } = identify(file);
      const id = path.relative(root, file).match(/^.+ \[AL(\d+)\]\//)?.[1];
      let a = id ? items[+id] : exact(items, title);
      if (!a && !missing.has(title)) {
        try {
          if (id) await hydrate(+id);
          else await search(title);
        } catch {}
        a = id ? items[+id] : exact(items, title);
      }
      if (!a) {
        missing.add(title);
        continue;
      }
      let k: string | undefined;
      if (/Episode\s+\d+\.[a-z0-9]+$/i.test(file) && !id)
        k = episodeKey(a.id, episode);
      else if (
        (id && season === 1) ||
        (numbering(a).season === season && id) ||
        (!id && season === 1 && numbering(a).season !== 1)
      )
        k = episodeKey(a.id, episode);
      else {
        k = atEpisode(items, a, season, episode);
        if (!k && !fetched.has(a.id)) {
          try {
            await hydrate(a.id);
          } catch {}
          k = atEpisode(items, a, season, episode);
        }
      }
      if (
        !k ||
        (!episode && a.id !== 19603) ||
        aired(items[+k.split(":")[0]], +k.split(":")[2]) === false
      ) {
        missing.add(title + " S" + season + "E" + episode);
        continue;
      }
      if (found[k] && found[k] !== file) {
        missing.add("Duplicado " + k);
        continue;
      }
      found[k] = file;
      if (!durations[k] || files[k] !== file) await probe(k, file);
    }
  }
  try {
    await walk(root);
    for (const [k, p] of Object.entries(files))
      if (
        inside(root, p) &&
        !unreadable.some((dir) => inside(dir, p)) &&
        (!fs.existsSync(p) ||
          Object.entries(found).some(
            ([key, value]) => key !== k && value === p,
          ))
      )
        delete files[k];
    Object.assign(files, found);
    save("files", files);
    report =
      Object.keys(found).length +
      " episodios identificados" +
      (missing.size ? " · Sin identificar: " + [...missing].join(", ") : "");
  } catch (e) {
    report = explain(e).message;
  } finally {
    scanning = false;
  }
}
const app = Fastify({ bodyLimit: 8e6 });
app.addHook("onRequest", async (req, res) => {
  if (
    req.headers.host !== "127.0.0.1:" + port ||
    (req.headers.origin && req.headers.origin !== "http://127.0.0.1:" + port) ||
    (req.method === "POST" &&
      req.headers["content-type"] !== "application/json")
  )
    return res.code(403).send();
  res
    .header("X-Content-Type-Options", "nosniff")
    .header("Cross-Origin-Resource-Policy", "same-origin")
    .header(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; media-src 'self' blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    );
});
const profile = profileOperations({
  data,
  profiles,
  owners,
  items,
  files,
  active: () => active,
  setActive: (index) => {
    active = index;
  },
  adopt: (id) => adopt(id),
  migrate,
  save,
  advance: base.advance,
});
await consoles(app, data);
volume(app);
browserData(app, data);
energy(app);
consola(
  app,
  data,
  copies(
    data,
    () =>
      profiles.map((p) => ({
        name: p.name,
        body: backup(p, items, Object.keys(files)),
      })),
    profile.restore,
  ),
);
gamepads(app);
shell(app, data);
app.setErrorHandler((e: any, req, res) => {
  if (e instanceof z.ZodError)
    return res.code(400).send({ error: "Formato o valores inválidos" });
  const { status, message } = explain(e);
  if (status === 500) console.error(req.method, req.url, e);
  return res.code(status).send({ error: message });
});
await app.register(statics, { root: path.resolve("dist") });
// Las portadas que falten se descargan al mostrarse, no todas al importar una lista.
// Se responde sin esperar para no ocupar las conexiones del navegador, que reintenta.
const covers = new Map<string, () => Promise<void>>();
// Resultados de Explorar: solo pasan al catálogo si se abren o se añaden.
const glimpsed = new Map<number, Anime>();
const adopt = (id: number) => {
  const a = items[id] || glimpsed.get(id);
  if (!a) throw Error("Ficha inexistente");
  if (!items[id]) {
    items[id] = a;
    save("items", items);
  }
};
let looked = 0;
let fetching = 0;
async function fetchCovers() {
  if (fetching >= 4) return;
  fetching++;
  for (const [name, task] of covers) {
    covers.delete(name);
    await task();
  }
  fetching--;
}
app.addHook("onRequest", async (req) => {
  const [, id, kind] =
    req.url.match(/^\/art\/(\d+)(cover|wide)\.jpg(?:\?|$)/) || [];
  const known = items[+id] || glimpsed.get(+id);
  if (!id || !known || fs.existsSync(data + "/art/" + id + kind + ".jpg"))
    return;
  covers.set(id + kind, () => art(known, kind));
  void fetchCovers();
});
await app.register(statics, {
  root: path.resolve(data, "art"),
  prefix: "/art/",
  decorateReply: false,
});
// Las miniaturas de vídeos locales se extraen de una en una para no saturar el equipo.
const frames = new Map<string, Promise<void>>();
let extracting: Promise<unknown> = Promise.resolve();
function frame(k: string, output: string) {
  let task = frames.get(k);
  if (!task) {
    const tmp = output + ".tmp.jpg";
    task = extracting.then(async () => {
      const input = await local(k);
      try {
        await run(
          "ffmpeg",
          [
            "-nostdin",
            "-v",
            "error",
            "-y",
            ...safe,
            "-ss",
            String(Math.floor((durations[k] || 0) * 0.3)),
            "-i",
            input,
            "-frames:v",
            "1",
            "-vf",
            "scale=480:-2",
            "-update",
            "1",
            tmp,
          ],
          { timeout: 20000 },
        );
        await f.rename(tmp, output);
      } finally {
        await f.unlink(tmp).catch(() => {});
      }
    });
    extracting = task.catch(() => {});
    task = task.finally(() => frames.delete(k));
    frames.set(k, task);
  }
  return task;
}
app.get("/thumb/:key", async (req, res) => {
  const k = key.parse((req.params as any).key);
  const [id, , ep] = k.split(":").map(Number);
  const file = path.resolve(data, "art", "episode-" + id + "-" + ep + ".jpg");
  if (!fs.existsSync(file)) {
    const link =
      listings[id]?.offers[k]?.thumbnail ||
      (items[id] && episodeMeta(items[id], ep)?.thumbnail);
    if (!link && files[k]) {
      await frame(k, file);
      return res.sendFile(path.basename(file), path.dirname(file));
    }
    if (
      !link ||
      !/^https:\/\/(cdn\.animeav1\.com\/screenshots|img1\.ak\.crunchyroll\.com\/i)\//.test(
        link,
      )
    )
      return res.code(404).send();
    const r = await download(link, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok || !r.headers.get("content-type")?.startsWith("image/"))
      return res.code(404).send();
    await f.writeFile(file, new Uint8Array(await r.arrayBuffer()));
  }
  return res.sendFile(path.basename(file), path.dirname(file));
});
// Cuánto hace que la página de Megu dio señales: el kiosko la abre de nuevo si se cuelga.
let pulse = Date.now();
app.get("/pulso", async (_, res) =>
  res.header("cache-control", "no-store").send(String(Date.now() - pulse)),
);
app.get("/state", async (req) => {
  looked = Date.now();
  if (req.headers["sec-fetch-site"] === "same-origin") pulse = looked;
  return told.since((req.query as any).since, snapshot(), items);
});
const snapshot = () => ({
  season,
  config,
  profiles: profiles.map((p) => p.name),
  active,
  owner: owners[active],
  p: profiles[active],
  durations,
  files: Object.keys(files),
  jobs: jobs.map(({ url, path, page, partial, etag, ...j }) => j),
  scanning,
  report,
  online: online(),
  kiosk,
  shell: !!process.env.MEGU_SHELL,
  queue: queue.q,
  sleep: dozing(),
});
app.get("/disk", async () => {
  const sizes = await Promise.all(
    Object.values(files).map((p) =>
      inside(config.root, p)
        ? f.stat(p).then(
            (s) => s.size,
            () => 0,
          )
        : 0,
    ),
  );
  const disk = await f.statfs(config.root).catch(() => undefined);
  return {
    available: !!disk,
    size: disk ? disk.blocks * disk.bsize : 0,
    free: disk ? disk.bavail * disk.bsize : 0,
    videos: sizes.reduce((a, b) => a + b, 0),
    files: sizes.length,
  };
});
app.get("/export", async (_, r) =>
  r
    .header("Content-Disposition", "attachment; filename=megu.json")
    .send(backup(profiles[active], items, Object.keys(files))),
);
app.get("/export/partidas/cuantas", async () => saves(data).list().length);
app.get("/export/partidas", async (_, r) =>
  r
    .header("Content-Type", "application/gzip")
    .header(
      "Content-Disposition",
      `attachment; filename=megu-partidas-${today()}.tar.gz`,
    )
    .send(saves(data).pack()),
);
const { local, player } = playback(app, {
  data,
  files,
  port,
  owners,
  profiles,
  activeOwner: () => owners[active],
  advance: base.advance,
});
gateway(app);
let sleep: Sleep = null;
const onDisk = (k: string) => !!files[k] && fs.existsSync(files[k]);
const queue = playlist(
  get<Queue | undefined>("queue", undefined),
  (q) => save("queue", q),
  (k) => onDisk(k) || online(),
);
const sleepFor = z.union([
  z.literal("episode"),
  z.literal("off"),
  z.int().min(1).max(600),
]);
// Pasada su hora ya no cuenta. Queda un margen para que el reproductor abierto se entere.
const dozing = () =>
  sleep?.at && sleep.at < Date.now() - 10000 ? (sleep = null) : sleep;
function setSleep(value: unknown) {
  const v = sleepFor.parse(value);
  sleep =
    v === "off"
      ? null
      : v === "episode"
        ? { episode: true }
        : { at: Date.now() + v * 6e4 };
}
const resolveStream = streamResolver(items, files, availability);
// Los capítulos nuevos de lo que se está viendo se bajan solos, si se pide en Configuración.
const tried = get<Record<string, { at: number; done: boolean }>>("tried", {}),
  // Lo que siempre se deja libre en el disco.
  spare = Number(process.env.MEGU_TEST && process.env.MEGU_SPARE) || 5e9;
const watching = (p: Profile, id: number) => {
  const f = p.flags[id];
  return (
    !!f &&
    !["Terminado", "Abandonado"].includes(f.status) &&
    (f.status === "En emisión" ||
      Object.keys(p.watch).some((k) => k.startsWith(id + ":")))
  );
};
const room = async () => {
  const disk = await f.statfs(config.root).catch(() => undefined);
  return disk ? disk.bavail * disk.bsize : 0;
};
let following = false;
async function follow() {
  const hour = new Date().getHours(),
    now = Date.now();
  if (
    following ||
    !online() ||
    !["night", "always"].includes(config.follow || "") ||
    (config.follow === "night" && (hour < 1 || hour >= 8))
  )
    return;
  following = true;
  try {
    for (const x of season?.week || []) {
      const k = episodeKey(x.id, x.ep),
        old = tried[k];
      if (
        x.at > now ||
        x.at < now - 7 * 864e5 ||
        !items[x.id] ||
        files[k] ||
        // Una vez pedido no se insiste: se pudo cancelar o borrar a propósito.
        old?.done ||
        (old && old.at > now - 3 * 36e5) ||
        !profiles.some((p) => watching(p, x.id) && !p.watch[k]?.seen)
      )
        continue;
      if ((await room()) < spare) return;
      let done = jobs.some((j) => j.key === k);
      if (!done)
        try {
          await downloads.enqueue({ id: x.id, key: k }, true);
          done = true;
        } catch {
          // Aún no está publicado: se vuelve a mirar en unas horas.
        }
      tried[k] = { at: now, done };
      save("tried", tried);
    }
    // Lo de hace un mes ya no sale en la semana.
    for (const [k, v] of Object.entries(tried))
      if (v.at < now - 30 * 864e5) delete tried[k];
  } finally {
    following = false;
  }
}
// Episodios que ya vieron todos los que los empezaron, y no hoy mismo.
async function spent() {
  const list: { key: string; title: string; code: string; size: number }[] = [];
  for (const [k, file] of Object.entries(files)) {
    const id = +k.split(":")[0],
      seen = profiles.filter((p) => viewed(p, durations).finished(k)),
      last = Math.max(0, ...seen.map((p) => p.watch[k].at || 0));
    if (
      !items[id] ||
      !seen.length ||
      last > Date.now() - 864e5 ||
      queue.q.keys.includes(k) ||
      !inside(config.root, file) ||
      profiles.some((p) => !seen.includes(p) && watching(p, id))
    )
      continue;
    const info = await f.lstat(file).catch(() => undefined);
    if (info?.isFile())
      list.push({
        key: k,
        title: items[id].title.romaji,
        code: display(items, k),
        size: info.size,
      });
  }
  return list.sort((a, b) =>
    (a.title + a.code).localeCompare(b.title + b.code, "es", { numeric: true }),
  );
}
app.post("/:op", async (req) => {
  const op = (req.params as any).op,
    b = z.record(z.string(), z.unknown()).parse(req.body),
    p = profiles[active];
  if (op === "jk") {
    const { offers, errors } = await jkCatalog(items, number.parse(b.id));
    return { keys: Object.keys(offers), errors };
  }
  if (op === "variants" || op === "stream") return resolveStream(op, b);
  if (op === "playlist") return queue.apply(b);
  if (op === "skips") return { rows: await skips(key.parse(b.key)) };
  if (op === "network") return { online: await checkNetwork() };
  if (op === "explore") {
    const found = await explore(
      z
        .object({
          genres: z.array(z.string().max(30)).max(8).default([]),
          year: z.int().min(0).max(2100).default(0),
          season: z
            .enum(["", "WINTER", "SPRING", "SUMMER", "FALL"])
            .default(""),
          format: z
            .enum(["", "TV", "MOVIE", "OVA", "ONA", "SPECIAL"])
            .default(""),
          status: z
            .enum(["", "RELEASING", "FINISHED", "NOT_YET_RELEASED"])
            .default(""),
          sort: z
            .enum([
              "POPULARITY_DESC",
              "SCORE_DESC",
              "TRENDING_DESC",
              "START_DATE_DESC",
            ])
            .default("POPULARITY_DESC"),
          page: z.int().min(1).max(200).default(1),
        })
        .parse(b),
    );
    for (const a of found.media) {
      glimpsed.delete(a.id);
      glimpsed.set(a.id, a);
    }
    for (const id of glimpsed.keys()) {
      if (glimpsed.size <= 1500) break;
      glimpsed.delete(id);
    }
    return found;
  }
  if (op === "inspect") {
    await hydrate(number.parse(b.id));
    return { ok: true };
  }
  if (op === "offers") {
    const r = await availability(number.parse(b.id));
    return {
      ...r,
      offers: Object.fromEntries(
        Object.entries(r.offers).map(([k, { provider, thumbnail }]) => [
          k,
          { provider, thumbnail },
        ]),
      ),
    };
  }
  if (op === "search")
    return (await search(z.string().trim().min(1).max(150).parse(b.q))).map(
      (a) => a.id,
    );
  if (op === "config") {
    const limit = z.int().min(1).max(6).parse(b.limit),
      root = z.string().max(500).parse(b.root),
      wanted = z
        .enum(["off", "night", "always"])
        .default(config.follow || "off")
        .parse(b.follow);
    // Sin cambiar de carpeta no hace falta que su disco esté conectado.
    if (root !== config.root) config.root = await directory(root);
    config.limit = limit;
    config.follow = wanted;
    save("config", config);
    void follow();
  } else if (op === "spent") {
    return { rows: await spent(), low: (await room()) < 2 * spare };
  } else if (op === "clean") {
    const wanted = z.array(key).min(1).max(5000).parse(b.keys),
      allowed = new Set((await spent()).map((x) => x.key));
    let freed = 0;
    for (const k of wanted) {
      // Se comprueba otra vez: pudo cambiar desde que se enseñó la lista.
      if (!allowed.has(k)) continue;
      const file = files[k];
      if ((await f.realpath(file).catch(() => "")) !== file) continue;
      const { size } = await f.stat(file);
      await f.unlink(file);
      delete files[k];
      freed += size;
    }
    save("files", files);
    return { freed };
  } else if (op === "scan") {
    if (!scanning) {
      scanning = true;
      try {
        void scan(await directory(config.root, !indexed(config.root)));
      } catch (e) {
        scanning = false;
        throw e;
      }
    }
  } else if (op === "profile") {
    return profile.profile(b);
  } else if (op === "import") {
    return profile.import(b);
  } else if (op === "list") {
    return profile.list(b, p);
  } else if (op === "sleep") {
    setSleep(b.value);
  } else if (op === "dismiss") {
    return profile.dismiss(b, p);
  } else if (op === "flags") {
    return profile.flags(b, p);
  } else if (op === "arcade") {
    return profile.arcade(b, p);
  } else if (op === "prefs") {
    return profile.prefs(b, p);
  } else if (op === "watch") {
    return profile.watch(b, p);
  } else if (op === "queue" || op === "auto") {
    await downloads.enqueue(b, op === "auto");
  } else if (op === "task" || op === "tasks") {
    await downloads.task(op, b);
  } else if (op === "clear") {
    await downloads.clear();
  } else if (op === "mpv" || op === "tracks") return player(op, b, p);
  else throw Error("Acción desconocida");
  return { ok: true };
});
const remoteConfig = path.join(data, "remote-host");
if (!process.env.MEGU_REMOTE_HOST && fs.existsSync(remoteConfig))
  process.env.MEGU_REMOTE_HOST = fs.readFileSync(remoteConfig, "utf8").trim();
function remoteEpisode(k: string) {
  const anime = items[+k.split(":")[0]];
  if (!anime) return;
  const local = !!files[k] && fs.existsSync(files[k]);
  const [, season, ep] = k.split(":").map(Number);
  if (!local && (season !== 1 || ep < 1 || aired(anime, ep) !== true)) return;
  return {
    key: k,
    title: anime.title.romaji,
    episode: display(items, k),
    local,
  };
}
const rows = (keys: string[]) => keys.flatMap((k) => remoteEpisode(k) || []);
const listenRemote = await remote(app, {
  library: () =>
    rows(
      Object.keys(files).sort((a, b) =>
        a.localeCompare(b, "es", { numeric: true }),
      ),
    ).filter((row) => row.local),
  explore: async (query) =>
    (await search(query))
      .slice(0, 15)
      .flatMap((anime) =>
        rows(
          episodes(items, anime, Object.keys(files)).filter((k) =>
            k.startsWith(anime.id + ":"),
          ),
        ),
      ),
  resume: () => {
    const p = profiles[active];
    return rows(
      resume(items, p, Object.keys(files), durations, online()).slice(0, 12),
    ).map((row) => ({
      ...row,
      progress: durations[row.key]
        ? Math.min(1, (p.watch[row.key]?.pos || 0) / durations[row.key])
        : 0,
    }));
  },
  marathon: (id) =>
    items[id]
      ? marathon(
          items,
          items[id],
          profiles[active],
          Object.keys(files),
          durations,
          online(),
        )
      : [],
  identify: remoteEpisode,
  async mobile(k) {
    const episode = remoteEpisode(k);
    if (!episode?.local || !(await local(k).catch(() => undefined))) return;
    const owner = owners[active],
      p = profiles[active];
    const progress = p.watch[k];
    return {
      file: () => local(k),
      position: progress?.seen ? 0 : progress?.pos || 0,
      save: (value) => profile.watch({ keys: [k], profile: owner, value }, p),
    };
  },
  art: path.join(data, "art"),
  queue,
  online,
  sleep: dozing,
  setSleep,
});
try {
  await app.listen({ host: "127.0.0.1", port });
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  if (await existingMegu()) alreadyRunning();
  console.error(
    "El puerto " + port + " está ocupado. Libéralo o elige otro con PORT.",
  );
  process.exit(1);
}

listenRemote?.();
console.log("Megu " + localUrl);
if (!process.env.MEGU_TEST || process.env.MEGU_SEASON) {
  void refreshSeason();
  setInterval(refreshSeason, 60000).unref();
  setInterval(() => void follow(), 10 * 60000).unref();
}
watchNetwork(() => Date.now() - looked < 15000 || workers.size > 0);
if (!process.env.MEGU_TEST) {
  const copy = () => {
    void dailyCopy().catch((e) => console.error("Copia diaria", e));
    try {
      saves(data).copy(today());
    } catch (e) {
      console.error("Copia de las partidas", e);
    }
  };
  copy();
  setInterval(copy, 36e5).unref();
  setTimeout(() => {
    void fillItems();
    void prepareSkips();
  }, 45000).unref();
}

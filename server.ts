import { lower } from "./arcade/scores.ts";
import {
  explain,
  get as download,
  Offline,
  online,
  probe as checkNetwork,
  watchNetwork,
} from "./net.ts";
import { playlist, type Queue, type Sleep } from "./queue.ts";
import { aniskip, chapters, type Skip } from "./skips.ts";
import { remote } from "./remote.ts";
import { gateway, mpvPath, session, expand } from "./streaming.ts";
import { jkCatalog, jkVariants, pick, type Variant } from "./jkanime.ts";
import { avStreams } from "./providers.ts";
import {
  complete,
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
} from "./series.ts";
import {
  discover,
  Quota,
  resolve,
  type Listing,
  type Offer,
} from "./providers.ts";
import type { Source } from "./model.ts";
import { backup, restored } from "./backup.ts";
import { saves } from "./saves.ts";
import { consoles } from "./consoles.ts";
import { volume } from "./volume.ts";
import { addList, entry } from "./merge-list.ts";
import Fastify from "fastify";
import statics from "@fastify/static";
import { news, open } from "./store.ts";
import { z } from "zod";
import fs from "node:fs";
import f from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";
import { execFile, spawn } from "node:child_process";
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
} from "./catalog.ts";
import {
  key,
  flag,
  progress,
  prefs,
  chessGame,
  game,
  name,
  number,
  source,
  fresh,
  merge,
  select,
  type Profile,
  today,
  upgrade,
} from "./model.ts";
import { browserData } from "./browser-data.ts";
import { energy, kiosk } from "./energy.ts";
import { consola } from "./consola.ts";
import { copies } from "./copias.ts";
import { shell } from "./shell.ts";
import { gamepads } from "./gamepads.ts";
import { identify } from "./identify.ts";
import { forgetQuota, transfer, type Job } from "./download.ts";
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
let nextOwner = owners.length;
const files = get<Record<string, string>>("files", {});
const jobs = get<Job[]>("jobs", []);
const workers = new Map<string, AbortController>();
let noted = 0;
const commit = () => {
  noted = Date.now();
  save("jobs", jobs);
};
for (const j of jobs)
  if (["Descargando", "Verificando"].includes(j.state)) j.state = "En cola";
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
const video = /\.(mp4|m4v|webm|mkv|avi|mov)$/i;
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
    (input) => {
      const { name } = z
        .object({ name: z.string().min(1).max(40) })
        .parse(input);
      // Se valida antes de crear un perfil nuevo.
      merge(fresh(name), input, "latest");
      let at = profiles.findIndex((p) => p.name === name);
      if (at < 0) {
        at = profiles.push(fresh(name)) - 1;
        owners.push(nextOwner++);
      }
      absorb(at, input, "latest");
    },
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
async function local(k: string) {
  const file = files[k];
  if (!file || !video.test(file) || (await f.realpath(file)) !== file)
    throw Error("Archivo no disponible");
  return file;
}
const safe = [
  "-protocol_whitelist",
  "file",
  "-format_whitelist",
  "mov,matroska,webm,avi",
];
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
const playable = new Map<string, { until: number; rows: Variant[] }>();
setInterval(() => {
  for (const [url, v] of playable)
    if (v.until < Date.now()) playable.delete(url);
}, 60000).unref();
// Mezcla unos datos importados con el perfil de esa posición.
function absorb(
  at: number,
  input: unknown,
  mode: "latest" | "keep" | "replace",
) {
  const list = restored(input),
    { name } = profiles[at];
  profiles[at] = merge(profiles[at], input, mode);
  // Se restauran los datos, no el nombre: podría repetirse con otro perfil.
  profiles[at].name = name;
  for (const a of list) items[a.id] ??= a;
  migrate();
  save("items", items);
  save("profiles", profiles);
  void (async () => {
    for (const a of list) await art(a);
  })();
}
// Pone en la cola lo elegido, o lo que ofrezca un proveedor.
async function enqueue(b: Record<string, unknown>, auto: boolean) {
  const id = number.parse(b.id),
    a = items[id];
  if (!a) throw Error("Ficha inexistente");
  const season = numbering(a).season;
  const pending: { k: string; s: Source; page?: string; sha1?: string }[] = [];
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
        page: ["AnimeAV1", "JKAnime"].includes(o.provider) ? o.url : undefined,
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
          await enqueue({ id: x.id, key: k }, true);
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
  if (op === "variants" || op === "stream") {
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
  }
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
    const at =
      b.index === undefined
        ? -1
        : z
            .int()
            .min(0)
            .max(profiles.length - 1)
            .parse(b.index);
    const n = b.name === undefined ? "" : name.parse(b.name);
    if (b.remove === true) {
      // El nombre confirma que la lista no cambió desde que se mostró.
      if (at < 0 || profiles[at].name !== n)
        throw Error("Perfil no encontrado");
      if (profiles.length === 1)
        throw Error("No puedes borrar el único perfil");
      profiles.splice(at, 1);
      owners.splice(at, 1);
      if (active === at) active = 0;
      else if (active > at) active--;
    } else if (n) {
      if (profiles.some((x, i) => x.name === n && i !== at))
        throw Error("Ya hay un perfil con ese nombre");
      if (at >= 0) profiles[at].name = n;
      else {
        active = profiles.push(fresh(n)) - 1;
        owners.push(nextOwner++);
      }
    } else if (at >= 0) active = at;
    else throw Error("Escribe un nombre");
    save("profiles", profiles);
    save("active", active);
  } else if (op === "import") {
    absorb(
      active,
      b.input,
      z.enum(["latest", "keep", "replace"]).parse(b.mode),
    );
  } else if (op === "list") {
    const entries = z.array(entry).min(1).max(5000).parse(b.entries),
      seen = z.boolean().parse(b.seen);
    const ids = [...new Set(entries.map((e) => e.mal))],
      groups = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) =>
        ids.slice(i * 50, (i + 1) * 50),
      ),
      media: Anime[] = [];
    // Primero se consulta todo: si algo falla, el perfil queda como estaba.
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (let ids; (ids = groups.shift());)
          media.push(...(await catalog("", false, ids, true)));
      }),
    );
    if (!profiles.includes(p)) throw Error("Ese perfil ya no existe");
    await f.writeFile(
      data + "/antes-importar-" + Date.now() + ".json",
      JSON.stringify(backup(p, items, Object.keys(files))),
      { mode: 0o600 },
    );
    for (const a of media) items[a.id] = a;
    const result = addList(p, entries, media, seen);
    save("items", items);
    save("profiles", profiles);
    return result;
  } else if (op === "sleep") {
    setSleep(b.value);
  } else if (op === "dismiss") {
    p.dismissed[number.parse(b.id)] = Date.now();
    save("profiles", profiles);
  } else if (op === "flags") {
    adopt(number.parse(b.id));
    p.flags[number.parse(b.id)] = flag.parse({
      ...(b.value as object),
      at: Date.now(),
    });
    save("profiles", profiles);
  } else if (op === "arcade") {
    if (b.chess !== undefined)
      p.arcade.chess = b.chess
        ? chessGame.parse({ ...(b.chess as object), at: Date.now() })
        : null;
    if (b.game) {
      const id = game.parse(b.game),
        old = p.arcade.best[id],
        stats = (p.arcade.stats[id] ??= { played: 0, won: 0 });
      stats.played++;
      if (b.won) stats.won++;
      if (b.value !== undefined) {
        const value = z.number().min(0).max(1e9).parse(b.value);
        if (old === undefined || (lower(id) ? value < old : value > old))
          p.arcade.best[id] = value;
      }
    }
    save("profiles", profiles);
  } else if (op === "prefs") {
    p.prefs = prefs.parse(b);
    save("profiles", profiles);
  } else if (op === "watch") {
    // El reproductor indica su perfil: puede cambiarse mientras el vídeo sigue abierto.
    const owner =
      b.profile === undefined
        ? p
        : profiles[owners.indexOf(z.int().parse(b.profile))];
    if (!owner) throw Error("Ese perfil ya no existe");
    const keys = z
      .array(key)
      .min(1)
      .max(5000)
      .parse(b.keys)
      .map((k) => legacy(items, k));
    for (const k of keys) {
      const [id, s, ep] = k.split(":").map(Number);
      if (
        !items[id] ||
        !ep ||
        s !== 1 ||
        (!files[k] && aired(items[id], ep) === false)
      )
        throw Error("Episodio no emitido o inválido");
    }
    const value = progress.parse({ ...(b.value as object), at: Date.now() });
    // El reproductor acumula el tiempo si un guardado se retrasa o falla.
    value.seconds = Math.min(900, value.seconds);
    const before = owner.watch[keys[0]];
    if (value.seconds || (keys.length === 1 && before?.seconds)) {
      const day = (owner.days[today()] ??= { seconds: 0, episodes: 0 });
      day.seconds += value.seconds;
      if (value.seen && !before?.seen) day.episodes++;
    }
    for (const k of keys)
      owner.watch[k] = {
        ...value,
        seconds: (owner.watch[k]?.seconds || 0) + value.seconds,
      };
    base.advance(profiles.indexOf(owner), owner, keys, today());
  } else if (op === "queue" || op === "auto") {
    await enqueue(b, op === "auto");
  } else if (op === "task" || op === "tasks") {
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
  } else if (op === "clear") {
    // Solo vacía la lista: los vídeos siguen en la biblioteca.
    for (let i = jobs.length - 1; i >= 0; i--)
      if (
        ["Completa", "Cancelada"].includes(jobs[i].state) &&
        !workers.has(jobs[i].key)
      )
        jobs.splice(i, 1);
    commit();
  } else if (op === "mpv" || op === "tracks") {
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
      mine = owners[active];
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
      base.advance(at, p, [k], today());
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
  } else throw Error("Acción desconocida");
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

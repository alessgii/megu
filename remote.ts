import Fastify, { type FastifyInstance } from "fastify";
import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { networkInterfaces } from "node:os";
import { z } from "zod";
import { key } from "./model.ts";

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("play"), key }),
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
});
// Sin máquinas virtuales, contenedores ni VPN: el celular no llega por ahí.
const virtual =
  /^(virbr|docker|podman|br-|veth|vmnet|vboxnet|tailscale|tun|tap|wg|zt)/;
const current = () =>
  Object.entries(networkInterfaces())
    .filter(([name]) => !virtual.test(name))
    .flatMap(([, list]) => list || [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
// La dirección escrita tiene preferencia. Si ya no existe se usa la de la red local actual.
export function chooseHost(host: string, addresses: string[]) {
  if (host === "0.0.0.0" || host.startsWith("127.") || addresses.includes(host))
    return host;
  return addresses.find((a) =>
    /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a),
  );
}
export async function remote(
  app: FastifyInstance,
  library: () => Episode[],
  explore: (query: string) => Promise<Episode[]>,
  identify: (key: string) => Episode | undefined,
  artDirectory: string,
) {
  if (!process.env.MEGU_REMOTE_HOST) {
    app.get("/remote-poll", async () => ({ enabled: false }));
    app.post("/remote-ended", async () => ({ handled: false }));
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
  const queue: Episode[] = [];
  let now: z.infer<typeof videoStatus> | null = null;
  let loading: string | null = null,
    failure = "",
    listening = false,
    problem = "Iniciando el control remoto…";
  function advanceQueue() {
    const episode = queue.shift();
    if (episode) pending.push({ action: "play", key: episode.key });
    return !!episode;
  }
  app.post("/remote-screen", async (req) => {
    const screen = z
      .object({
        video: videoStatus.nullable(),
        loading: key.nullable().default(null),
        error: z.string().max(500).default(""),
      })
      .parse(req.body);
    now = screen.video;
    loading = screen.loading;
    failure = screen.error;
    return { ok: true };
  });
  app.post("/remote-ended", async () => ({ handled: advanceQueue() }));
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
        "default-src 'none'; script-src 'self'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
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
  lan.get("/cover/:id", async (req, res) => {
    const id = z
      .string()
      .regex(/^\d{1,10}$/)
      .parse((req.params as { id: string }).id);
    const file = path.join(artDirectory, id + "cover.jpg");
    if (!existsSync(file)) return res.code(404).send();
    return res.type("image/jpeg").send(createReadStream(file));
  });
  for (const subset of ["latin", "latin-ext"]) {
    lan.get("/manrope-" + subset + ".woff2", async (_, reply) =>
      reply
        .type("font/woff2")
        .send(
          createReadStream(
            new URL(
              "./node_modules/@fontsource-variable/manrope/files/manrope-" +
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
      queue,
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
    const { action, key: episodeKey } = z
      .object({
        action: z.enum(["add", "remove", "up"]),
        key,
      })
      .parse(req.body);
    const index = queue.findIndex((episode) => episode.key === episodeKey);
    if (action === "add" && index === -1) {
      const episode = identify(episodeKey);
      if (!episode)
        return reply.code(404).send({ error: "Capítulo no disponible" });
      if (queue.length >= 100)
        return reply.code(409).send({ error: "La cola está llena" });
      queue.push(episode);
    } else if (action === "remove" && index >= 0) {
      queue.splice(index, 1);
    } else if (action === "up" && index > 0) {
      [queue[index - 1], queue[index]] = [queue[index], queue[index - 1]];
    }
    return { ok: true };
  });
  lan.get("/library", async () => ({ files: library() }));
  lan.post("/command", async (req, res) => {
    const parsed = command.safeParse(req.body);
    if (!parsed.success) return res.code(400).send({ error: "Orden inválida" });
    const value = parsed.data;
    if (Date.now() - lastScreen > 4000)
      return res
        .code(409)
        .send({ error: "Abre MEGU en la pantalla del mini PC" });
    if (value.action === "play" && !identify(value.key))
      return res.code(404).send({ error: "Episodio no disponible" });
    if (pending.length >= 20)
      return res
        .code(429)
        .send({ error: "Espera a que responda el reproductor" });
    if (value.action === "next" && advanceQueue()) return { ok: true };
    if (value.action === "play") {
      const index = queue.findIndex((episode) => episode.key === value.key);
      if (index !== -1) queue.splice(index, 1);
    }
    pending.push(value);
    return { ok: true };
  });
  await lan.ready();
  function report(text: string) {
    if (text !== problem) console.error("Control remoto ·", text);
    problem = text;
  }
  function listen(address: string) {
    const failed = (error: NodeJS.ErrnoException) =>
      report(
        error.code === "EADDRINUSE"
          ? "El puerto " + port + " está ocupado por otro programa."
          : "No se pudo iniciar el control remoto (" + error.code + ").",
      );
    lan.server.once("error", failed);
    lan.server.listen({ host: address, port }, () => {
      lan.server.off("error", failed);
      bound = address;
      listening = true;
      problem = "";
    });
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
    setInterval(check, 15000).unref();
  };
}

const icon = (paths: string) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  paths +
  "</svg>";
const playIcon = icon('<path d="m8 5 12 7-12 7z"/>');
const pauseIcon = icon('<path d="M9 5v14M15 5v14" stroke-width="3"/>');
const searchIcon = icon(
  '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
);
const libraryIcon = icon(
  '<path d="M4 4h4v16H4zM10 4h4v16h-4zM15 5l4-1 4 15-4 1z"/>',
);
const fullscreenIcon = icon('<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>');

const html = `<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MEGU · Control remoto</title>
<style>
@font-face{font-family:"Manrope Variable";src:url(/manrope-latin.woff2) format("woff2");font-weight:200 800;font-display:block}
@font-face{font-family:"Manrope Variable";src:url(/manrope-latin-ext.woff2) format("woff2");font-weight:200 800;font-display:block;unicode-range:U+0100-02FF,U+1E00-1EFF}
:root{color-scheme:dark;font:16px "Manrope Variable";background:#101015;color:#f8f5fa}
*{box-sizing:border-box;font-family:"Manrope Variable"!important}body{margin:0 auto;max-width:740px;padding:20px 14px 28px}
h1,h2,p{margin:0}h2{font-size:1.12rem}.heading,header,.row{display:flex;align-items:center;gap:12px;justify-content:space-between}
header{margin-bottom:16px}.brand{display:flex;gap:10px;align-items:center}.logo{color:#ff4786;width:34px}.brand strong{font-family:"Manrope Variable"!important;font-size:1.45rem;font-weight:900;letter-spacing:-.055em}.brand small{display:block}
small,.muted,#clock,#notice{color:#b8b1c0}.chip{color:#b8b1c0;background:#24232c;padding:8px 12px;border-radius:30px;font-size:.75rem}
.chip::before{content:"";display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%;background:#82798c}
.chip[data-on=true]::before{background:#50df87}
button,input{font:inherit;color:inherit;background:#24232d;border:1px solid #393742;border-radius:10px;padding:9px 11px}
button{cursor:pointer;min-height:44px}button:focus-visible,input:focus-visible{outline:2px solid #ff6698}
button:hover{background:#34303b}.primary,nav button[aria-selected=true]{background:linear-gradient(140deg,#b3285e,#a8216a);border-color:#c64a82;color:white}
nav,.panel{background:#19191f;border:1px solid #35323f;border-radius:15px;padding:12px}
nav{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:18px;padding:6px}nav button{display:grid;place-items:center;background:transparent;border-color:transparent;min-height:55px;padding:8px 4px}nav svg{width:30px;height:30px}#toggle,.icon-button{display:grid;place-items:center}#toggle svg,.icon-button svg{width:25px;height:25px}
section,.panel{margin-top:14px}.heading{margin-bottom:10px}
#quick,.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
#quick{grid-auto-flow:column;grid-template-columns:none;grid-auto-columns:clamp(128px,38vw,162px);overflow:auto;padding-bottom:4px}
.card{display:block;text-align:left;padding:0;overflow:hidden}.card strong,.card small{display:block;margin:6px 9px}.card strong{font-size:.86rem;line-height:1.3}
.cover{display:block;width:100%;aspect-ratio:2/1;object-fit:cover;object-position:center 30%;background:linear-gradient(135deg,#462837,#2d223f)}
.now{display:grid;grid-template-columns:104px 1fr;gap:12px;align-items:center}.now .cover{border-radius:9px}
.now strong{display:block}.eyebrow{font-size:.7rem;color:#ff709f;font-weight:800;text-transform:uppercase}
#progress,#volume-slider{accent-color:#eb3f82;margin:6px 0 0;padding:0}#volume-slider{display:block}.controls{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:12px 0}.controls button{font-size:.82rem;padding:7px}
.queue-item,.episode{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;gap:6px;padding:8px 0;border-top:1px solid #373440}.episode{grid-template-columns:minmax(0,1fr) auto auto}
.queue-item p,.episode p{font-size:.82rem}.queue-item button,.episode button{font-size:.78rem;padding:6px 9px}
input{width:100%;margin-bottom:8px}#notice{position:sticky;bottom:0;background:#211c27;padding:8px 10px;border-radius:8px;font-size:.85rem}#notice:empty{display:none}
[hidden]{display:none!important}
</style>
<header><div class="brand"><svg class="logo" viewBox="0 0 36 36" aria-hidden="true"><path d="M8 5l22 13L8 31z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/></svg><div><strong>MEGU</strong><small>Control remoto</small></div></div><span id="connection" class="chip">Pantalla desconectada</span></header>
<nav aria-label="Navegación"><button data-page="player" aria-label="Reproductor" title="Reproductor" aria-selected="true">${playIcon}</button><button data-page="explore" aria-label="Explorar" title="Explorar" aria-selected="false">${searchIcon}</button><button data-page="library" aria-label="Biblioteca" title="Biblioteca" aria-selected="false">${libraryIcon}</button></nav>
<main>
<div id="player">
<section><div class="heading"><h2>Exploración rápida</h2><button data-page="library">Ver todo</button></div><div id="quick"></div></section>
<section class="panel" aria-label="Reproductor">
<div class="now"><img id="now-cover" class="cover" alt="" hidden><div id="now-description"><p class="eyebrow" id="activity">Reproductor</p><strong id="now-title">Elige un capítulo</strong><small id="now-episode"></small></div></div>
<input type="range" id="progress" min="0" max="1" step="0.001" value="0" aria-label="Posición del vídeo"><small id="clock">0:00 / 0:00</small>
<div id="buttons" class="controls"><button data-action="back">−10 s</button><button class="primary" data-action="toggle" id="toggle" aria-label="Continuar" title="Continuar">${playIcon}</button><button data-action="forward">+10 s</button><button data-action="down">Volumen −</button><button data-action="next">Siguiente</button><button data-action="up">Volumen +</button></div>
<div class="row"><label><small id="volume">Volumen</small><input type="range" id="volume-slider" min="0" max="1" step="0.01" value="1" aria-label="Volumen"></label><button class="icon-button" data-command="fullscreen" aria-label="Pantalla completa" title="Pantalla completa">${fullscreenIcon}</button><button data-command="close">Cerrar vídeo</button></div>
</section>
<section class="panel"><div class="heading"><h2>En la cola</h2><small id="queue-count"></small></div><div id="queue"></div></section>
</div>
<div id="browse" hidden><div class="heading"><h2 id="browse-title"></h2><button id="reload">Actualizar</button></div>
<input id="search" type="search" aria-label="Buscar serie" placeholder="Buscar serie"><small id="search-info" role="status"></small>
<section class="grid" id="cards"></section></div>
<section id="detail" class="panel" hidden><div class="heading"><h2 id="title"></h2><button id="back">Volver</button></div><div id="episodes"></div></section>
<p id="notice" role="status"></p>
</main><script src="/remote.js" defer></script></html>`;

const script = `
const playIcon = ${JSON.stringify(playIcon)};
const pauseIcon = ${JSON.stringify(pauseIcon)};
const get = id => document.getElementById(id);
let page = "player", selected = null, local = [], found = [], searchVersion = 0, queueSignature = "", lastError = "";
let searchTimer;
const notice = value => { get("notice").textContent = value; };
async function api(url, body) {
  const response = await fetch(url, body ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {});
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "No se pudo conectar con MEGU");
  return data;
}
const run = fn => async () => {try {await fn()} catch(error){notice(error.message)}};
function button(label, action, description) {
  const element = document.createElement("button");
  element.textContent = label;
  if (description) element.setAttribute("aria-label", description);
  element.onclick = run(action);
  return element;
}
async function send(action, key) {
  await api("/command", {action,key});
  notice(action === "play" ? "Capítulo enviado a la pantalla" : "Orden enviada");
}
async function changeQueue(action, key) {
  await api("/queue", {action,key});
  await refresh();
  if (action === "add") notice("Capítulo añadido a la cola");
}
const image = id => {
  const element = document.createElement("img");
  element.className = "cover";
  element.src = "/cover/" + id;
  element.alt = "";
  element.loading = "lazy";
  element.onerror = () => {
    const fallback = document.createElement("div");
    fallback.className = "cover";
    element.replaceWith(fallback);
  };
  return element;
};
function group(files) {
  const shows = new Map();
  for (const file of files) {
    const id = file.key.split(":")[0];
    if (!shows.has(id)) shows.set(id, {id,title:file.title,episodes:[]});
    shows.get(id).episodes.push(file);
  }
  return [...shows.values()];
}
function card(show) {
  const element = button("", () => {selected = show; render();});
  element.className = "card";
  const title = document.createElement("strong");
  title.textContent = show.title;
  const count = document.createElement("small");
  count.textContent = show.episodes.length + " capítulos";
  element.append(image(show.id), title, count);
  return element;
}
function render() {
  get("player").hidden = page !== "player" || !!selected;
  get("browse").hidden = page === "player" || !!selected;
  get("detail").hidden = !selected;
  document.querySelectorAll("nav button").forEach(tab => tab.setAttribute("aria-selected", String(tab.dataset.page === page)));
  if (selected) {
    get("title").textContent = selected.title;
    get("episodes").replaceChildren(...selected.episodes.map(file => {
      const row = document.createElement("div");
      row.className = "episode";
      const text = document.createElement("p");
      text.textContent = file.episode + (file.local ? " · Descargado" : " · En línea");
      row.append(text, button("▶", () => send("play",file.key), "Reproducir " + file.episode), button("+ Cola", () => changeQueue("add",file.key)));
      return row;
    }));
    return;
  }
  if (page === "player") {
    get("quick").replaceChildren(...group(local).slice(0,8).map(card));
    return;
  }
  get("browse-title").textContent = page === "explore" ? "Explorar" : "Biblioteca";
  const q = get("search").value.trim().toLowerCase();
  const rows = q && page === "explore" ? found : local.filter(file => file.title.toLowerCase().includes(q));
  get("cards").replaceChildren(...group(rows).map(card));
}
function search() {
  clearTimeout(searchTimer);
  const version = ++searchVersion;
  const q = get("search").value.trim();
  found = local.filter(file => file.title.toLowerCase().includes(q.toLowerCase()));
  get("search-info").textContent = page === "explore" && q ? "Buscando en línea…" : "";
  render();
  if (page === "explore" && q) searchTimer = setTimeout(async () => {
    try {
      const result = await api("/explore?q=" + encodeURIComponent(q));
      if (version !== searchVersion) return;
      const combined = new Map(found.map(row => [row.key,row]));
      for (const row of result.files) combined.set(row.key,row);
      found = [...combined.values()];
      get("search-info").textContent = result.online ? (found.length ? "Resultados de AniList y biblioteca" : "Sin resultados") : (found.length ? "Sin conexión a AniList · biblioteca local" : "Sin conexión a AniList · sin resultados locales");
    } catch {
      if (version !== searchVersion) return;
      get("search-info").textContent = "Búsqueda en línea no disponible · biblioteca local";
    }
    render();
  },400);
}
function time(seconds) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2,"0");
}
async function refresh() {
  const { connected, video, queue, loading, error } = await api("/status");
  get("connection").textContent = connected ? "Pantalla en línea" : "Pantalla desconectada";
  get("connection").dataset.on = String(connected);
  get("now-title").textContent = loading?.title || video?.episode?.title || "Elige un capítulo";
  get("now-episode").textContent = loading?.episode || video?.episode?.episode || "";
  get("activity").textContent = loading ? "Buscando fuente…" : video ? (video.paused ? "En pausa" : "Reproduciendo") : "Reproductor";
  if (error && error !== lastError) notice(error);
  lastError = error;
  const pause = video && !video.paused;
  get("toggle").innerHTML = pause ? pauseIcon : playIcon;
  get("toggle").title = pause ? "Pausa" : "Continuar";
  get("toggle").setAttribute("aria-label", get("toggle").title);
  const cover = get("now-cover");
  const coverId = (loading || video)?.key.split(":")[0];
  if (coverId && cover.getAttribute("src") !== "/cover/" + coverId) cover.src = "/cover/" + coverId;
  cover.hidden = !coverId;
  get("now-description").style.gridColumn = coverId ? "" : "1 / -1";
  if (document.activeElement !== get("progress")) get("progress").value = video?.duration ? video.pos / video.duration : 0;
  get("progress").disabled = !video?.duration;
  get("volume-slider").disabled = !video;
  if (document.activeElement !== get("volume-slider")) get("volume-slider").value = video?.volume ?? 1;
  get("clock").textContent = time(video?.pos || 0) + " / " + time(video?.duration || 0);
  get("volume").textContent = video ? "Volumen " + Math.round(video.volume * 100) + "%" : "Volumen";
  const signature = queue.map(file => file.key).join(",");
  if (signature === queueSignature && get("queue").firstChild) return;
  queueSignature = signature;
  get("queue-count").textContent = queue.length + " capítulos";
  get("queue").replaceChildren(...queue.map(file => {
    const row = document.createElement("div");
    row.className = "queue-item";
    const text = document.createElement("p");
    text.textContent = file.title + " · " + file.episode;
    row.append(text,button("▶",()=>send("play",file.key),"Reproducir ahora"),button("↑",()=>changeQueue("up",file.key),"Subir en la cola"),button("×",()=>changeQueue("remove",file.key),"Quitar de la cola"));
    return row;
  }));
  if (!queue.length) get("queue").textContent = "Añade capítulos desde una serie";
}
const load = run(async () => {local = (await api("/library")).files; search(); await refresh();});
document.querySelectorAll("[data-page]").forEach(tab => tab.onclick = () => {page = tab.dataset.page; selected = null; get("search").value = ""; search()});
get("back").onclick = () => {selected = null; render()};
get("search").oninput = search;
get("reload").onclick = load;
get("buttons").onclick = event => {const action = event.target.closest("button")?.dataset.action; if (action) void run(() => send(action))()};
document.querySelector("[data-command=close]").onclick = run(() => send("close"));
document.querySelector("[data-command=fullscreen]").onclick = run(() => send("fullscreen"));
for (const [id,action] of [["progress","seek"],["volume-slider","volume"]]) {
  get(id).onchange = run(async () => {
    await api("/command",{action,value:Number(get(id).value)});
    get(id).blur();
  });
}
void load();
setInterval(() => void refresh().catch(() => {
  get("connection").textContent = "Sin conexión";
  get("connection").dataset.on = "false";
}), 1500);
`;

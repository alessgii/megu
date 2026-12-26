const icon = (paths: string) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  paths +
  "</svg>";
const icons = {
  play: icon('<path d="m8 5 12 7-12 7z" fill="currentColor"/>'),
  pause: icon('<path d="M9 5v14M15 5v14" stroke-width="4"/>'),
  home: icon('<path d="m8 5 12 7-12 7z"/>'),
  search: icon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>'),
  library: icon('<path d="M4 4h4v16H4zM10 4h4v16h-4zM15 5l4-1 4 15-4 1z"/>'),
  full: icon('<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>'),
  back: icon(
    '<path d="M4 5v5h5"/><path d="M4.6 10A8 8 0 1 1 4 13"/><text x="12" y="16" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">10</text>',
  ),
  ahead: icon(
    '<path d="M20 5v5h-5"/><path d="M19.4 10A8 8 0 1 0 20 13"/><text x="12" y="16" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">10</text>',
  ),
  next: icon(
    '<path d="m5 5 10 7-10 7z" fill="currentColor"/><path d="M19 5v14"/>',
  ),
  sound: icon(
    '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  ),
  mute: icon('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9.5 5 5m0-5-5 5"/>'),
  moon: icon('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>'),
  close: icon('<path d="m6 6 12 12M18 6 6 18"/>'),
  up: icon('<path d="m6 14 6-6 6 6"/>'),
  add: icon('<path d="M4 7h11M4 12h11M4 17h6M18 13v8M14 17h8"/>'),
  marathon: icon(
    '<path d="M7 8.5a3.5 3.5 0 1 0 0 7c3.5 0 6.5-7 10-7a3.5 3.5 0 1 1 0 7c-3.5 0-6.5-7-10-7z"/>',
  ),
  left: icon('<path d="M15 5l-7 7 7 7"/>'),
};

export const html = `<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0b0c10">
<title>MEGU · Control remoto</title>
<style>
@font-face{font-family:"Manrope Variable";src:url(/manrope-latin.woff2) format("woff2");font-weight:200 800;font-display:block}
@font-face{font-family:"Manrope Variable";src:url(/manrope-latin-ext.woff2) format("woff2");font-weight:200 800;font-display:block;unicode-range:U+0100-02FF,U+1E00-1EFF}
:root{color-scheme:dark;font:16px "Manrope Variable",sans-serif;background:#0b0c10;color:#f8f5fa;--a:#ff4059;--line:#ffffff1a}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0 auto;max-width:620px;padding:14px 16px calc(100px + env(safe-area-inset-bottom))}
h1,h2,p{margin:0}h2{font-size:1.1rem;letter-spacing:-.02em}small{color:#a7a8b1}
button,input,select{font:inherit;color:inherit;border:0;background:none}
button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 14px;border-radius:12px;font-weight:700;cursor:pointer;touch-action:manipulation;transition:background .15s,scale .1s}
button:active{scale:.96}button:disabled{opacity:.35}
:is(button,input,select):focus-visible{outline:2px solid #ff8291;outline-offset:2px}
svg{width:24px;height:24px;flex:none}
[hidden]{display:none!important}
header{display:flex;align-items:center;gap:10px;margin-bottom:16px}
header svg{width:34px;height:30px;color:var(--a)}header strong{font-size:1.6rem;font-weight:800;letter-spacing:-.06em}
.chip{margin-left:auto;display:flex;align-items:center;gap:8px;padding:8px 13px;border-radius:30px;background:#1a1b22;color:#c9c9d1;font-size:.78rem;font-weight:700}
.chip::before{content:"";width:8px;height:8px;border-radius:50%;background:#82798c}.chip[data-on=true]::before{background:#50df87}
#stage{position:relative;isolation:isolate;overflow:hidden;border-radius:22px;background:#16171e;border:1px solid var(--line)}
#art{display:block;width:100%;aspect-ratio:16/8;object-fit:cover;object-position:center 25%;background:linear-gradient(135deg,#462837,#22182f)}
#stage::after{content:"";position:absolute;z-index:-1;inset:0}
.body{position:relative;margin-top:-64px;padding:64px 18px 18px;background:linear-gradient(transparent,#16171e 64px)}
.eyebrow{font-size:.72rem;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:#ff7587}
#title{display:block;margin:3px 0 1px;font-size:1.28rem;font-weight:800;line-height:1.25}
.seek{margin-top:14px}.times{display:flex;justify-content:space-between;font-size:.78rem;color:#a7a8b1;font-variant-numeric:tabular-nums}
input[type=range]{appearance:none;width:100%;height:30px;margin:0;background:none;cursor:pointer;--v:0%}
input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:6px;background:linear-gradient(90deg,var(--a) var(--v),#ffffff2b var(--v))}
input[type=range]::-moz-range-track{height:6px;border-radius:6px;background:linear-gradient(90deg,var(--a) var(--v),#ffffff2b var(--v))}
input[type=range]::-webkit-slider-thumb{appearance:none;width:20px;height:20px;margin-top:-7px;border-radius:50%;background:#fff}
input[type=range]::-moz-range-thumb{width:20px;height:20px;border:0;border-radius:50%;background:#fff}
input:disabled{opacity:.4}
.keys{display:flex;align-items:center;justify-content:space-between;margin:10px 0 14px}
.keys button{width:58px;height:58px;padding:0;border-radius:50%}.keys svg{width:30px;height:30px}
.keys #toggle{width:78px;height:78px;background:var(--a);color:#fff}.keys #toggle svg{width:36px;height:36px}
.sound{display:flex;align-items:center;gap:6px}.sound button{padding:0 8px}.sound small{min-width:46px;text-align:right;white-space:nowrap}
.extra{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}
.extra>*{min-width:0;min-height:50px;padding:0 8px;border-radius:12px;background:#22232c;font-size:.84rem;font-weight:700}
.extra label{display:flex;align-items:center;justify-content:center;gap:7px;position:relative}
.extra select{position:absolute;inset:0;width:100%;opacity:0;cursor:pointer}option{background:#22232c}
.on{background:#4a2430!important;color:#ffb3bd}
#skip{width:100%;margin-top:12px;min-height:54px;background:#fff;color:#111;font-size:1rem}
section{margin-top:24px}.head{display:flex;align-items:center;justify-content:space-between;min-height:46px}.head button{color:#c9c9d1;font-size:.85rem;padding:0 6px}
.rail{display:flex;gap:12px;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:2px 16px}
.card{display:block;flex:0 0 210px;padding:0;text-align:left;min-width:0}
.pic{position:relative;display:block;overflow:hidden;border-radius:12px;background:#22232c}
.pic img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.pic i{position:absolute;left:0;bottom:0;height:4px;background:var(--a)}
.card strong,.card small,.item strong,.item small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.card strong{margin:8px 0 2px;font-size:.92rem}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px 12px;margin-top:14px}.grid .pic img{aspect-ratio:.7}
.item{display:flex;align-items:center;gap:12px;padding:9px 0;border-top:1px solid var(--line)}
.item img{width:92px;aspect-ratio:16/9;object-fit:cover;border-radius:9px;background:#22232c}.item>div{flex:1;min-width:0}
.item button{min-width:44px;padding:0 10px;background:#22232c}.item button svg{width:20px;height:20px}
.empty{padding:16px 0;color:#a7a8b1;line-height:1.5}
#search{width:100%;height:52px;padding:0 18px;border-radius:14px;background:#1a1b22;border:1px solid var(--line)}
#mobile-dialog{width:min(94vw,650px);padding:16px;border:1px solid var(--line);border-radius:16px;color:inherit;background:#1a1b22}#mobile-dialog::backdrop{background:#000b}#mobile-video{width:100%;margin:12px 0;background:#000;max-height:65vh}#mobile-note{color:#c9c9d1}
#info{display:block;min-height:1.4em;margin-top:10px}
#showtop{display:flex;gap:16px;align-items:end;margin-bottom:16px}#showtop img{width:104px;aspect-ratio:.7;object-fit:cover;border-radius:12px;background:#22232c}
#showtop h2{font-size:1.3rem;margin-bottom:12px}.primary{background:var(--a);color:#fff}
nav{position:fixed;z-index:3;left:0;right:0;bottom:0;display:flex;justify-content:center;gap:6px;padding:8px 14px calc(8px + env(safe-area-inset-bottom));background:#121319f2;border-top:1px solid var(--line);backdrop-filter:blur(18px)}
nav button{flex:0 1 190px;flex-direction:column;gap:2px;min-height:54px;font-size:.72rem;color:#a7a8b1}nav [aria-selected=true]{color:#fff;background:#ff40592e}nav [aria-selected=true] svg{color:var(--a)}
#mini{position:fixed;z-index:2;left:10px;right:10px;bottom:calc(78px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:10px;max-width:600px;margin:auto;padding:8px;border-radius:14px;background:#24252ef7;border:1px solid var(--line);box-shadow:0 10px 30px #000a}
#mini>button:first-child{flex:1;min-width:0;justify-content:flex-start;padding:0 8px;text-align:left}#mini span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#notice{position:fixed;z-index:4;left:50%;translate:-50%;top:14px;width:max-content;max-width:92vw;padding:12px 18px;border-radius:12px;background:#2b2c36;border:1px solid #ffffff2b;box-shadow:0 12px 40px #000c;font-weight:700;font-size:.9rem}#notice:empty{display:none}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
<header><svg viewBox="0 0 40 34" aria-hidden="true"><path fill="currentColor" d="M0 31 7 3h7l6 13 7-13h7l6 28H30l-3-13-7 14-7-14-3 13Z"/></svg><strong>megu</strong><span id="connection" class="chip" role="status">Conectando…</span></header>
<main>
<div id="player">
<div id="stage"><img id="art" alt="" hidden><div class="body" id="body">
<p class="eyebrow" id="activity">Listo</p><strong id="title">Elige qué ver</strong><small id="episode"></small>
<div id="deck">
<div class="seek"><input type="range" id="progress" min="0" max="1" step="0.001" value="0" aria-label="Posición del vídeo"><div class="times"><span id="clock">0:00</span><span id="remaining"></span></div></div>
<div class="keys"><button data-action="mute" id="mute" aria-label="Silenciar">${icons.sound}</button><button data-action="back" aria-label="Retroceder 10 segundos">${icons.back}</button><button data-action="toggle" id="toggle" aria-label="Continuar">${icons.play}</button><button data-action="forward" aria-label="Avanzar 10 segundos">${icons.ahead}</button><button data-action="next" aria-label="Siguiente capítulo">${icons.next}</button></div>
<div class="sound">${icons.sound}<input type="range" id="volume" min="0" max="1" step="0.01" value="1" aria-label="Volumen"><small id="loud"></small></div>
<button id="skip" data-action="skip" hidden></button>
<div class="extra"><button data-action="fullscreen">${icons.full} Pantalla</button><label id="sleepbox">${icons.moon}<span id="sleeping">Dormir</span><select id="sleep" aria-label="Temporizador para dormir"><option value="off">Sin temporizador</option><option value="episode">Al acabar el capítulo</option><option value="15">En 15 minutos</option><option value="30">En 30 minutos</option><option value="60">En 1 hora</option><option value="90">En 1 hora y media</option></select></label><button data-action="close">${icons.close} Cerrar</button></div>
</div></div></div>
<section id="resumebox"><div class="head"><h2>Continuar viendo</h2></div><div class="rail" id="resume"></div></section>
<section><div class="head"><h2 id="queuetitle">En la cola</h2><button id="clear" hidden>Vaciar</button></div><div id="queue"></div></section>
</div>
<div id="browse" hidden><input id="search" type="search" aria-label="Buscar serie" autocomplete="off"><small id="info" role="status"></small><div class="grid" id="shows"></div></div>
<div id="detail" hidden><button id="back" style="padding:0 8px 0 0">${icons.left} Volver</button><div id="showtop"></div><div id="episodes"></div></div>
<dialog id="mobile-dialog" aria-labelledby="mobile-title">
  <div class="head"><strong id="mobile-title"></strong><button id="mobile-close" aria-label="Cerrar vídeo en este dispositivo">${icons.close}</button></div>
  <video id="mobile-video" controls playsinline preload="metadata"></video>
  <p id="mobile-note" role="status"></p>
</dialog>
</main>
<div id="mini" hidden><button id="minitext"><span></span></button><button data-action="toggle" id="minitoggle" aria-label="Pausa"></button></div>
<nav aria-label="Navegación"><button data-page="player" aria-selected="true">${icons.home}Reproductor</button><button data-page="explore" aria-selected="false">${icons.search}Explorar</button><button data-page="library" aria-selected="false">${icons.library}Biblioteca</button></nav>
<p id="notice" role="status"></p>
<script src="/remote.js" defer></script></html>`;

export const script = `
const icons = ${JSON.stringify(icons)};
const get = id => document.getElementById(id);
let page = "player", show = null, local = [], found = [], version = 0, shape = "", lastError = "", status = null, timer, hush, scroll = 0;
const holding = new Set();
const notice = text => { get("notice").textContent = text; clearTimeout(hush); hush = setTimeout(() => get("notice").textContent = "", 3200); };
async function api(url, body) {
  const r = await fetch(url, body ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)} : {});
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "No se pudo conectar con MEGU");
  return data;
}
const run = fn => async (...args) => { try { await fn(...args) } catch (e) { notice(e instanceof TypeError ? "MEGU no responde. ¿Sigues en el mismo Wi-Fi?" : e.message) } };
const buzz = () => navigator.vibrate?.(12);
const command = async (action, extra) => { buzz(); await api("/command", {action, ...extra}); setTimeout(tick, 250); };
const el = (tag, props, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const image = (kind, id) => { const e = el("img", {src:"/" + kind + "/" + id, alt:"", loading:"lazy"}); e.onerror = () => e.style.visibility = "hidden"; return e; };
function button(html, label, action, name) {
  const e = el("button", {className:name || "", innerHTML:html, title:label});
  e.setAttribute("aria-label", label);
  e.onclick = run(action);
  return e;
}
const id = row => row.key.split(":")[0];
const time = s => { const two = n => String(Math.floor(n)).padStart(2,"0"); return s >= 3600 ? Math.floor(s/3600) + ":" + two(s%3600/60) + ":" + two(s%60) : Math.floor(s/60) + ":" + two(s%60); };
const play = async row => { await command("play", {key:row.key}); notice("Abriendo " + row.episode + " en la pantalla"); go("player"); };
let mobile;
let writes = Promise.resolve();
const mobileDialog = get("mobile-dialog"), mobileVideo = get("mobile-video");
function mobileProgress(seen = false) {
  if (!mobile || !mobileVideo.readyState || !mobileVideo.currentTime) return;
  const { token } = mobile;
  const pos = mobileVideo.currentTime;
  const finished = seen || mobileVideo.ended;
  writes = writes.then(async () => {
    const r = await fetch("/mobile/progress", {
      method:"POST", headers:{"Content-Type":"application/json"}, keepalive:true,
      body:JSON.stringify({token,pos,seen:finished}),
    });
    if (!r.ok) throw new Error("No se pudo guardar el progreso");
  }).catch(() => {
    if (mobile?.token === token && !mobileVideo.error)
      get("mobile-note").textContent = "No se pudo guardar el progreso.";
  });
}
async function watchHere(row) {
  const session = await api("/mobile/session", {key:row.key});
  mobile = session;
  get("mobile-title").textContent = row.title + " · " + row.episode;
  get("mobile-note").textContent = "";
  mobileDialog.showModal();
  mobileVideo.src = session.url;
  void mobileVideo.play().catch(() => {});
}
mobileVideo.onloadedmetadata = () => {
  if (mobile?.position && mobile.position < mobileVideo.duration)
    mobileVideo.currentTime = mobile.position;
};
mobileVideo.onerror = () => {
  if (mobile) get("mobile-note").textContent = "El navegador no pudo reproducir este archivo. Puedes enviarlo a la TV.";
};
mobileVideo.onpause = () => mobileProgress();
mobileVideo.onended = () => mobileProgress(true);
setInterval(() => { if (mobile && !mobileVideo.paused) mobileProgress(); },5000);
window.addEventListener("pagehide", () => mobileProgress());
get("mobile-close").onclick = () => mobileDialog.close();
mobileDialog.onclose = () => {
  mobileProgress();
  mobile = undefined;
  mobileVideo.pause();
  mobileVideo.removeAttribute("src");
  mobileVideo.load();
};
const enqueue = async (action, row) => { buzz(); await api("/queue", {action, key:row && row.key}); if (action === "add") notice(row.episode + " añadido a la cola"); await tick(); };
function group(rows) {
  const shows = new Map();
  for (const row of rows) {
    if (!shows.has(id(row))) shows.set(id(row), {id:id(row), title:row.title, episodes:[]});
    shows.get(id(row)).episodes.push(row);
  }
  return [...shows.values()];
}
function go(next, series = null) {
  if (series && !show) scroll = scrollY;
  const returning = show && !series;
  page = next; show = series;
  render();
  scrollTo(0, returning ? scroll : 0);
  if (page === "player") void home();
}
function render() {
  get("player").hidden = page !== "player" || !!show;
  get("browse").hidden = page === "player" || !!show;
  get("detail").hidden = !show;
  document.querySelectorAll("nav button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.page === page)));
  mini();
  if (show) {
    const actions = el("div", {}, el("h2", {textContent:show.title}));
    actions.append(button(icons.marathon + "Ver en maratón", "Ver en modo maratón", async () => { await command("marathon", {id:Number(show.id)}); notice("Maratón en marcha"); go("player"); }, "primary"));
    get("showtop").replaceChildren(image("cover", show.id), actions);
    get("episodes").replaceChildren(...show.episodes.map(row => el("div", {className:"item"},
      el("div", {}, el("strong", {textContent:row.episode}), el("small", {textContent:row.local ? "Descargado" : "En línea"})),
      button(icons.add, "Añadir " + row.episode + " a la cola", () => enqueue("add", row)),
      ...(row.local ? [button("Ver aquí", "Ver aquí " + row.episode, () => watchHere(row))] : []),
      button(icons.play, "Reproducir " + row.episode, () => play(row)))));
    return;
  }
  if (page === "player") return;
  const q = get("search").value.trim().toLowerCase();
  get("search").placeholder = page === "explore" ? "Buscar cualquier anime" : "Buscar en lo descargado";
  const rows = q && page === "explore" ? found : local.filter(row => row.title.toLowerCase().includes(q));
  const shows = group(rows);
  get("shows").replaceChildren(...shows.map(s => {
    const e = el("button", {className:"card"}, el("span", {className:"pic"}, image("cover", s.id)), el("strong", {textContent:s.title}), el("small", {textContent:s.episodes.length + (s.episodes.length === 1 ? " capítulo" : " capítulos")}));
    e.onclick = () => go(page, s);
    return e;
  }));
  if (!q) get("info").textContent = page === "explore" ? "Escribe un título para buscarlo en AniList. Esto es lo que ya tienes:" : shows.length ? "Descargado en la computadora" : "No hay nada descargado todavía";
}
function search() {
  clearTimeout(timer);
  const mine = ++version, q = get("search").value.trim();
  found = local.filter(row => row.title.toLowerCase().includes(q.toLowerCase()));
  const remote = page === "explore" && q && status?.online !== false;
  get("info").textContent = !q ? "" : remote ? "Buscando…" : page === "explore" ? "Sin conexión a internet: solo lo descargado" : "";
  render();
  if (remote) timer = setTimeout(async () => {
    try {
      const r = await api("/explore?q=" + encodeURIComponent(q));
      if (mine !== version) return;
      found = [...new Map([...found, ...r.files].map(row => [row.key,row])).values()];
      get("info").textContent = found.length ? (r.online ? "" : "AniList no contesta: solo lo descargado") : "Sin resultados";
    } catch { if (mine !== version) return; get("info").textContent = "La búsqueda no está disponible ahora"; }
    render();
  }, 400);
}
function mini() {
  const now = status?.loading || status?.video?.episode;
  const visible = !!now && status.connected && (page !== "player" || !!show);
  get("mini").hidden = !visible;
  if (!visible) return;
  get("minitext").firstChild.textContent = now.title + " · " + now.episode;
  const paused = !status.video || status.video.paused;
  get("minitoggle").innerHTML = paused ? icons.play : icons.pause;
  get("minitoggle").setAttribute("aria-label", paused ? "Continuar" : "Pausa");
}
function level(e, v) { if (!holding.has(e.id)) e.value = v; e.style.setProperty("--v", (e.value - e.min) / (e.max - e.min || 1) * 100 + "%"); }
async function tick() {
  const s = status = await api("/status"), {connected, video, loading, queue} = s;
  get("connection").textContent = !connected ? "Pantalla cerrada" : s.online ? "Conectado" : "Sin internet";
  get("connection").dataset.on = String(connected);
  const now = loading || video?.episode;
  get("activity").textContent = !connected ? "Abre MEGU en la computadora" : loading ? "Buscando fuente…" : video ? (video.paused ? "En pausa" : s.marathon ? "Maratón" : "Reproduciendo") : "Listo";
  get("title").textContent = now?.title || "Elige qué ver";
  get("episode").textContent = now ? now.episode : "Continúa una serie, busca otra o arma una cola.";
  get("deck").hidden = !video;
  const art = get("art"), src = now && "/wide/" + id(now);
  if (src && art.getAttribute("src") !== src) art.src = src;
  art.hidden = !now;
  get("body").style.cssText = now ? "" : "margin:0;padding-top:20px";
  if (s.error && s.error !== lastError) notice(s.error);
  lastError = s.error;
  if (video) {
    const pos = holding.has("progress") ? get("progress").value * video.duration : video.pos;
    get("toggle").innerHTML = video.paused ? icons.play : icons.pause;
    get("toggle").setAttribute("aria-label", video.paused ? "Continuar" : "Pausa");
    level(get("progress"), video.duration ? video.pos / video.duration : 0);
    get("progress").disabled = !video.duration;
    get("clock").textContent = time(pos);
    get("remaining").textContent = "−" + time(Math.max(0, video.duration - pos));
    level(get("volume"), video.muted ? 0 : video.volume);
    get("loud").textContent = video.muted ? "Mudo" : Math.round(video.volume * 100) + " %";
    get("mute").innerHTML = video.muted ? icons.mute : icons.sound;
    get("mute").classList.toggle("on", video.muted);
    get("skip").hidden = !video.skip;
    get("skip").textContent = video.skip || "";
  }
  const z = s.sleep;
  get("sleepbox").classList.toggle("on", !!z);
  get("sleeping").textContent = !z ? "Dormir" : z.episode ? "Este y ya" : Math.max(1, Math.ceil((z.at - Date.now()) / 6e4)) + " min";
  if (!z) get("sleep").value = "off";
  mini();
  const signature = s.marathon + queue.map(row => row.key).join(",");
  if (signature === shape && get("queue").firstChild) return;
  shape = signature;
  get("clear").hidden = !queue.length;
  get("queuetitle").textContent = (s.marathon ? "Maratón" : "En la cola") + (queue.length ? " · " + queue.length : "");
  get("queue").replaceChildren(...queue.slice(0, 40).map((row, i) => el("div", {className:"item"}, image("wide", id(row)),
    el("div", {}, el("strong", {textContent:row.title}), el("small", {textContent:row.episode + (row.local ? "" : " · En línea")})),
    ...(i ? [button(icons.up, "Subir " + row.episode, () => enqueue("up", row))] : [button(icons.play, "Reproducir " + row.episode, () => play(row))]),
    button(icons.close, "Quitar " + row.episode, () => enqueue("remove", row)))));
  if (!queue.length) get("queue").append(el("p", {className:"empty", textContent:"Vacía. Añade capítulos desde una serie, o ponla en modo maratón."}));
}
async function home() {
  const {resume} = await api("/home");
  get("resumebox").hidden = !resume.length;
  get("resume").replaceChildren(...resume.map(row => {
    const pic = el("span", {className:"pic"}, image("wide", id(row)));
    if (row.progress) { const bar = el("i"); bar.style.width = row.progress * 100 + "%"; pic.append(bar); }
    const e = el("button", {className:"card"}, pic, el("strong", {textContent:row.title}), el("small", {textContent:row.episode + (row.progress ? "" : " · Siguiente")}));
    e.onclick = run(() => play(row));
    return e;
  }));
}
document.querySelectorAll("[data-page]").forEach(b => b.onclick = () => { const same = page === b.dataset.page && !show; if (!same) get("search").value = ""; go(b.dataset.page); if (page !== "player") search(); });
document.querySelectorAll("[data-action]").forEach(b => b.onclick = run(() => command(b.dataset.action)));
get("back").onclick = () => go(page);
get("minitext").onclick = () => go("player");
get("search").oninput = search;
get("clear").onclick = run(() => enqueue("clear"));
get("sleep").onchange = run(async () => { const v = get("sleep").value; await command("sleep", {value:/^\\d+$/.test(v) ? Number(v) : v}); });
for (const [name, action] of [["progress","seek"],["volume","volume"]]) {
  const e = get(name);
  let sent = 0;
  e.oninput = () => {
    holding.add(name);
    level(e);
    if (name === "progress" && status?.video) { const pos = e.value * status.video.duration; get("clock").textContent = time(pos); get("remaining").textContent = "−" + time(status.video.duration - pos); }
    // El volumen se oye mientras se mueve el dedo.
    if (name === "volume" && Date.now() - sent > 300) { sent = Date.now(); void api("/command", {action, value:Number(e.value)}).catch(() => {}); }
  };
  e.onchange = run(async () => { try { await command(action, {value:Number(e.value)}); } finally { setTimeout(() => holding.delete(name), 1200); } });
}
const offline = () => { get("connection").textContent = "Sin contacto con MEGU"; get("connection").dataset.on = "false"; };
void run(async () => { await tick(); await home(); local = (await api("/library")).files; render(); })();
setInterval(() => { if (!document.hidden) void tick().catch(offline); }, 1200);
setInterval(() => { if (!document.hidden && page === "player") void home().catch(() => {}); }, 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) void tick().catch(offline); });
`;

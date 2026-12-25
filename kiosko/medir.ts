// Lo que cuenta kiosko/medir. Habla con Chromium por su puerto de diagnóstico, en 127.0.0.1.
import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

// Corre dentro de la página: cuadros pintados, los del juego y los que perdió el vídeo.
function probe() {
  const w = window as any;
  if (!w.meguFrames) {
    w.meguFrames = { n: 0 };
    const beat = () => (w.meguFrames.n++, requestAnimationFrame(beat));
    beat();
  }
  let game: number | null = null;
  for (const f of document.querySelectorAll("iframe"))
    try {
      game = (f.contentWindow as any).consola?.cost().frames ?? game;
    } catch {}
  const video = document.querySelector<HTMLVideoElement>(".player video"),
    q = video?.getVideoPlaybackQuality();
  return {
    at: performance.now(),
    page: w.meguFrames.n as number,
    game,
    video: q && {
      size: video!.videoWidth + "×" + video!.videoHeight,
      total: q.totalVideoFrames,
      dropped: q.droppedVideoFrames,
    },
    where: location.hash || "#/",
  };
}
export async function connect(port: number) {
  let page: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 100 && !page; i++) {
    try {
      const list = await (
        await fetch(`http://127.0.0.1:${port}/json/list`)
      ).json();
      page = list.find((p: any) => p.type === "page");
    } catch {}
    if (!page) await sleep(300);
  }
  if (!page) throw new Error("Chromium no contesta");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => {
    socket.onopen = ok;
    socket.onerror = () => no(new Error("Chromium no acepta la conexión"));
  });
  let turn = 0;
  const waiting = new Map<number, (r: any) => void>(),
    decoders = new Map<string, string>();
  socket.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id) waiting.get(m.id)?.(m.result);
    if (m.method === "Media.playerPropertiesChanged")
      for (const { name, value } of m.params.properties)
        if (name === "kVideoDecoderName") decoders.set("nombre", value);
        else if (name === "kIsPlatformVideoDecoder")
          decoders.set("hardware", value);
  };
  const send = (method: string, params = {}) =>
    new Promise<any>((done) => {
      waiting.set(++turn, done);
      socket.send(JSON.stringify({ id: turn, method, params }));
    });
  await send("Media.enable");
  return {
    decoders,
    read: async () =>
      (
        await send("Runtime.evaluate", {
          expression: `(${probe})()`,
          returnByValue: true,
        })
      )?.result?.value as ReturnType<typeof probe> | undefined,
    close: () => socket.close(),
  };
}
const text = (f: string) => {
  try {
    return fs.readFileSync(f, "utf8");
  } catch {
    return "";
  }
};
// Memoria de los procesos de este usuario, sin contar dos veces lo compartido.
export function memory() {
  const uid = process.getuid!();
  let ours = 0;
  for (const p of fs.readdirSync("/proc"))
    if (/^\d+$/.test(p))
      try {
        if (fs.statSync("/proc/" + p).uid === uid)
          ours += Number(
            /^Pss:\s+(\d+)/m.exec(text(`/proc/${p}/smaps_rollup`))?.[1] || 0,
          );
      } catch {}
  const all = (k: string) =>
    Number(new RegExp(`^${k}:\\s+(\\d+)`, "m").exec(text("/proc/meminfo"))![1]);
  return {
    megu: Math.round(ours / 1024),
    used: Math.round((all("MemTotal") - all("MemAvailable")) / 1024),
    total: Math.round(all("MemTotal") / 1024),
  };
}
export function heat() {
  const dir = "/sys/class/thermal/";
  let most = 0;
  for (const z of fs.readdirSync(dir))
    if (/x86_pkg_temp|acpitz|TCPU/.test(text(dir + z + "/type")))
      most = Math.max(most, Number(text(dir + z + "/temp")) / 1000);
  return Math.round(most);
}
const load = () => {
  const n = text("/proc/stat").split("\n")[0].split(/\s+/).slice(1).map(Number);
  return { idle: n[3] + n[4], all: n.slice(0, 8).reduce((a, b) => a + b, 0) };
};
if (import.meta.main) {
  const [port, seconds] = process.argv.slice(2).map(Number),
    c = await connect(port);
  console.log(`Abre lo que quieras medir. Mido durante ${seconds} s.\n`);
  console.log("  s  página  juego  vídeo         perdidos  CPU   °C  Megu MB");
  let before = await c.read(),
    cpu = load();
  const rows: { fps: number; heat: number; megu: number; cpu: number }[] = [];
  for (const start = Date.now(); Date.now() - start < seconds * 1000;) {
    await sleep(5000);
    const now = await c.read(),
      busy = load(),
      m = memory(),
      t = heat();
    // Al recargar la página, las cuentas empiezan de cero.
    if (!now || !before || now.at < before.at) {
      before = now;
      continue;
    }
    const s = (now.at - before.at) / 1000,
      rate = (a?: number | null, b?: number | null) =>
        a == null || b == null || a < b ? "—" : String(Math.round((a - b) / s)),
      use = Math.round(
        100 * (1 - (busy.idle - cpu.idle) / Math.max(1, busy.all - cpu.all)),
      ),
      fps = Math.round((now.page - before.page) / s);
    rows.push({ fps, heat: t, megu: m.megu, cpu: use });
    console.log(
      [
        String(Math.round((Date.now() - start) / 1000)).padStart(3),
        String(fps).padStart(7),
        rate(now.game, before.game).padStart(6),
        (now.video ? now.video.size : "—").padStart(11),
        (now.video && before.video
          ? `${Math.max(0, now.video.dropped - before.video.dropped)} de ${Math.max(0, now.video.total - before.video.total)}`
          : "—"
        ).padStart(11),
        (use + " %").padStart(6),
        String(t).padStart(4),
        String(m.megu).padStart(8),
        " " + now.where,
      ].join(" "),
    );
    before = now;
    cpu = busy;
  }
  const max = (k: keyof (typeof rows)[0]) =>
      Math.max(0, ...rows.map((r) => r[k])),
    m = memory();
  console.log(
    `\nMegu: hasta ${max("megu")} MB. Equipo: ${m.used} de ${m.total} MB. CPU: hasta ${max("cpu")} %. Temperatura: hasta ${max("heat")} °C.`,
  );
  if (c.decoders.size)
    console.log(
      `Vídeo decodificado por ${c.decoders.get("nombre")} (${c.decoders.get("hardware") === "true" ? "hardware" : "programa"}).`,
    );
  c.close();
}

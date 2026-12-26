import { waitForMegu } from "./process.ts";
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { File, encrypt } from "megajs";
import { launch } from "./browser.ts";
import { transfer, verify } from "../server/download.ts";
import { parseList } from "../shared/list.ts";
import { explain } from "../server/net.ts";
import { chooseHost } from "../server/remote.ts";
import { temporary } from "./temp.ts";

async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean) {
  let v = await read();
  for (let i = 0; i < 100 && !ok(v); i++) {
    await sleep(150);
    v = await read();
  }
  assert.ok(ok(v), JSON.stringify(v));
  return v;
}
async function server(t: TestContext, port: number, env: object = {}) {
  const tmp = temporary("stable"),
    root = tmp + "/library",
    base = "http://127.0.0.1:" + port + "/";
  mkdirSync(root);
  copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
  const child = spawn(
    process.execPath,
    ["--import", "./tests/fixture.mjs", "server.ts"],
    {
      env: {
        ...process.env,
        MEGU_TEST: "1",
        MEGU_DATA: tmp,
        PORT: String(port),
        ...env,
      },
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  t.after(() => {
    child.kill();
  });
  await waitForMegu(child);
  async function raw(op: string, body?: object) {
    const r = await fetch(
      base + op,
      body && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return { status: r.status, body: (await r.json()) as any };
  }
  async function call(op: string, body?: object) {
    const r = await raw(op, body);
    if (r.status !== 200) throw Error(r.body.error);
    return r.body;
  }
  await call("config", { root, limit: 1 });
  const scan = async () => {
    await call("scan", {});
    return until(
      () => call("state"),
      (s) => !s.scanning,
    );
  };
  return { tmp, root, base, child, raw, call, scan };
}
const link = (id: string) =>
  "https://mega.nz/file/" + id + "#" + "A".repeat(43);
const naruto = (id: string) => ({
  id: 20,
  season: 1,
  provider: "",
  quality: 0,
  rows: [{ episode: 1, url: link(id) }],
});

test("MEGA · agotar la cuota o pausar no detiene el servidor", async (t) => {
  const s = await server(t, 4381);
  const first = async () => (await s.call("state")).jobs[0];
  await s.call("queue", naruto("quota000"));
  const waiting = await until(first, (j) => /Cuota/.test(j.error));
  assert.equal(waiting.state, "En cola");
  assert.equal(waiting.tries, 0);
  assert.ok(waiting.notBefore > Date.now() + 60000);
  await sleep(1000);
  assert.equal(s.child.exitCode, null);
  await s.call("task", { key: "20:1:1", action: "Cancelada" });
  // La cuota sigue agotada para los demás enlaces hasta que la persona reanude.
  await s.call("queue", naruto("slow0000"));
  await until(first, (j) => /Cuota/.test(j.error));
  await s.call("task", { key: "20:1:1", action: "Pausada" });
  await s.call("task", { key: "20:1:1", action: "En cola" });
  await until(first, (j) => j.state === "Descargando" && j.bytes > 0);
  await s.call("task", { key: "20:1:1", action: "Pausada" });
  await sleep(1000);
  assert.equal(s.child.exitCode, null);
  assert.equal((await first()).state, "Pausada");
  await s.call("clear", {});
  assert.equal((await s.call("state")).jobs.length, 1);
  await s.call("tasks", { keys: ["20:1:1"], action: "Cancelada" });
  assert.match(
    (await s.raw("tasks", { keys: ["20:1:1"], action: "En cola" })).body.error,
    /no disponible/,
  );
  await until(
    async () => {
      await s.call("clear", {});
      return (await s.call("state")).jobs;
    },
    (list) => !list.length,
  );
});

test("MEGA · descarga íntegra y conserva la extensión publicada", async (t) => {
  const tmp = temporary("mega");
  execFileSync("ffmpeg", [
    ..."-loglevel error -f lavfi -i testsrc2=size=320x180:rate=15 -t 4".split(
      " ",
    ),
    tmp + "/a.mkv",
  ]);
  const plain = readFileSync(tmp + "/a.mkv");
  const cipher = encrypt(undefined as any) as any,
    parts: Buffer[] = [];
  cipher.on("data", (d: Buffer) => parts.push(d));
  // encrypt modifica su entrada.
  cipher.end(Buffer.from(plain));
  await once(cipher, "end");
  const real = globalThis.fetch,
    load = File.prototype.loadAttributes;
  t.after(() => {
    globalThis.fetch = real;
    File.prototype.loadAttributes = load;
  });
  File.prototype.loadAttributes = async function (this: any) {
    this.size = plain.length;
    this.name = "Episodio.mkv";
    return this;
  } as any;
  globalThis.fetch = (async (_: string, init: RequestInit) =>
    init.method === "POST"
      ? Response.json([{ g: "http://mega.test", s: plain.length }])
      : new Response(Buffer.concat(parts))) as any;
  const job: any = {
    url:
      link("abcdefgh").split("#")[0] + "#" + cipher.key.toString("base64url"),
    page: "https://example.org/1",
    path: tmp + "/S1E1.mp4",
    partial: tmp + "/x.part",
  };
  await transfer(job, new AbortController().signal);
  assert.equal(job.path, tmp + "/S1E1.mkv");
  assert.ok(readFileSync(job.path).equals(plain));
});

test("perfiles, errores y escaneo seguro", async (t) => {
  const s = await server(t, 4382);
  const values = { keys: ["20:1:1"], value: { pos: 50, seen: false } };
  await s.call("profile", { name: "Otro" });
  await s.call("watch", { ...values, profile: 0 });
  assert.deepEqual((await s.call("state")).p.watch, {});
  await s.call("profile", { index: 0 });
  assert.equal((await s.call("state")).p.watch["20:1:1"].pos, 50);
  assert.equal((await s.raw("watch", { ...values, profile: 9 })).status, 400);

  // Tras borrar un perfil, cada reproductor sigue guardando en el suyo.
  const profile = (body: object) => s.raw("profile", body);
  await s.call("profile", { name: "Tercero" });
  assert.equal((await profile({ index: 2, name: "Otro" })).status, 400);
  await s.call("profile", { index: 2, name: "Renombrado" });
  assert.equal(
    (await profile({ index: 1, name: "Equivocado", remove: true })).status,
    400,
  );
  await s.call("profile", { index: 1, name: "Otro", remove: true });
  let state = await s.call("state");
  assert.deepEqual(state.profiles, ["Ales", "Renombrado"]);
  assert.deepEqual([state.active, state.owner], [1, 2]);
  await s.call("watch", { ...values, keys: ["20:1:2"], profile: 2 });
  assert.equal((await s.raw("watch", { ...values, profile: 1 })).status, 400);
  state = await s.call("state");
  assert.deepEqual(Object.keys(state.p.watch), ["20:1:2"]);
  await s.call("import", {
    mode: "replace",
    input: { ...state.p, name: "Ales" },
  });
  assert.equal((await s.call("state")).p.name, "Renombrado");
  await s.call("profile", { index: 1, name: "Renombrado", remove: true });
  assert.equal(
    (await profile({ index: 0, name: "Ales", remove: true })).status,
    400,
  );
  state = await s.call("state");
  assert.deepEqual([state.profiles, state.active], [["Ales"], 0]);
  assert.equal(state.p.watch["20:1:1"].pos, 50);
  assert.equal((await s.call("disk")).available, true);

  // Importar una lista solo rellena huecos.
  const row = (id: string, status: string, more = {}) => ({
    series_animedb_id: id,
    series_title: "Título " + id,
    my_status: status,
    ...more,
  });
  const known = Object.values(state.items) as any[];
  const [one, two, three] = [20, 101922, 154587].map((id) =>
    known.find((a) => a.id === id),
  );
  await s.call("flags", {
    id: 101922,
    value: { favorite: false, list: true, status: "Abandonado", rating: 7 },
  });
  const { entries, unknown } = parseList([
    row(String(one.id), "Dropped", { legion_status: "Descartados" }),
    row(String(one.id), "Completed", { legion_status: "Terminados" }),
    row(String(one.id), "Watching", { legion_status: "Favoritos" }),
    row(String(two.id), "Completed", { my_score: "9" }),
    row(String(three.id), "Watching", { my_watched_episodes: "3" }),
    row("9999999", "Completed"),
    row("0", "Dropped"),
  ]);
  assert.deepEqual(unknown, ["Título 0"]);
  const before = await s.call("state");
  assert.deepEqual(await s.call("state?since=" + before.token), {
    token: before.token,
  });
  const result = await s.call("list", { entries, seen: true });
  assert.deepEqual(result.missing, ["Título 9999999"]);
  assert.equal(result.marked, one.episodes - 1 + 3);
  // Solo llega lo que cambió: las fichas nuevas, no el catálogo.
  const after = await s.call("state?since=" + before.token);
  assert.equal(after.items, undefined);
  assert.equal(after.config, undefined);
  assert.ok(Object.keys(after.cards).length < 10);
  const { flags, watch } = after.p;
  assert.deepEqual(watch["20:1:1"], before.p.watch["20:1:1"]);
  assert.equal(watch["20:1:220"].seen, true);
  assert.equal(watch["154587:1:3"].seen, true);
  assert.equal(watch["154587:1:4"], undefined);
  assert.equal(watch["101922:1:1"], undefined);
  assert.deepEqual([flags[20].status, flags[20].favorite], ["Terminado", true]);
  assert.deepEqual(
    [flags[101922].status, flags[101922].rating],
    ["Abandonado", 7],
  );
  const again = await s.call("list", { entries, seen: true });
  assert.deepEqual([again.added, again.marked], [0, 0]);

  assert.equal((await fetch(s.base + "thumb/9999999:1:1")).status, 404);
  assert.equal(
    explain(new TypeError("fetch failed")).message,
    "Sin conexión con el servicio externo",
  );
  assert.equal(explain(new TypeError("x is undefined")).status, 500);
  assert.deepEqual(await s.call("remote-poll"), { enabled: false });
  assert.match((await s.call("remote-info", {})).error, /desactivado/);

  mkdirSync(s.root + "/sub");
  writeFileSync(s.root + "/Naruto S01E01.mp4", "x");
  writeFileSync(s.root + "/sub/Naruto S01E02.mp4", "x");
  assert.equal((await s.scan()).files.length, 2);
  execFileSync("chmod", ["000", s.root + "/sub"]);
  const partial = await s.scan();
  execFileSync("chmod", ["755", s.root + "/sub"]);
  assert.equal(partial.files.length, 2);
  assert.match(partial.report, /Carpeta sin acceso sub/);
  renameSync(s.root, s.root + "-fuera");
  assert.match((await s.raw("scan", {})).body.error, /No se encuentra/);
  assert.equal(existsSync(s.root), false);
  mkdirSync(s.root);
  const empty = await s.scan();
  assert.equal(empty.files.length, 2);
  assert.match(empty.report, /vacía/);
  rmSync(s.root, { recursive: true });
  renameSync(s.root + "-fuera", s.root);
  rmSync(s.root + "/Naruto S01E01.mp4");
  assert.deepEqual((await s.scan()).files, ["20:1:2"]);
});

test("control remoto · informa si no escucha, se recupera y sigue conectado", async (t) => {
  const home = "192.168.0.130";
  assert.equal(chooseHost(home, ["10.0.0.2", home]), home);
  assert.equal(
    chooseHost(home, ["100.73.1.2", "192.168.0.17"]),
    "192.168.0.17",
  );
  assert.equal(chooseHost(home, ["192.168.1.17"]), "192.168.1.17");
  assert.equal(chooseHost(home, ["10.20.0.5"]), "10.20.0.5");
  assert.equal(chooseHost(home, ["100.73.1.2", "8.8.8.8"]), undefined);
  const blocker = createServer().listen(4388, "127.0.0.1");
  await once(blocker, "listening");
  const s = await server(t, 4383, {
    MEGU_REMOTE_HOST: "127.0.0.1",
    MEGU_REMOTE_PORT: "4388",
  });
  const info = () => s.call("remote-info", {});
  const busy = await until(info, (i) => /ocupado/.test(i.error));
  assert.deepEqual(busy.urls, []);
  blocker.close();
  for (let i = 0; i < 40 && !(await info()).urls.length; i++) await sleep(500);
  assert.equal((await info()).urls.length, 1);

  const lan = "http://127.0.0.1:4388/";
  const status = async () => (await fetch(lan + "status")).json() as any;
  const b = await launch();
  t.after(() => b.close());
  const p = await b.newPage();
  await p.route("**/stream", async (route) => {
    await sleep(3000);
    await route.fulfill({ status: 400, json: { error: "x" } }).catch(() => {});
  });
  await p.goto(s.base);
  await until(status, (v) => v.connected);
  const order = await fetch(lan + "command", {
    method: "POST",
    headers: { "content-type": "application/json", origin: lan.slice(0, -1) },
    body: JSON.stringify({ action: "play", key: "20:1:1" }),
  });
  assert.equal(order.status, 200);
  const loading = await until(status, (v) => v.loading);
  assert.equal(loading.loading.key, "20:1:1");
  await sleep(4500);
  assert.equal((await status()).connected, true);
  await until(status, (v) => /No hay una fuente/.test(v.error));
});

test("revisión ligera y límite de copias de audio", async (t) => {
  const dir = temporary("verify");
  const clip = (file: string, ...codec: string[]) =>
    execFileSync("ffmpeg", [
      ..."-nostdin -loglevel error -f lavfi -i testsrc2=size=320x180:rate=24 -f lavfi -i sine -t 20 -g 48".split(
        " ",
      ),
      ...codec,
      file,
    ]);
  const h264 = "-c:v libx264 -preset ultrafast -c:a aac".split(" ");
  clip(dir + "/ok.mkv", ...h264);
  clip(dir + "/ok.mp4", ...h264, "-movflags", "+faststart");
  for (const ext of ["mkv", "mp4"]) {
    const good = readFileSync(dir + "/ok." + ext);
    await verify(dir + "/ok." + ext);
    writeFileSync(
      dir + "/corto." + ext,
      good.subarray(0, Math.floor(good.length * 0.7)),
    );
    const hole = Buffer.from(good);
    hole.fill(0, good.length >> 1, (good.length >> 1) + 65536);
    writeFileSync(dir + "/hueco." + ext, hole);
    for (const name of ["corto.", "hueco."])
      await assert.rejects(verify(dir + "/" + name + ext), /corrupto/, name);
  }

  const s = await server(t, 4381, { MEGU_AUDIO_LIMIT: "1" });
  for (const n of [1, 2]) clip(s.root + "/Naruto S01E0" + n + ".mp4", ...h264);
  await s.scan();
  const audio = (n: number) => fetch(s.base + "audio/20:1:" + n + "/1");
  const cached = () => readdirSync(s.tmp + "/audio").map((x) => x.slice(0, 6));
  const both = await Promise.all([audio(1), audio(1)]);
  assert.deepEqual(
    both.map((r) => r.status),
    [200, 200],
  );
  assert.deepEqual(cached(), ["20:1:1"]);
  assert.equal((await audio(2)).status, 200);
  // La anterior se borra al superar el límite; la que se está usando nunca.
  assert.deepEqual(cached(), ["20:1:2"]);
  assert.equal((await audio(1)).status, 200);
  assert.ok(existsSync(s.root + "/Naruto S01E01.mp4"));
});

test("inicio · temporada actual, episodios de hoy y carrusel que avanza", async (t) => {
  const s = await server(t, 4382, { MEGU_SEASON: "1" });
  const { season, items, p } = await until(
    () => s.call("state"),
    (v) => v.season,
  );
  assert.match(season.name, /^(Invierno|Primavera|Verano|Otoño) \d{4}$/);
  assert.equal(season.ids.length, 4);
  // Se descartan los de adultos y los que casi nadie sigue.
  assert.equal(season.today.length, 1);
  const done = season.ids[0];
  await s.call("flags", {
    id: done,
    value: {
      ...p.flags[done],
      list: true,
      favorite: false,
      status: "Terminado",
      rating: 0,
    },
  });
  const b = await launch();
  t.after(() => b.close());
  const page = await b.newPage({ viewport: { width: 1200, height: 700 } });
  page.setDefaultTimeout(12000);
  await page.goto(s.base);
  await page.getByRole("heading", { name: "Episodios de hoy" }).waitFor();
  await page.getByText(/E3 · Salió a las/).waitFor();
  assert.equal(
    await page
      .locator(".dots")
      .getByRole("button", { name: items[done].title.romaji, exact: true })
      .count(),
    0,
  );
  const name = await page.locator(".hero h1").innerText();
  await page.waitForFunction(
    (old) => document.querySelector<HTMLElement>(".hero h1")!.innerText !== old,
    name,
  );
});

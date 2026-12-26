import { waitForMegu, stopMegu } from "./process.ts";
import { relinkCli } from "../shared/series.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { select, merge, fresh, source } from "../shared/model.ts";
import { identify } from "../shared/identify.ts";
import { copyFileSync, readFileSync, mkdirSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { launch } from "./browser.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { temporary } from "./temp.ts";
test("temporadas", () => {
  assert.deepEqual(identify("/anime/Naruto/Season 02/S02E03.mkv"), {
    title: "Naruto",
    season: 2,
    episode: 3,
  });
});
test("selección", () => {
  const a = source.parse({ episode: 1, url: "https://example.org/x" });
  assert.equal(select([a, { ...a, quality: 720 }], 720, "").quality, 720);
});
test("migración y conflictos", () => {
  const p = fresh("a");
  p.watch["1:1:1"] = { at: 2, pos: 20, seen: false, seconds: 0 };
  assert.deepEqual(
    merge(
      p,
      { ...p, version: 1, watch: { "1:1:1": { at: 1, pos: 5, seen: false } } },
      "latest",
    ),
    p,
  );
  assert.throws(() => merge(p, { version: 3 }, "replace"));
});
test("HTTP, SQLite, FFmpeg y Chromium", async (t) => {
  const tmp = temporary("test"),
    root = tmp + "/library";
  mkdirSync(root);
  copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=15",
    "-t",
    "15",
    "-c:v",
    "libvpx",
    "-deadline",
    "realtime",
    root + "/Naruto S01E02.webm",
  ]);
  const video = readFileSync(root + "/Naruto S01E02.webm");
  let ranged = false;
  const http = createServer((req, res) => {
    if (req.url === "/403") {
      res.writeHead(403).end();
      return;
    }
    let i = Number(req.headers.range?.match(/\d+/)?.[0] || 0);
    if (i) {
      ranged = true;
      res.setHeader(
        "Content-Range",
        "bytes " + i + "-" + (video.length - 1) + "/" + video.length,
      );
    }
    res.writeHead(i ? 206 : 200, { "Content-Length": video.length - i });
    const interval = setInterval(() => {
      res.write(video.subarray(i, i + 8000));
      i += 8000;
      if (i >= video.length) res.end();
    }, 75);
    res.on("close", () => clearInterval(interval));
  }).listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(() => {
    http.close();
  });
  const url = "http://127.0.0.1:" + (http.address() as any).port;
  let home = tmp;
  const start = async () => {
    const proc = spawn(
      process.execPath,
      ["--import", "./tests/fixture.mjs", "server.ts"],
      {
        env: { ...process.env, MEGU_TEST: "1", MEGU_DATA: home, PORT: "4391" },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    await waitForMegu(proc);
    return proc;
  };
  let proc = await start();
  t.after(() => {
    proc.kill();
  });
  const base = "http://127.0.0.1:4391/";
  const call = async (op: string, b?: object) => {
    const r = await fetch(
      base + op,
      b
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(b),
          }
        : {},
    );
    const v = await r.json();
    if (!r.ok) throw Error(v.error);
    return v;
  };
  await assert.rejects(call("config", { limit: 1, root: "/etc" }));
  await call("config", { root, limit: 1 });
  const browser = await launch();
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(12500);
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto(base);
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("Buscar");
  const response = p.waitForResponse((r) => r.url() === base + "search");
  await p.locator("input").fill("Naruto");
  assert.equal((await response).status(), 200);
  await click("Biblioteca");
  await click("Escanear biblioteca");
  await p
    .getByText("1 episodios identificados", { exact: false })
    .first()
    .waitFor();
  await p.locator(".poster").first().click();
  await click("Ver");
  await p.waitForFunction(
    () => document.querySelector("video")!.currentTime > 1,
  );
  // La barra del reproductor se oculta sola: mover el ratón la muestra.
  await p.mouse.move(300, 300);
  await p.mouse.move(310, 310);
  await p.locator("aside").getByRole("button", { name: "Volver" }).click();
  await click("Perfil");
  const dl = p.waitForEvent("download");
  await p.getByText("Guardar copia").click();
  const file = await (await dl).path();
  const exported = JSON.parse(readFileSync(file, "utf8"));
  assert.ok(exported.watch["20:1:2"].pos > 0);
  assert.ok(exported.catalog.some((x: any) => x.id === 20));
  await p.locator("input[accept='.json']").setInputFiles({
    name: "perfil.json",
    mimeType: "application/json",
    buffer: readFileSync(file),
  });
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Restaurar", exact: true })
    .click();
  await p.getByText("Copia restaurada").waitFor();
  await click("Biblioteca");
  await p.locator(".poster").first().click();
  await click("Opciones de la temporada");
  await p.getByRole("menuitem", { name: "Importación avanzada" }).click();
  await p
    .locator("textarea")
    .fill(url + "/a.webm\n" + url + "/b.webm\n" + url + "/403");
  await click("Descargar temporada");
  async function until(state: string) {
    for (let i = 0; i < 80; i++) {
      const j = (await call("state")).jobs;
      if (
        j.some(
          (x: any) => x.state === state && (x.bytes > 0 || state === "Error"),
        )
      )
        return;
      await sleep(200);
    }
    throw Error(JSON.stringify((await call("state")).jobs));
  }
  await until("Descargando");
  await click("Pausar");
  await until("Pausada");
  await sleep(300);
  await stopMegu(proc);
  proc = await start();
  await click("Reanudar");
  await until("Completa");
  await until("Error");
  assert.ok(ranged);
  const state = await call("state");
  assert.equal(state.jobs.length, 2);
  assert.match(state.jobs[1].error, /403/);
  await call("mpv", { key: "20:1:1" });
  await sleep(3000);
  assert.ok((await call("state")).p.watch["20:1:1"].pos > 0);
  await stopMegu(proc);
  home = temporary("restore");
  proc = await start();
  await call("import", { input: exported, mode: "replace" });
  await call("config", { root, limit: 1 });
  await call("scan", {});
  for (let i = 0; i < 100 && (await call("state")).scanning; i++)
    await sleep(100);
  const restored = await call("state");
  assert.equal(restored.scanning, false, restored.report);
  assert.equal(restored.p.watch["20:1:2"].pos, exported.watch["20:1:2"].pos);
  assert.equal(restored.files.length, 2);
  assert.equal(restored.jobs.length, 0);
  assert.deepEqual(
    await (
      await fetch(base + "play/20:1:1")
    )
      .arrayBuffer()
      .then((x) => Buffer.from(x)),
    video,
  );
});

test("temporada automática con caché de proveedor, disco y reintento sin duplicados", async (t) => {
  const tmp = temporary("season"),
    root = tmp + "/library";
  mkdirSync(root);
  copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
  const local = root + "/One Punch Man S01E03.webm";
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=120x80:rate=3",
    "-t",
    "1",
    "-c:v",
    "libvpx",
    local,
  ]);
  const bytes = readFileSync(local),
    requests = new Set<string>();
  const http = createServer((req, res) => {
    requests.add(req.url!);
    res.writeHead(200, { "Content-Length": bytes.length });
    res.end(bytes);
  }).listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(() => {
    http.close();
  });
  const base = "http://127.0.0.1:4394/";
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(tmp + "/megu.sqlite");
  db.exec("CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT)");
  const offers = Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [
      "21087:1:" + (i + 1),
      {
        provider: "Servidor local de prueba",
        episode: i + 1,
        url:
          "http://127.0.0.1:" +
          (http.address() as any).port +
          "/" +
          (i + 1) +
          ".webm",
      },
    ]),
  );
  db.prepare("INSERT INTO kv VALUES(?,?)").run(
    "listings",
    JSON.stringify({ 21087: { offers, at: Date.now() } }),
  );
  db.close();
  const proc = spawn(process.execPath, ["server.ts"], {
    env: { ...process.env, MEGU_DATA: tmp, MEGU_TEST: "1", PORT: "4394" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => {
    proc.kill();
  });
  await waitForMegu(proc);
  async function call(op: string, body?: object) {
    const r = await fetch(
      base + op,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    return r.json();
  }
  await call("config", { root, limit: 3 });
  await call("scan", {});
  while ((await call("state")).scanning) await sleep(100);
  assert.deepEqual((await call("state")).files, ["21087:1:3"]);
  assert.ok((await call("auto", { id: 21087 })).ok);
  assert.match((await call("auto", { id: 21087 })).error, /Duplicado/);
  for (let i = 0; i < 100 && (await call("state")).files.length < 12; i++)
    await sleep(150);
  const state = await call("state");
  assert.equal(state.files.length, 12);
  assert.equal(state.jobs.length, 11);
  assert.equal(requests.size, 11);
  assert.equal(requests.has("/3.webm"), false);
  for (const k of state.files)
    assert.deepEqual(
      Buffer.from(await (await fetch(base + "play/" + k)).arrayBuffer()),
      bytes,
    );
});

test("ani-cli-mx conserva el número del título y reubica solo el progreso reproducido", () => {
  const a = {
    ...JSON.parse(readFileSync("tests/fixtures/catalog.json", "utf8"))[0],
    id: 166613,
    title: { romaji: "Jigokuraku 2nd Season" },
    episodes: 12,
    status: "FINISHED",
  };
  const items = { 166613: a };
  const old = "128893:1:2",
    next = "166613:1:1";
  const files: Record<string, string> = {
    [old]: "Jigokuraku 2nd SeasonEpisode 1.mp4",
  };
  const p = fresh("Prueba");
  p.watch[old] = { pos: 143, at: 1, seen: false, seconds: 10 };
  p.watch["128893:1:3"] = { pos: 0, at: 1, seen: true, seconds: 0 };
  assert.ok(relinkCli(items, files, [p], { [old]: 1500 }));
  assert.equal(files[next], "Jigokuraku 2nd SeasonEpisode 1.mp4");
  assert.equal(p.watch[next].pos, 143);
  assert.ok(p.watch["128893:1:3"].seen);
  assert.equal(relinkCli(items, files, [p], {}), false);
  assert.equal(
    identify("Cyberpunk Edgerunners 2Episode 1.mp4").title,
    "Cyberpunk Edgerunners 2",
  );
});

test("una instancia ajena no cuenta como servidor de prueba", async () => {
  const child = spawn(
    process.execPath,
    ["-e", 'console.log("MEGU ya está en ejecución en http://127.0.0.1:4317")'],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await assert.rejects(
    waitForMegu(child),
    /salió antes de arrancar.*MEGU ya está en ejecución/,
  );
  await stopMegu(child);
});

import { waitForMegu, stopMegu } from "./tests/process.ts";
import { test } from "node:test";
import { copyFileSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { launch } from "./tests/browser.ts";
import { temporary } from "./tests/temp.ts";
test(
  "JKAnime · MP4, HLS, MPV, progreso y descargas",
  { timeout: 100000 },
  async (t) => {
    const tmp = temporary("stream");
    copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
    function ff(...args: string[]) {
      execFileSync("ffmpeg", ["-loglevel", "error", ...args], { cwd: tmp });
    }
    ff(
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=320x180:rate=15",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440",
      "-t",
      "18",
      "-c:v",
      "libx264",
      "-g",
      "30",
      "-preset",
      "ultrafast",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      "movie.mp4",
    );
    ff(
      "-i",
      "movie.mp4",
      "-c",
      "copy",
      "-hls_time",
      "2",
      "-hls_list_size",
      "0",
      "list.m3u8",
    );
    writeFileSync(
      tmp + "/master.m3u8",
      "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=320x180\nlist.m3u8\n",
    );
    writeFileSync(tmp + "/broken.mp4", "esto no es un vídeo");
    writeFileSync(
      tmp + "/pixel.ts",
      Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"),
    );
    writeFileSync(
      tmp + "/masked.m3u8",
      "#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\npixel.ts\n#EXT-X-ENDLIST\n",
    );
    const paths: string[] = [];
    let deny = false;
    const cdn = createServer((req, res) => {
      const path = req.url!.slice(1);
      paths.push(path);
      if (deny) {
        res.writeHead(403).end();
        return;
      }
      const file = tmp + "/" + (path.startsWith("dl-") ? "movie.mp4" : path);
      if (!existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      const bytes = readFileSync(file);
      const start = Number(req.headers.range?.match(/\d+/)?.[0] || 0);
      if (req.headers.range)
        res.setHeader(
          "Content-Range",
          "bytes " + start + "-" + (bytes.length - 1) + "/" + bytes.length,
        );
      res.writeHead(req.headers.range ? 206 : 200, {
        "Accept-Ranges": "bytes",
        "Content-Type": path.endsWith(".ts")
          ? "video/mp2t"
          : path.endsWith(".mp4")
            ? "video/mp4"
            : "application/vnd.apple.mpegurl",
        "Content-Length": bytes.length - start,
      });
      res.end(bytes.subarray(start));
    }).listen(0, "127.0.0.1");
    await once(cdn, "listening");
    t.after(() => {
      cdn.close();
    });
    const base = "http://127.0.0.1:4396/";
    async function start() {
      const child = spawn(
        process.execPath,
        ["--import", "./tests/jk-fixture.mjs", "server.ts"],
        {
          env: {
            ...process.env,
            MEGU_TEST: "1",
            MEGU_DATA: tmp,
            PORT: "4396",
            MEGU_FIXTURE: "http://127.0.0.1:" + (cdn.address() as any).port,
          },
          stdio: ["ignore", "pipe", "inherit"],
        },
      );
      await waitForMegu(child);
      return child;
    }
    let child = await start();
    t.after(() => {
      child.kill();
    });
    async function api(op: string, body?: object) {
      const r = await fetch(
        base + op,
        body
          ? {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }
          : {},
      );
      const v = await r.json();
      if (!r.ok) throw Error(v.error);
      return v;
    }
    await api("config", { root: tmp + "/library", limit: 2 });
    const b = await launch();
    t.after(() => b.close());
    const p = await b.newPage();
    p.setDefaultTimeout(11000);
    p.on("pageerror", (e) => console.log(e.message));
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(base);
    await p
      .locator(".poster")
      .filter({ hasText: "One Punch Man" })
      .first()
      .click();
    await p.getByLabel("Proveedor").selectOption("JKAnime");
    const first = p.locator(".line").first();
    const action = async (s: string) => {
      // La barra del reproductor se oculta sola: mover el ratón la muestra.
      await p.mouse.move(300, 300);
      await p.mouse.move(310, 310);
      await p
        .locator("aside")
        .getByRole("button", { name: s, exact: true })
        .click();
    };
    async function choose() {
      await first.getByRole("button", { name: /Más opciones/ }).click();
      await p.getByRole("menuitem", { name: "Elegir servidor" }).click();
    }
    async function view(server: string) {
      await choose();
      await p.getByLabel("Servidor").selectOption(server);
      if (server === "Magi")
        await p.getByLabel("Calidad").selectOption({ label: "180p · HLS" });
      await action("Reproducir");
    }
    const advance = (n: number) =>
      p.waitForFunction((n) => {
        const v = document.querySelector("video");
        return !!v && v.currentTime > n && !v.paused && v.videoWidth === 320;
      }, n);
    await view("Desu");
    await advance(1);
    await p
      .locator("video")
      .evaluate((v) => ((v as HTMLVideoElement).currentTime = 5));
    await advance(5.2);
    await action("Volver");
    await sleep(500);
    const key = "21087:1:1";
    const pos = (await api("state")).p.watch[key].pos;
    assert.ok(pos > 5);
    await view("Magi");
    await advance(pos + 0.5);
    assert.ok(paths.some((p) => p.endsWith(".ts")));
    assert.equal((await api("state")).files.length, 0);
    await action("Opciones de reproducción");
    await p.getByRole("menuitem", { name: "Abrir en MPV" }).click();
    await p.locator(".player").waitFor({ state: "hidden" });
    await sleep(2500);
    assert.ok((await api("state")).p.watch[key].pos > pos + 1);
    console.log("MP4 y HLS decodificados. MPV avanzó desde", pos);
    deny = true;
    await choose();
    await p.getByLabel("Servidor").selectOption("Desu");
    await action("Reproducir");
    await p
      .locator(".player")
      .getByText(/No se pudo reproducir/)
      .waitFor();
    await action("Volver");
    assert.ok((await api("state")).p.watch[key].pos > pos);
    await assert.rejects(
      api("stream", { key, provider: "JKAnime", server: "Magi" }),
      /403|compatible/,
    );
    deny = false;
    // Descarta el servidor disfrazado y, si el elegido falla, pasa solo al siguiente.
    const { rows } = await api("variants", {
      key: "21087:1:2",
      provider: "JKAnime",
      mode: "stream",
    });
    assert.deepEqual(
      rows.map((r: any) => [r.server, !!r.external]),
      [
        ["Desu", false],
        ["Magi", false],
        ["Desuka", true],
      ],
    );
    await p
      .locator(".line")
      .nth(1)
      .getByRole("button", { name: "Ver en línea", exact: true })
      .click();
    await advance(0.5);
    assert.ok(paths.includes("broken.mp4"));
    await action("Volver");
    const detailUrl = p.url();
    await first.getByRole("button", { name: /Más opciones/ }).click();
    await p.getByRole("menuitem", { name: "Descargar", exact: true }).click();
    await action("Descargar episodio");
    await p.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(p.url(), detailUrl);
    async function waitForFiles(n: number) {
      for (let i = 0; i < 150; i++) {
        const s = await api("state");
        if (s.files.length === n) return;
        if (s.jobs.some((j: any) => j.state === "Error"))
          throw Error(JSON.stringify(s.jobs));
        await sleep(200);
      }
      throw Error("Descarga incompleta");
    }
    await waitForFiles(1);
    const before = paths.length;
    assert.ok((await api("stream", { key, provider: "JKAnime" })).local);
    await p.getByRole("button", { name: "Biblioteca", exact: true }).click();
    await p.locator(".poster").first().click();
    await first.getByRole("button", { name: "Continuar", exact: true }).click();
    await advance(pos);
    // MPV puede releer un segmento al cerrar; la reproducción local no pide nada más.
    assert.deepEqual(
      paths.slice(before).filter((x) => !x.endsWith(".ts")),
      [],
    );
    await action("Volver");
    await p.getByLabel("Proveedor").selectOption("JKAnime");
    await p.getByText("Descargar disponibles").click();
    await action("Descargar temporada");
    await p.locator("aside").waitFor({ state: "hidden" });
    await stopMegu(child);
    child = await start();
    await waitForFiles(12);
    const state = await api("state");
    assert.equal(state.jobs.length, 12);
    assert.ok(
      state.jobs.every((j: any) => j.server === "Directo" && j.quality === 180),
    );
    assert.equal(paths.filter((x) => x === "dl-1.mp4").length, 1);
    assert.deepEqual(errors, []);
    for (const k of state.files)
      assert.deepEqual(
        Buffer.from(await (await fetch(base + "play/" + k)).arrayBuffer()),
        readFileSync(tmp + "/movie.mp4"),
      );
  },
);

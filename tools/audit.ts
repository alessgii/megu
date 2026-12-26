import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync, statSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import {
  series,
  episodes,
  legacy,
  display,
  atEpisode,
  aired,
} from "../shared/series.ts";
import { resolve, discover, mega, megaFile } from "../server/providers.ts";
const tmp = mkdtempSync("/tmp/megu-audit-"),
  root = tmp + "/library";
mkdirSync(root);
copyFileSync("data/discover.json", tmp + "/discover.json");
const proc = spawn(process.execPath, ["server.ts"], {
  env: { ...process.env, MEGU_DATA: tmp, MEGU_TEST: "1", PORT: "4393" },
  stdio: ["ignore", "pipe", "inherit"],
});
const base = "http://127.0.0.1:4393/";
async function call(op: string, body?: object) {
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
await once(proc.stdout, "data");
const browser = await chromium.launch();
try {
  await call("config", { root, limit: 2 });
  await call("search", { q: "Katsudou Shashin" });
  const p = await browser.newPage();
  p.setDefaultTimeout(45000);
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto(base);
  const click = async (name: string) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("Buscar");
  await p
    .locator(".poster")
    .filter({ has: p.getByText("Katsudou Shashin", { exact: true }) })
    .first()
    .click();
  await p.getByLabel("Proveedor").selectOption("Internet Archive");
  await click("Ver en línea");
  await p.locator("aside").getByText("Reproducir", { exact: true }).click();
  await p.waitForFunction(() => {
    const v = document.querySelector("video");
    return !!v && v.currentTime > 0.35 && v.videoWidth > 0;
  });
  assert.equal((await call("state")).files.length, 0);
  console.log("Internet Archive · MP4 en reproducción sin archivo local");
  await p.locator(".player").getByText("Volver").click();
  await click("Descargar disponibles");
  console.log("Internet Archive en cola", tmp);
  await assert.rejects(call("auto", { id: 101429 }), /Duplicado/);
  for (const [q, id, ids] of [
    [
      "Tensei Shitara Slime",
      182205,
      [101280, 108511, 116742, 156822, 182205, 217331],
    ],
    ["Re:Zero", 189046, [21355, 108632, 119661, 163134, 189046, 219904]],
    ["Kono Subarashii", 136804, [21202, 21699, 136804, 187924]],
    ["Fate/stay night", 19603, [19603, 20792]],
  ] as const) {
    await call("search", { q });
    const { items } = await call("state");
    assert.deepEqual(
      series(items, items[id]).map((x) => x.id),
      ids,
    );
    console.log(q, ids);
    const entry = {
      182205: 108511,
      189046: 108632,
      136804: 136804,
      19603: 19603,
    }[id];
    const matches = await call("offers", { id: entry });
    assert.equal(
      Object.keys(matches.offers).length,
      { 182205: 24, 189046: 25, 136804: 11, 19603: 26 }[id],
      matches.errors.join(","),
    );
    if (id === 19603) {
      assert.equal(display(items, "19603:1:1"), "T1 E0");
      assert.equal(display(items, "20792:1:13"), "T1 E25");
    }
    if (id === 182205) {
      assert.equal(atEpisode(items, items[id], 2, 13), "116742:1:1");
      assert.equal(legacy(items, "101280:2:13"), "116742:1:1");
      assert.equal(display(items, "116742:1:1"), "T2 E13");
      assert.equal(aired(items[217331], 1), false);
      assert.equal(episodes(items, items[id], []).length, 24);
      const info = await discover(items[id]);
      assert.equal(Object.keys(info.offers).length, 24);
      const s = await resolve(info.offers["182205:1:1"]);
      assert.ok(mega(s.url));
      assert.equal(s.sub, "es");
      assert.ok((await megaFile(s.url)).size);
      console.log("AnimeAV1 · 24 episodios, resolución SUB verificada");
      await p.reload();
      await click("Buscar");
      await p
        .locator(".poster")
        .filter({ hasText: "4th Season Part 1 & 2" })
        .first()
        .click();
      assert.equal(
        await p.getByLabel("Temporada", { exact: true }).inputValue(),
        "4",
      );
      await p.getByLabel("Temporada", { exact: true }).selectOption("2");
      assert.equal(await p.locator(".line").count(), 24);
      assert.equal(
        await p.locator(".line").nth(12).getAttribute("id"),
        "116742:1:1",
      );
      await p.locator(".line").nth(12).getByText("Sin ver").click();
      await p.locator(".line").nth(12).getByText("✓ Visto").waitFor();
      assert.ok((await call("state")).p.watch["116742:1:1"].seen);
    }
  }
  const file = root + "/Tensei Shitara Slime Datta Ken S02E13.webm";
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=128x72:rate=5",
    "-t",
    "1",
    "-c:v",
    "libvpx",
    file,
  ]);
  await call("scan", {});
  while ((await call("state")).scanning) await sleep(200);
  assert.ok((await call("state")).files.includes("116742:1:1"));
  await assert.rejects(
    call("queue", {
      id: 108511,
      season: 2,
      quality: 0,
      provider: "",
      rows: [{ episode: 13, url: "https://example.org/v.webm" }],
    }),
    /Duplicado/,
  );
  for (let i = 0; i < 240; i++) {
    const j = (await call("state")).jobs[0];
    if (j.state === "Error") throw Error(j.error);
    if (j.state === "Completa") break;
    await sleep(1000);
  }
  const state = await call("state");
  assert.equal(state.jobs[0].bytes, 150415);
  assert.ok(state.files.includes("101429:1:1"));
  console.log("Internet Archive verificado (bytes)", state.jobs[0].bytes);
  const r = await fetch(base + "play/101429:1:1", {
    headers: { Range: "bytes=0-64" },
  });
  assert.equal(r.status, 206);
} finally {
  proc.kill();
  await browser.close();
}

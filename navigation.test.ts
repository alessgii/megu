import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { temporary } from "./tests/temp.ts";

test("navegación, ventanas y capítulos vistos", async (t) => {
  const tmp = temporary("nav"),
    root = tmp + "/library",
    base = "http://127.0.0.1:4384/";
  mkdirSync(root);
  copyFileSync("data/discover.json", tmp + "/discover.json");
  const first = root + "/Naruto S01E01.webm";
  execFileSync("ffmpeg", [
    ..."-nostdin -loglevel error -f lavfi -i testsrc2=size=160x90:rate=5 -t 100 -g 10 -c:v libvpx -deadline realtime".split(
      " ",
    ),
    first,
  ]);
  for (const n of [2, 3])
    copyFileSync(first, root + "/Naruto S01E0" + n + ".webm");
  const child = spawn(
    process.execPath,
    ["--import", "./tests/fixture.mjs", "server.ts"],
    {
      env: { ...process.env, MEGU_TEST: "1", MEGU_DATA: tmp, PORT: "4384" },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(() => {
    child.kill();
  });
  await once(child.stdout, "data");
  const call = async (op: string, body?: object) => {
    const r = await fetch(
      base + op,
      body && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return (await r.json()) as any;
  };
  await call("config", { root, limit: 1 });
  await call("scan", {});
  while ((await call("state")).scanning) await sleep(100);

  const b = await chromium.launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 1200, height: 700 } });
  p.setDefaultTimeout(8000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const heading = (name: string) =>
    p.getByRole("heading", { name, level: 1, exact: true }).waitFor();
  const scroll = () => p.evaluate(() => scrollY);
  const nav = (name: string) =>
    p.getByRole("button", { name, exact: true }).first().click();

  await p.goto(base);
  await nav("Buscar");
  await heading("Buscar");
  await p.locator("input").fill("a");
  await p.waitForFunction(() => location.hash === "#/buscar?q=a");
  await p.locator(".poster").nth(8).waitFor();
  await p.evaluate(() => scrollTo(0, 400));
  await sleep(200);
  // Playwright puede ajustar el scroll al hacer clic: se anota en ese instante.
  await p.evaluate(() =>
    window.addEventListener(
      "click",
      () => ((window as any).name = String(scrollY)),
      { capture: true, once: true },
    ),
  );
  await p.locator(".poster").nth(8).click();
  await p.waitForFunction(() => location.hash.startsWith("#/anime/"));
  const y = Number(await p.evaluate(() => window.name));
  assert.ok(y > 200);
  assert.equal(await scroll(), 0);
  assert.match(await p.title(), / · Megu$/);
  await p.reload();
  await p.locator(".hero").waitFor();
  await p.getByRole("button", { name: "Volver" }).click();
  await heading("Buscar");
  assert.equal(await p.locator("input").inputValue(), "a");
  await sleep(200);
  assert.equal(await scroll(), y);
  await p.goBack();
  await p.locator(".hero").waitFor();
  await p.goForward();
  await heading("Buscar");

  await p.goto(base + "#/anime/9999998");
  await heading("No encontrado");
  await p.goto(base + "#/anime/20");
  const thumb = await fetch(base + "thumb/20:1:1");
  assert.equal(thumb.headers.get("content-type"), "image/jpeg");
  assert.equal(await p.locator(".line").count(), 50);
  await p.getByRole("button", { name: "201–220" }).click();
  assert.equal(await p.locator(".line").count(), 20);
  await p.getByRole("button", { name: "1–50", exact: true }).click();
  const advanced = p.getByRole("button", { name: "Opciones de la temporada" });
  await advanced.click();
  await p.keyboard.press("Escape");
  assert.equal(await p.getByRole("menu").count(), 0);
  await advanced.click();
  await p.getByRole("menuitem", { name: "Importación avanzada" }).click();
  const dialog = p.getByRole("dialog");
  await dialog.waitFor();
  assert.ok(
    await p.evaluate(() => !!document.activeElement?.closest("[role=dialog]")),
  );
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await sleep(100);
  assert.ok(await advanced.evaluate((e) => e === document.activeElement));

  await p.getByRole("button", { name: "Ver", exact: true }).first().click();
  await p.waitForFunction(
    () => document.querySelector("video")!.currentTime > 0.5,
  );
  await p.evaluate(() => {
    document.querySelector("video")!.currentTime = 91;
  });
  await sleep(500);
  await p.goBack();
  await dialog.waitFor({ state: "detached" });
  assert.equal(await p.evaluate(() => location.hash), "#/anime/20");
  await sleep(300);
  assert.equal((await call("state")).p.watch["20:1:1"].seen, true);
  // Abrir un momento un capítulo visto conserva la marca.
  await p.getByRole("button", { name: "Ver", exact: true }).first().click();
  await p.waitForFunction(
    () => document.querySelector("video")!.currentTime > 0.5,
  );
  const bar = p.locator(".playbar");
  await bar.waitFor({ state: "hidden" });
  await p.mouse.move(400, 300);
  await p.mouse.move(420, 320);
  await bar.waitFor();
  assert.match(await bar.innerText(), /Naruto\s+T1 E1/i);
  // Con el menú abierto la barra se queda y Escape solo cierra el menú.
  await p.getByRole("button", { name: "Opciones de reproducción" }).click();
  await sleep(3500);
  await p.getByRole("menuitem", { name: "Abrir en MPV" }).waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await p.getByRole("menu").count(), 0);
  assert.equal(await dialog.count(), 1);
  await p.evaluate(() => document.querySelector("video")!.pause());
  await sleep(3500);
  assert.ok(await bar.isVisible());
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await sleep(300);
  assert.equal((await call("state")).p.watch["20:1:1"].seen, true);

  // Flechas: moverse, abrir y volver al mismo sitio sin ratón.
  const focused = () =>
    p.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      const all = [...document.querySelectorAll(".poster")];
      return { poster: all.indexOf(e), tag: e.tagName, hash: location.hash };
    });
  await p.goto(base + "#/buscar?q=a");
  await p.locator(".poster").nth(12).waitFor();
  await p.locator("main input").focus();
  await p.keyboard.press("ArrowDown");
  assert.equal((await focused()).poster, 0);
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowDown");
  assert.equal((await focused()).poster, 8);
  await p.keyboard.press("Enter");
  await p.locator(".line").first().waitFor();
  await p.keyboard.press("Escape");
  await heading("Buscar");
  await p.waitForFunction(() =>
    document.activeElement?.classList.contains("poster"),
  );
  assert.equal((await focused()).poster, 8);
  await p.keyboard.press("ArrowUp");
  await p.keyboard.press("ArrowUp");
  assert.equal((await focused()).tag, "INPUT");
  // Pasar por un desplegable no cambia su valor.
  await p.goto(base + "#/anime/20");
  const status = p.getByLabel("Estado");
  await status.focus();
  await p.keyboard.press("ArrowRight");
  assert.equal(
    await p.evaluate(() => document.activeElement!.getAttribute("aria-label")),
    "Calificación",
  );
  await p.keyboard.press("ArrowDown");
  assert.equal(await status.inputValue(), "");
  assert.equal((await call("state")).p.flags[20]?.rating || 0, 0);

  await call("watch", { keys: ["20:1:3"], value: { pos: 2, seen: false } });
  await nav("Inicio");
  const rail = p.locator("section").filter({ hasText: "Continuar viendo" });
  // E3 apenas se abrió: se ofrece E2, el siguiente al último visto.
  await rail.getByText("T1 E2").waitFor({ timeout: 6000 });
  assert.equal(await rail.locator(".episode").count(), 1);
  await p.goto(base + "#/anime/20");
  await p.getByRole("button", { name: "Reproducir T1 E2" }).waitFor();
  await p.goBack();
  await call("watch", { keys: ["20:1:3"], value: { pos: 40, seen: false } });
  await rail.getByText("T1 E3").waitFor({ timeout: 6000 });
  assert.equal(await rail.locator(".episode").count(), 1);
  assert.deepEqual(errors, []);
});

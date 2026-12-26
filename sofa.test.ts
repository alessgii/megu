// Megu de punta a punta con el mando, sin teclado ni ratón.
import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import type { Page } from "playwright";
import { server, until } from "./tests/server.ts";

async function pad(p: Page) {
  await p.addInitScript(() => {
    const w = window as any;
    w.held = [];
    navigator.getGamepads = () =>
      [
        {
          id: "Prueba",
          index: 0,
          connected: true,
          mapping: "standard",
          axes: [0, 0, 0, 0],
          timestamp: performance.now(),
          buttons: Array.from({ length: 17 }, (_, i) => ({
            pressed: w.held.includes(i),
            touched: false,
            value: +w.held.includes(i),
          })),
        },
      ] as any;
  });
  const names = {
    a: 0,
    b: 1,
    x: 2,
    y: 3,
    l: 4,
    r: 5,
    start: 9,
    up: 12,
    down: 13,
    left: 14,
    right: 15,
  };
  return async (...keys: (keyof typeof names)[]) => {
    for (const k of keys) {
      await p.evaluate((n) => ((window as any).held = [n]), names[k]);
      await sleep(55);
      await p.evaluate(() => ((window as any).held = []));
      await sleep(55);
    }
  };
}
const photo = async (p: Page, name: string) => {
  if (process.env.MEGU_FOTOS)
    await p.screenshot({ path: process.env.MEGU_FOTOS + "/" + name + ".png" });
};

test("sofá: buscar, calificar y ver solo con el mando", async (t) => {
  const { base, call, p, errors } = await server(t, 4411);
  await p.setViewportSize({ width: 1536, height: 864 });
  const press = await pad(p),
    focus = (e: string) => p.locator(e).first().focus(),
    text = () =>
      p.evaluate(() => (document.activeElement as HTMLElement).innerText);
  await p.goto(base);
  await p.locator(".hero h1").waitFor();
  await press("down");
  await p.locator(".hints", { hasText: "Sección" }).waitFor();
  await photo(p, "inicio");

  // Escribir «naruto» recorriendo las teclas.
  await focus("header [aria-label=Buscar]");
  await press("a");
  const search = p.getByRole("searchbox", { name: "Buscar anime" });
  await search.waitFor();
  await search.focus();
  await press("a");
  const board = p.getByRole("dialog", { name: "Teclado" });
  await board.waitFor();
  assert.equal(await text(), "q");
  await press("down", "right");
  assert.equal(await text(), "s", "se avanza tecla a tecla");
  const type = async (word: string) => {
    for (const c of word) {
      await board.getByRole("button", { name: c, exact: true }).focus();
      await press("a");
    }
  };
  await type("narutoo");
  await press("x");
  assert.equal(await search.inputValue(), "naruto");
  await p.locator(".poster").first().waitFor();
  await photo(p, "teclado");
  await press("b");
  await board.waitFor({ state: "detached" });
  assert.equal(
    await search.evaluate((e) => e === document.activeElement),
    true,
  );
  await press("down", "a");
  await p.waitForFunction(() => location.hash === "#/anime/20");

  // Una calificación es elegirla, no pasar por todas.
  await focus("[aria-label=Calificación]");
  await press("a");
  const list = p.getByRole("dialog", { name: "Calificación" });
  await list.waitFor();
  assert.equal(await text(), "Calificar");
  await press("up", "down", "down", "down");
  await photo(p, "calificar");
  await press("b");
  await list.waitFor({ state: "detached" });
  assert.equal((await call("state")).p.flags[20]?.rating || 0, 0);
  await press("a");
  await list.getByRole("button", { name: "★ 9/10" }).focus();
  await press("a");
  await until(
    () => call("state"),
    (s) => s.p.flags[20]?.rating === 9,
  );
  assert.equal(
    await p.evaluate(() => document.activeElement?.getAttribute("aria-label")),
    "Calificación",
  );
  await focus(".episodes .line .still");
  await press("a");
  await p.waitForFunction(
    () => (document.querySelector("video")?.currentTime || 0) > 0.2,
  );
  assert.equal(await p.locator(".hints").count(), 0, "sobre el vídeo, nada");
  await press("b");
  await p.locator(".player").waitFor({ state: "detached" });

  // Un año concreto entre casi cincuenta.
  await p.goto(base + "#/explorar");
  await p.locator(".poster").nth(3).waitFor();
  await focus("[aria-label=Año]");
  await press("a");
  await p.getByRole("dialog", { name: "Año" }).waitFor();
  await photo(p, "año");
  await press("b");
  assert.deepEqual(errors, []);
});

test("sofá: lo que no se abre explica por qué y deja reintentar", async (t) => {
  const { base, p } = await server(t, 4412);
  const press = await pad(p);
  let asked = 0;
  await p.route("**/stream", (r) => {
    asked++;
    return r.fulfill({
      status: 400,
      json: { error: "El servidor no responde" },
    });
  });
  await p.route("**/offers", (r) =>
    r.fulfill({
      json: {
        errors: [],
        offers: { "20:1:9": { provider: "AnimeAV1", thumbnail: "" } },
      },
    }),
  );
  await p.goto(base + "#/anime/20");
  await p.locator(".episodes .line").nth(8).locator(".still").click();
  const box = p.getByRole("dialog", { name: "No se pudo abrir" });
  await box.waitFor();
  await photo(p, "fallo");
  const before = asked;
  await press("a");
  await until(
    async () => asked,
    (n) => n > before,
  );
  await box.waitFor();
  await press("b");
  await box.waitFor({ state: "detached" });
});

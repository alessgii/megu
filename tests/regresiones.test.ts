// Fallos que ya ocurrieron: cada prueba fallaba antes de su arreglo.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import type { Page } from "playwright";
import { server, until } from "./server.ts";

const watch = async (p: Page, base: string, nth = 0) => {
  await p.goto(base + "#/anime/20");
  await p.getByRole("button", { name: "Ver", exact: true }).nth(nth).click();
  await p.waitForFunction(
    () => (document.querySelector("video")?.currentTime || 0) > 0.2,
  );
};
const jump = (p: Page, at: number) =>
  p.evaluate((at) => {
    const v = document.querySelector("video")!;
    v.currentTime = v.duration + at;
  }, at);

test("conexión: un fallo suelto no deja a Megu sin conexión", async () => {
  const net = await import("../server/net.ts"),
    real = globalThis.fetch;
  let calls = 0,
    bad = 0;
  globalThis.fetch = async () => {
    if (calls++ < bad) throw new TypeError("fetch failed");
    return new Response("");
  };
  try {
    bad = 2;
    assert.equal(await net.probe(), true, "falló una vez y contestó después");
    assert.equal(net.online(), true);
    calls = 0;
    bad = Infinity;
    assert.equal(await net.probe(), false, "si nunca contesta, sí");
  } finally {
    globalThis.fetch = real;
  }
});

test("conexión: vuelve después de quedarse sin ninguna red", async () => {
  const net = await import("../server/net.ts"),
    real = { fetch: globalThis.fetch, list: os.networkInterfaces };
  let list = {};
  os.networkInterfaces = () => list;
  syncBuiltinESMExports();
  globalThis.fetch = async () => new Response("");
  try {
    assert.equal(await net.probe(), false, "sin interfaces no hay conexión");
    list = { eth0: [{ address: "192.168.0.2", internal: false }] };
    assert.equal(await net.probe(), true, "al volver la red se recupera");
  } finally {
    globalThis.fetch = real.fetch;
    os.networkInterfaces = real.list;
    syncBuiltinESMExports();
  }
});

test("conexión: lo pausado al perderla no vuelve a la cola", async (t) => {
  const { tmp, call } = await server(t, 4401);
  writeFileSync(tmp + "/offline", "");
  await call("queue", {
    id: 20,
    season: 1,
    provider: "",
    quality: 0,
    rows: [
      {
        episode: 9,
        url: "https://mega.nz/file/AAAAAAAA#" + "A".repeat(43),
        provider: "Directo",
        quality: 0,
        audio: "und",
        sub: "und",
      },
    ],
  });
  // El fallo salta al momento; la comprobación de la red tarda un poco más.
  await sleep(1500);
  await call("task", { key: "20:1:9", action: "Pausada" });
  await sleep(4000);
  assert.equal((await call("state")).jobs[0].state, "Pausada");
});

test("control remoto: no acumula avisos con el puerto ocupado", async (t) => {
  const blocker = createServer().listen(4403, "127.0.0.1");
  await once(blocker, "listening");
  t.after(() => blocker.close());
  const { log } = await server(t, 4402, {
    MEGU_REMOTE_HOST: "127.0.0.1",
    MEGU_REMOTE_PORT: "4403",
  });
  await sleep(4500);
  assert.doesNotMatch(log(), /MaxListenersExceeded/);
});

test("reproductor: siguiente sin fuente, panel y temporizador", async (t) => {
  const { base, call, p, errors } = await server(t, 4404);
  // Esc cierra lo de encima, no el vídeo.
  await watch(p, base);
  await p.getByRole("button", { name: "A continuación", exact: true }).click();
  await p.locator(".drawer").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".drawer").waitFor({ state: "detached" });
  assert.equal(await p.locator(".player").count(), 1);

  // Sin tiempos de ending se ve hasta el último segundo.
  await call("playlist", { action: "set", keys: ["20:1:2"], marathon: true });
  await p.keyboard.press("Escape");
  await p.locator(".player").waitFor({ state: "detached" });
  await call("playlist", { action: "set", keys: ["20:1:9"], marathon: true });
  await watch(p, base, 2);
  await until(
    () => call("state"),
    (s) => s.queue.keys[0] === "20:1:9",
  );
  await sleep(2500);
  await jump(p, -13);
  await p.getByText(/Sigue en \d+ s/).waitFor();
  await sleep(8000);
  assert.equal(
    await p.locator(".player").getByText("Abriendo").count(),
    0,
    "aún quedan 5 s de este",
  );
  // El siguiente no tiene fuente: se dice y se puede reintentar.
  const end = p.locator(".finale");
  await end.waitFor({ timeout: 15000 });
  await end.getByText(/No se pudo abrir T1 E9/).waitFor();
  await end.getByRole("button", { name: "Reintentar" }).waitFor();
  await end.getByRole("button", { name: "Salir" }).click();
  await p.locator(".player").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
});

test("temporizador: vencido sin vídeo no salta en el siguiente", async (t) => {
  const { base, p } = await server(t, 4405);
  let at: number | undefined = Date.now() - 1000;
  const sent: string[] = [];
  // El servidor aún no lo ha borrado.
  await p.route("**/state*", async (route) => {
    const r = await route.fetch(),
      s = await r.json();
    await route.fulfill({ json: { ...s, sleep: at ? { at } : null } });
  });
  await p.route("**/sleep", async (route) => {
    sent.push(route.request().postData() || "");
    at = undefined;
    await route.fulfill({ json: {} });
  });
  await watch(p, base);
  await sleep(600);
  assert.equal(await p.getByText("Se acabó el temporizador").count(), 0);
  assert.equal(
    await p.evaluate(() => document.querySelector("video")!.paused),
    false,
  );
  assert.deepEqual(sent, ['{"value":"off"}']);
  // Uno que vence viéndolo sí lo detiene.
  at = Date.now() + 4000;
  await p.getByText("Se acabó el temporizador").waitFor();
  assert.equal(
    await p.evaluate(() => document.querySelector("video")!.paused),
    true,
  );
});

test("consola de la TV: no ofrece MPV ni ventanas sin salida", async (t) => {
  const { base, p } = await server(t, 4406, { MEGU_KIOSKO: "prueba" });
  await p.goto(base + "#/anime/20");
  await p.getByRole("button", { name: "Ver", exact: true }).first().waitFor();
  assert.equal(await p.locator('a[target="_blank"]').count(), 0);
  await p.getByRole("button", { name: "Ver", exact: true }).first().click();
  await p.getByRole("button", { name: "Opciones de reproducción" }).click();
  await p.getByRole("menu").getByText("Dormir").waitFor();
  assert.equal(await p.getByText("MPV").count(), 0);
});

test("partidas: si no se guarda, no se sale sin decirlo", async (t) => {
  const { tmp, base, p, errors } = await server(t, 4407);
  mkdirSync(tmp + "/roms/gba", { recursive: true });
  writeFileSync(tmp + "/roms/gba/Prueba.gba", "rom");
  // Un motor de mentira: solo importa qué se hace con lo que entrega.
  await p.route("**/emu.html*", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<script>
        const nada = () => {};
        window.consola = { log: [], start: async () => {}, press: nada,
          battery: async () => new Uint8Array([1, 2, 3]),
          snapshot: async () => new Uint8Array([4, 5, 6]),
          picture: async () => undefined, hold: nada, freeze: nada, loud: nada,
          volume: nada, reset: nada, close: nada, cost: () => ({ frames: 1, busy: 0 }) };
        parent.postMessage("consola", "*");
      </script>`,
    }),
  );
  await p.route("**/motor/**", (r) =>
    r.fulfill({ json: { ready: true, done: 1 } }),
  );
  let broken = true,
    kept = 0;
  await p.route("**/partidas/**", (r) => {
    if (r.request().method() !== "PUT") return r.continue();
    if (broken) return r.fulfill({ status: 500, json: { error: "lleno" } });
    kept++;
    return r.fulfill({ json: { ok: true } });
  });
  await p.goto(base + "#/arcade/advance/Prueba.gba");
  const screen = p.locator(".emu canvas, canvas[role=img]").first();
  await p.waitForFunction(() =>
    [...document.querySelectorAll("canvas[role=img]")].some((c) =>
      c.getAttribute("aria-label")?.startsWith("Jugando a"),
    ),
  );
  await p.keyboard.press("Escape");
  const row = (name: string) => p.getByRole("button", { name, exact: true });
  await row("Al estante").click();
  await row("Salir sin guardar").waitFor();
  assert.match((await screen.getAttribute("aria-label"))!, /No se guardó/);
  broken = false;
  await row("Guardar otra vez").click();
  await row("Al estante").click();
  await p.waitForFunction(() => !/Prueba/.test(location.hash));
  assert.equal(kept, 2, "la pila y el momento, una sola vez");
  assert.deepEqual(errors, []);
});

test("ficha: se vuelve a pedir pasado un tiempo", async (t) => {
  const { tmp, call } = await server(t, 4408, { MEGU_STALE: "800" });
  const episodes = async () => {
    await call("inspect", { id: 20 });
    return (await call("state")).items[20].episodes;
  };
  const first = await episodes();
  writeFileSync(tmp + "/estreno", "");
  await sleep(1000);
  assert.equal(await episodes(), first + 1);
  // Vencida y sin conexión, vale lo que ya se sabía.
  writeFileSync(tmp + "/offline", "");
  await sleep(1000);
  assert.equal(await episodes(), first + 1);
});

test("mando: ver en el celular reproduce y retoma sin enviar órdenes a la TV", async (t) => {
  const origin = "http://127.0.0.1:4440";
  const { p, call, base, errors } = await server(t, 4439, {
    MEGU_REMOTE_HOST: "127.0.0.1",
    MEGU_REMOTE_PORT: "4440",
  });
  await p.setViewportSize({ width: 390, height: 800 });
  const open = () =>
    p.getByRole("button", { name: "Ver aquí T1 E1", exact: true }).click();
  await p.goto(origin);
  await p.getByRole("button", { name: "Biblioteca", exact: true }).click();
  await p.locator("#shows .card").first().click();
  assert.equal(
    (await fetch(origin + "/mobile/video/00000000-0000-4000-8000-000000000000"))
      .status,
    404,
  );
  const created = p.waitForResponse(
    (r) => r.url() === origin + "/mobile/session",
  );
  await open();
  const { url } = await (await created).json();
  const range = await fetch(origin + url, { headers: { Range: "bytes=0-31" } });
  assert.equal(range.status, 206);
  assert.equal((await range.arrayBuffer()).byteLength, 32);
  await p.waitForFunction(
    () =>
      document.querySelector<HTMLVideoElement>("#mobile-video")!.currentTime >
      0.2,
  );
  await p.locator("#mobile-video").evaluate((v) => {
    (v as HTMLVideoElement).currentTime = 15;
  });
  await p.waitForFunction(() => {
    const v = document.querySelector<HTMLVideoElement>("#mobile-video")!;
    return !v.seeking && v.currentTime >= 15;
  });
  const saved = p.waitForResponse(
    (r) => r.url() === origin + "/mobile/progress" && r.ok(),
  );
  await p
    .getByRole("button", { name: "Cerrar vídeo en este dispositivo" })
    .click();
  await saved;
  assert.ok((await call("state")).p.watch["20:1:1"].pos >= 15);
  await open();
  await p.waitForFunction(
    () =>
      document.querySelector<HTMLVideoElement>("#mobile-video")!.currentTime >=
      15,
  );
  assert.deepEqual(await (await fetch(base + "remote-poll")).json(), []);
  assert.deepEqual(errors, []);
});

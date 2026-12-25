import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { launch } from "./tests/browser.ts";
import { fresh, merge, today, upgrade } from "./model.ts";
import { playlist } from "./queue.ts";
import { slugFor } from "./jkanime.ts";
import { searches } from "./series.ts";
import { temporary } from "./tests/temp.ts";

async function until(get: () => Promise<any>, ok: (v: any) => unknown) {
  let v = await get();
  for (let i = 0; i < 90 && !ok(v); i++) {
    await sleep(150);
    v = await get();
  }
  assert.ok(ok(v), JSON.stringify(v)?.slice(0, 600));
  return v;
}
async function server(t: TestContext, port: number, env: object = {}) {
  const tmp = temporary("features"),
    root = tmp + "/library",
    base = "http://127.0.0.1:" + port + "/";
  mkdirSync(root);
  copyFileSync("data/discover.json", tmp + "/discover.json");
  const first = root + "/Naruto S01E01.webm";
  execFileSync("ffmpeg", [
    ..."-nostdin -loglevel error -f lavfi -i testsrc2=size=160x90:rate=5 -t 100 -g 5 -c:v libvpx -deadline realtime".split(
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
      env: {
        ...process.env,
        MEGU_TEST: "1",
        MEGU_DATA: tmp,
        PORT: String(port),
        ...env,
      },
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
    const v = (await r.json()) as any;
    if (!r.ok) throw Error(v.error);
    return v;
  };
  await call("config", { root, limit: 1 });
  await call("scan", {});
  await until(
    () => call("state"),
    (s) => !s.scanning,
  );
  const b = await launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 1200, height: 700 } });
  p.setDefaultTimeout(9000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  return { tmp, base, call, b, p, errors };
}

test("cola, días y perfiles anteriores", () => {
  let saved: any;
  const q = playlist(
    undefined,
    (x) => (saved = structuredClone(x)),
    (k) => k !== "1:1:2",
  );
  q.apply({
    action: "set",
    keys: ["1:1:2", "1:1:3", "1:1:3", "1:1:4"],
    marathon: true,
  });
  assert.deepEqual(saved.keys, ["1:1:2", "1:1:3", "1:1:4"]);
  // Lo que no se puede reproducir ahora se queda esperando.
  assert.equal(q.apply({ action: "next" }).key, "1:1:3");
  assert.deepEqual(saved.keys, ["1:1:2", "1:1:4"]);
  q.apply({ action: "up", key: "1:1:4" });
  assert.deepEqual(saved.keys, ["1:1:4", "1:1:2"]);
  q.apply({ action: "clear" });
  assert.equal(saved.marathon, false);

  const old: any = fresh("A");
  delete old.days;
  delete old.dismissed;
  delete old.prefs.skip;
  const at = new Date(2026, 4, 3, 23, 30).getTime();
  old.watch["20:1:1"] = { pos: 9, seen: true, at, seconds: 1200 };
  old.watch["20:1:2"] = { pos: 0, seen: true, at, seconds: 0 };
  upgrade(old);
  assert.deepEqual(old.days, { "2026-05-03": { seconds: 1200, episodes: 1 } });
  assert.equal(old.prefs.skip, "button");
  // Restaurar la misma copia dos veces no duplica el tiempo.
  assert.deepEqual(merge(old, old, "latest").days, old.days);
});

test("películas con «Movie» en otro sitio del título", () => {
  const link = (slug: string, title: string) =>
    '<h5><a  href="https://jkanime.net/' + slug + '/">' + title + "</a></h5>";
  const html =
    link("tv", "Jujutsu Kaisen (TV)") +
    link("cero", "Jujutsu Kaisen 0 Movie") +
    link("kaigyoku", "Jujutsu Kaisen Movie: Kaigyoku/Gyokusetsu");
  const film = (romaji: string, format = "MOVIE"): any => ({
    title: { romaji, english: null },
    format,
  });
  const recap = film("Jujutsu Kaisen: Kaigyoku・Gyokusetsu");
  assert.equal(slugFor(html, recap), "kaigyoku");
  assert.deepEqual(searches(recap), [recap.title.romaji, "Jujutsu Kaisen"]);
  assert.equal(slugFor(html, film("Jujutsu Kaisen 0")), "cero");
  assert.equal(slugFor(html, film("Jujutsu Kaisen", "TV")), "tv");
  // Ni una serie toma una película, ni una película desconocida toma la serie.
  assert.equal(slugFor(html, film("Jujutsu Kaisen 0", "TV")), undefined);
  assert.equal(slugFor(link("tv", "K-ON!"), film("K-ON! Movie")), undefined);
});

test("reproductor · saltar opening, tiempo medido y maratón", async (t) => {
  const { base, call, p, errors } = await server(t, 4386);
  await p.goto(base + "#/anime/20");
  await p.getByRole("button", { name: "Maratón" }).click();
  await p.waitForFunction(
    () => (document.querySelector("video")?.currentTime || 0) > 0.3,
  );
  const s = await call("state");
  assert.equal(s.queue.marathon, true);
  assert.equal(s.queue.keys[0], "20:1:2");
  // En maratón el opening se salta solo, y se puede volver a ver.
  await p.getByText("Opening omitido").waitFor();
  const now = () =>
    p.evaluate(() => document.querySelector("video")!.currentTime);
  assert.ok((await now()) >= 19);
  await p.getByRole("button", { name: "Verlo" }).click();
  await sleep(800);
  assert.ok((await now()) < 10);
  await p.getByRole("button", { name: "Saltar opening" }).click();
  assert.ok((await now()) >= 19);
  await sleep(2500);
  // Un salto largo no suma tiempo: solo cuenta lo reproducido.
  await p.evaluate(() => {
    document.querySelector("video")!.currentTime = 81;
  });
  await p.getByText(/Sigue en \d s/).waitFor();
  await p.waitForFunction(
    () => document.querySelector("video")?.dataset.episode === "20:1:2",
    null,
    { timeout: 12000 },
  );
  const after = await until(
    () => call("state"),
    (v) => v.p.watch["20:1:1"]?.seen && v.queue.keys[0] === "20:1:3",
  );
  const spent = after.p.watch["20:1:1"].seconds;
  assert.ok(spent > 5 && spent < 25, String(spent));
  const day = after.p.days[today()];
  assert.equal(day.episodes, 1);
  assert.ok(day.seconds >= spent);
  // Con la pestaña oculta los guardados se retrasan, pero no se pierde tiempo.
  await call("watch", {
    keys: ["20:1:3"],
    value: { pos: 60, seen: false, seconds: 60 },
  });
  assert.equal((await call("state")).p.watch["20:1:3"].seconds, 60);
  await p.keyboard.press("Escape");
  await p.locator(".player").waitFor({ state: "detached" });

  // Fuera del maratón solo se ofrece el botón.
  await call("playlist", { action: "clear" });
  await call("watch", {
    keys: ["20:1:2"],
    value: { pos: 0, seen: false, seconds: 0 },
  });
  await p.reload();
  await p.getByRole("button", { name: "Ver", exact: true }).nth(1).click();
  await p.getByRole("button", { name: "Saltar opening" }).waitFor();
  await sleep(1200);
  assert.ok((await now()) < 15);
  await p.keyboard.press("s");
  assert.ok((await now()) >= 19);
  await p.getByRole("button", { name: "A continuación" }).click();
  await p
    .getByRole("region", { name: "A continuación" })
    .getByText("T1 E3", { exact: true })
    .waitFor();
  assert.deepEqual(errors, []);
});

test("sin conexión · avisa, limita y vuelve solo", async (t) => {
  const { tmp, base, call, p, errors } = await server(t, 4387);
  await p.goto(base);
  await p.locator(".hero").waitFor();
  writeFileSync(tmp + "/offline", "");
  assert.equal((await call("network", {})).online, false);
  await p.getByText("Sin conexión", { exact: true }).waitFor();
  await p.getByRole("heading", { name: "Descargado en este equipo" }).waitFor();
  // El carrusel solo propone lo que se puede ver.
  assert.equal(await p.locator(".dots").count(), 0, "uno solo no se pasa");
  assert.equal(
    await p.getByRole("heading", { name: "Los más populares" }).count(),
    0,
  );
  await p.goto(base + "#/anime/20");
  await p.getByText("solo se pueden ver los episodios descargados").waitFor();
  assert.equal(await p.getByText("Necesita conexión").count(), 47);
  assert.equal(await p.getByText("Buscando fuentes").count(), 0);
  await p.getByRole("button", { name: "Ver", exact: true }).first().click();
  await p.waitForFunction(
    () => (document.querySelector("video")?.currentTime || 0) > 0.5,
  );
  await p.keyboard.press("Escape");
  await p.locator(".player").waitFor({ state: "detached" });
  await p.goto(base + "#/explorar");
  await p.getByText("Estás en modo sin conexión").waitFor();
  assert.equal(await p.getByText(/fetch failed/i).count(), 0);
  // Las descargas esperan sin gastar intentos.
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
  await sleep(1800);
  const waiting = (await call("state")).jobs[0];
  assert.equal(waiting.state, "En cola");
  assert.equal(waiting.tries, 0);
  rmSync(tmp + "/offline");
  // Vuelve sin tocar nada.
  await p
    .getByText("Sin conexión", { exact: true })
    .waitFor({ state: "detached" });
  await p.locator(".poster").first().waitFor();
  await until(
    () => call("state"),
    (s) => s.jobs[0].state === "Descargando",
  );
  assert.deepEqual(errors, []);
});

test("explorar, calendario, resumen y mi lista", async (t) => {
  const { base, call, p, errors } = await server(t, 4389, { MEGU_SEASON: "1" });
  await p.goto(base + "#/explorar");
  await p.locator(".poster").nth(3).waitFor();
  const total = await p.locator(".poster").count();
  await p.getByRole("button", { name: "Comedia" }).click();
  await p.waitForFunction((n) => {
    const now = document.querySelectorAll(".poster").length;
    return now > 0 && now < n;
  }, total);
  const some = await p.locator(".poster").count();
  await p.locator(".poster").nth(1).click();
  await p.waitForFunction(() => /^#\/anime\/5\d{6}$/.test(location.hash));
  // Una ficha que solo se había visto en Explorar se puede guardar.
  await p.getByRole("button", { name: "Mi lista" }).last().click();
  const id = Number((await p.evaluate(() => location.hash)).split("/")[2]);
  await until(
    () => call("state"),
    (s) => s.p.flags[id]?.list && s.items[id],
  );
  await p.goBack();
  // Ya conocida, deja de salir.
  await p.waitForFunction(
    (n) => document.querySelectorAll(".poster").length === n - 1,
    some,
  );
  await until(
    () => call("state"),
    (s) => s.season?.week?.length,
  );
  await p.goto(base + "#/calendario");
  // El simulador estrena todo en el primer día de la semana guardada.
  await p.locator(".days button").first().click();
  await p.locator(".agenda button").first().waitFor();
  await call("watch", {
    keys: ["20:1:1"],
    value: { pos: 95, seen: true, seconds: 90 },
  });
  await call("watch", {
    keys: ["20:1:2"],
    value: { pos: 0, seen: true, seconds: 0 },
  });
  await p.goto(base + "#/resumen");
  await p.getByRole("heading", { name: "Todo tu anime" }).waitFor();
  await p.locator(".facts").getByText("2 episodios").waitFor();
  await p.getByText(/1 episodios se importaron o se marcaron/).waitFor();
  await p
    .getByRole("button", {
      name: String(new Date().getFullYear()),
      exact: true,
    })
    .click();
  await p.locator(".facts").getByText("1 episodio").waitFor();
  const image = p.waitForEvent("download");
  await p.getByRole("button", { name: "Guardar imagen" }).click();
  assert.match((await image).suggestedFilename(), /^megu-.*\.png$/);
  await p.goto(base + "#/lista");
  assert.equal(await p.locator(".poster").count(), 1);
  assert.deepEqual(errors, []);
});

test("protector de pantalla", async (t) => {
  const { tmp, base, call, b, p, errors } = await server(t, 4379, {
    MEGU_REMOTE_HOST: "127.0.0.1",
    MEGU_REMOTE_PORT: "4398",
  });
  mkdirSync(tmp + "/art", { recursive: true });
  for (const [id, color] of [
    [20, "red"],
    [21202, "blue"],
    [21355, "green"],
  ])
    execFileSync("ffmpeg", [
      ..."-nostdin -v error -y -f lavfi -i".split(" "),
      "color=" + color + ":s=190x40",
      "-frames:v",
      "1",
      tmp + "/art/" + id + "wide.jpg",
    ]);
  await call("watch", {
    keys: ["20:1:1"],
    value: { pos: 0, seen: true, seconds: 0 },
  });
  const saver = p.getByRole("region", { name: "Protector de pantalla" });
  const gone = () => saver.waitFor({ state: "detached" });
  await p.clock.install();
  await p.goto(base + "#/biblioteca");
  await p.locator(".poster").first().waitFor();
  await p.clock.fastForward(170000);
  await sleep(1300);
  assert.equal(await saver.count(), 0);
  await p.clock.fastForward(20000);
  await saver.waitFor();
  assert.match(await saver.locator("time").innerText(), /^\d{1,2}:\d{2}/);

  // La tecla que lo quita no pulsa lo que hay detrás.
  await p.locator(".poster").first().focus();
  await p.keyboard.press("Enter");
  await gone();
  assert.equal(await p.evaluate(() => location.hash), "#/biblioteca");
  await p.clock.fastForward(185000);
  await saver.waitFor();
  await sleep(1000);
  await p.mouse.move(200, 200);
  await p.mouse.move(260, 260);
  await gone();
  await p.clock.fastForward(185000);
  await saver.waitFor();
  await p.mouse.click(260, 260);
  await gone();
  assert.equal(await p.evaluate(() => location.hash), "#/biblioteca");

  // El control remoto lo quita y reproduce.
  await p.clock.fastForward(185000);
  await saver.waitFor();
  const c = await b.newPage();
  await until(
    () => call("remote-info", {}),
    (i) => i.urls.length,
  );
  await c.goto("http://127.0.0.1:4398/");
  await c.getByRole("button", { name: "Biblioteca" }).click();
  await c.locator("#shows .card").first().click();
  await c.getByRole("button", { name: "Reproducir T1 E2" }).click();
  await p.waitForFunction(
    () => (document.querySelector("video")?.currentTime || 0) > 0.3,
  );
  assert.equal(await saver.count(), 0);
  // Mientras hay vídeo no aparece; en pausa sí.
  await p.clock.fastForward(200000);
  await sleep(1300);
  assert.equal(await saver.count(), 0);
  await p.evaluate(() => document.querySelector("video")!.pause());
  await sleep(1300);
  await p.clock.fastForward(185000);
  await saver.waitFor();
  await c.getByRole("button", { name: "Reproductor" }).click();
  await c.locator("#toggle").click();
  await gone();
  await p.waitForFunction(() => !document.querySelector("video")!.paused);
  // La guía pausa el episodio para preguntar por el arcade, y al decir que no sigue donde estaba.
  const stopped = () =>
      p.evaluate(() => document.querySelector("video")!.paused),
    door = p.getByRole("dialog", { name: "¿Entrar a Megu Arcade?" });
  await p.keyboard.press("g");
  await door.waitFor();
  assert.equal(await stopped(), true);
  await p.keyboard.press("Escape");
  await door.waitFor({ state: "detached" });
  await p.waitForFunction(() => !document.querySelector("video")!.paused);
  assert.equal(await p.locator(".player").count(), 1);

  // Al aceptar se cierra el episodio y se entra; «atrás» vuelve a la página de antes.
  const before = await p.evaluate(() => location.hash);
  await p.keyboard.press("g");
  await door.getByRole("button", { name: "Entrar" }).click();
  await p.waitForURL(/#\/arcade$/);
  await p.locator(".player").waitFor({ state: "detached" });
  await sleep(700);
  assert.match(p.url(), /#\/arcade$/);
  await p.goBack();
  await until(
    () => p.evaluate(() => location.hash),
    (hash) => hash === before,
  );

  // «Nunca» lo desactiva y «Probar ahora» lo muestra igualmente.
  await p.goto(base + "#/configuracion");
  await p.getByLabel("Aparece tras").selectOption("0");
  await until(
    () => call("state"),
    (s) => s.p.prefs.saver === 0,
  );
  await sleep(2500);
  await p.clock.fastForward(400000);
  await sleep(1300);
  assert.equal(await saver.count(), 0);
  await p.getByRole("button", { name: "Probar ahora" }).click();
  await saver.locator(".scene").first().waitFor();
  // La imagen cambia y el reloj se mueve de sitio.
  const look = () =>
    saver.evaluate((e) => [
      e.getAttribute("data-spot"),
      [...e.querySelectorAll<HTMLElement>(".scene")].at(-1)!.style
        .backgroundImage,
    ]);
  const first = await look();
  for (let i = 0; i < 12 && (await look())[1] === first[1]; i++) {
    await p.clock.fastForward(20000);
    await sleep(500);
  }
  const second = await look();
  assert.notEqual(second[1], first[1]);
  assert.notEqual(second[0], first[0]);
  assert.deepEqual(errors, []);
});

test("control remoto · cola que persiste, maratón, saltar y dormir", async (t) => {
  const { base, call, b, p, errors } = await server(t, 4390, {
    MEGU_REMOTE_HOST: "127.0.0.1",
    MEGU_REMOTE_PORT: "4397",
  });
  const lan = "http://127.0.0.1:4397/";
  await p.goto(base);
  const c = await b.newPage({ viewport: { width: 390, height: 844 } });
  c.setDefaultTimeout(9000);
  c.on("pageerror", (e) => errors.push(e.message));
  await until(
    () => call("remote-info", {}),
    (i) => i.urls.length,
  );
  await c.goto(lan);
  await c.getByText("Conectado", { exact: true }).waitFor();
  await c.getByRole("button", { name: "Biblioteca" }).click();
  await c.locator("#shows .card").first().click();
  await c.getByRole("button", { name: "Añadir T1 E3 a la cola" }).click();
  await until(
    () => call("state"),
    (s) => s.queue.keys[0] === "20:1:3",
  );
  await c.getByRole("button", { name: "Ver en modo maratón" }).click();
  await p.waitForFunction(
    () => (document.querySelector("video")?.currentTime || 0) > 0.3,
  );
  await c.getByText("Maratón", { exact: true }).first().waitFor();
  // En maratón se salta solo; al volver, el mando ofrece el botón.
  await p.getByRole("button", { name: "Verlo" }).click();
  await c.getByRole("button", { name: "Saltar opening" }).click();
  await p.waitForFunction(
    () => document.querySelector("video")!.currentTime >= 19,
  );
  await c.getByLabel("Temporizador para dormir").selectOption("episode");
  await until(
    () => call("state"),
    (s) => s.sleep?.episode,
  );
  // Con «este y ya» no empieza otro capítulo.
  await p.evaluate(() => {
    document.querySelector("video")!.currentTime = 98.5;
  });
  await p.getByText("Capítulo terminado").waitFor();
  assert.equal((await call("state")).sleep, null);
  await c.getByRole("button", { name: "Cerrar" }).click();
  await p.locator(".player").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
});

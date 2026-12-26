import { waitForMegu, stopMegu } from "./tests/process.ts";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import { copy, isolate, move } from "./kiosko/datos.ts";
import { connect, memory } from "./kiosko/medir.ts";
import { output, profile } from "./kiosko/sesion/sonido.ts";
import { saves } from "./saves.ts";
import { launch } from "./tests/browser.ts";
import { temporary } from "./tests/temp.ts";

async function megu(
  t: TestContext,
  port: number,
  mode?: string,
  extra: Record<string, string> = {},
) {
  const tmp = temporary("kiosko"),
    base = "http://127.0.0.1:" + port + "/";
  copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
  // Un systemctl de mentira: si algo intentara apagar, solo dejaría constancia.
  mkdirSync(tmp + "/bin");
  writeFileSync(
    tmp + "/bin/systemctl",
    `#!/bin/sh\necho "$@" >> ${tmp}/ordenes\n`,
    { mode: 0o755 },
  );
  const child = spawn(
    process.execPath,
    ["--import", "./tests/fixture.mjs", "server.ts"],
    {
      env: {
        ...process.env,
        PATH: [
          tmp + "/bin",
          path.resolve("tests/altavoz"),
          process.env.PATH,
        ].join(path.delimiter),
        MEGU_TEST: "1",
        MEGU_DATA: tmp,
        MEGU_KIOSKO: mode || "",
        MEGU_SHELL: "",
        ...extra,
        PORT: "" + port,
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(async () => {
    await stopMegu(child);
  });
  await waitForMegu(child);
  const order = (action: string, headers = {}) =>
    fetch(base + "energia", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ action }),
    });
  return { tmp, base, order };
}

test("energía: solo en el kiosko, solo dos órdenes y en prueba no se ejecuta nada", async (t) => {
  const plain = await megu(t, 4341),
    trial = await megu(t, 4342, "prueba"),
    real = await megu(t, 4343, "1");
  assert.equal((await plain.order("poweroff")).status, 403);
  assert.deepEqual(await (await trial.order("reboot")).json(), {
    simulated: true,
  });
  for (const m of [plain, trial])
    assert.ok(!readdirSync(m.tmp).includes("ordenes"));
  assert.equal((await real.order("halt; reboot")).status, 400);
  // Otra página no puede pedirlo.
  assert.equal(
    (await real.order("poweroff", { origin: "http://malo.example" })).status,
    403,
  );
  assert.ok(!readdirSync(real.tmp).includes("ordenes"));
  assert.equal((await real.order("poweroff")).status, 200);
  assert.ok(readdirSync(real.tmp).includes("ordenes"));
});

test("Apagar: pregunta con mando y teclado, y en la laptop queda como estaba", async (t) => {
  const plain = await megu(t, 4344),
    trial = await megu(t, 4345, "prueba"),
    b = await launch();
  t.after(() => b.close());
  const enter = async (base: string) => {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
    await p.addInitScript(() => {
      const w = window as any;
      w.held = [];
      const pad = () => ({
        id: "Prueba",
        index: 0,
        connected: true,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, (_, i) => ({
          pressed: w.held.includes(i),
          touched: false,
          value: +w.held.includes(i),
        })),
      });
      navigator.getGamepads = () => [pad()] as any;
      localStorage.setItem("arcade-boot", "none");
    });
    await p.goto(base + "#/arcade");
    await p.locator(".ma.vis").waitFor();
    return p;
  };
  const p = await enter(trial.base),
    ask = p.getByRole("dialog", { name: "¿Qué hacemos?" }),
    tap = async (n: number) => {
      await p.evaluate((n) => ((window as any).held = [n]), n);
      await p.waitForTimeout(120);
      await p.evaluate(() => ((window as any).held = []));
      await p.waitForTimeout(120);
    };
  // El primer botón solo sienta al jugador.
  await p.evaluate(() => ((window as any).held = [10]));
  await p.waitForTimeout(700);
  await p.evaluate(() => ((window as any).held = []));
  await p.waitForTimeout(400);
  await p.evaluate(() => ((window as any).held = [1]));
  await ask.waitFor();
  // El B que la abrió no la cierra al seguir pulsado.
  await p.waitForTimeout(500);
  assert.ok(await ask.isVisible());
  await p.evaluate(() => ((window as any).held = []));
  await p.waitForTimeout(150);
  await tap(1);
  await ask.waitFor({ state: "detached" });
  assert.ok(await p.locator(".ma.vis").isVisible());
  // Reiniciar, con el mando: se dice que es una prueba y se vuelve al estante.
  await p.getByRole("button", { name: /^Apagar/ }).click();
  await ask.waitFor();
  await tap(15);
  await tap(0);
  await p.getByText("Aquí se reiniciaría el equipo").waitFor();
  await tap(0);
  await p.getByRole("dialog").waitFor({ state: "detached" });
  // Con teclado: mantener Esc, dos a la derecha y Enter.
  await p.keyboard.down("Escape");
  await ask.waitFor();
  await p.keyboard.up("Escape");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Enter");
  await p.getByText("Aquí se apagaría el equipo").waitFor();
  await p.keyboard.press("Escape");
  await p.getByRole("dialog").waitFor({ state: "detached" });
  // Megu anime sale del arcade como siempre.
  await p.getByRole("button", { name: /^Apagar/ }).click();
  await p.getByRole("button", { name: "Megu anime" }).click();
  await p.locator(".ma").waitFor({ state: "detached" });
  await p.getByRole("button", { name: "Explorar", exact: true }).waitFor();
  // En el anime, un toque hace lo de siempre y mantener la guía pregunta qué hacer.
  const door = p.getByRole("dialog", { name: "¿Entrar a Megu Arcade?" });
  await tap(16);
  await door.waitFor();
  await tap(16);
  await door.waitFor({ state: "detached" });
  await p.evaluate(() => ((window as any).held = [16]));
  await p.waitForTimeout(250);
  assert.equal(await p.getByRole("dialog").count(), 0);
  await ask.waitFor();
  await p.evaluate(() => ((window as any).held = []));
  await p.waitForTimeout(150);
  assert.ok(await ask.isVisible());
  await p.getByText("Seguir en el anime").waitFor();
  await tap(1);
  await ask.waitFor({ state: "detached" });
  // Con la tecla G, la pregunta sale sola y soltarla no la cierra.
  await p.keyboard.press("g");
  await door.waitFor();
  await p.keyboard.press("g");
  await door.waitFor({ state: "detached" });
  await p.keyboard.down("g");
  await ask.waitFor();
  assert.equal(await door.count(), 0);
  await p.keyboard.up("g");
  await p.waitForTimeout(150);
  assert.ok(await ask.isVisible());
  await p.getByRole("button", { name: "Megu Arcade" }).click();
  await p.locator(".ma.vis").waitFor();
  const q = await enter(plain.base);
  await q.getByRole("button", { name: /^Apagar/ }).click();
  await q.locator(".ma").waitFor({ state: "detached" });
  assert.equal(await q.getByRole("dialog").count(), 0);
});

test("navegador: lo suyo queda en data/ y un navegador nuevo lo recibe", async (t) => {
  const { base, tmp } = await megu(t, 4346),
    b = await launch();
  t.after(() => b.close());
  const old = await b.newPage();
  await old.addInitScript(() => {
    localStorage.setItem("arcade-half-snake", '{"a":1}');
    localStorage.setItem("arcade-light", "on");
    localStorage.setItem("otra-cosa", "no");
  });
  await old.goto(base);
  await old.getByRole("button", { name: "Explorar", exact: true }).waitFor();
  await old.evaluate(async () => {
    const all: Promise<void>[] = [];
    window.dispatchEvent(new CustomEvent("megu-keep", { detail: all }));
    await Promise.all(all);
  });
  assert.equal(readdirSync(tmp + "/navegador").length, 1);
  const fresh = await (await b.newContext()).newPage();
  await fresh.goto(base);
  await fresh.getByRole("button", { name: "Explorar", exact: true }).waitFor();
  const got = await fresh.evaluate(() => ({ ...localStorage }));
  assert.equal(got["arcade-half-snake"], '{"a":1}');
  assert.ok(!("arcade-light" in got) && !("otra-cosa" in got));
  const bad = await fetch(base + "navegador", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "../../x", data: {} }),
  });
  assert.equal(bad.status, 400);
});

test("datos: la copia es fiel, no pisa nada y no toca los originales", async () => {
  const from = temporary("origen"),
    to = temporary("copia") + "/datos",
    db = new DatabaseSync(from + "/megu.sqlite");
  // Abierta y con cambios aún en el diario, como con Megu en marcha.
  db.exec("PRAGMA journal_mode=WAL;CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT)");
  const put = db.prepare("INSERT INTO kv VALUES(?,?)");
  put.run("config", '{"root":"/home/a/Vídeos/Megu","limit":2}');
  put.run(
    "files",
    '{"1:1:1":"/home/a/Vídeos/Megu/uno.mkv","2:1:1":"/otra/dos.mkv"}',
  );
  put.run(
    "jobs",
    '[{"state":"Completa","path":"/home/a/Vídeos/Megu/uno.mkv"},{"state":"En cola","path":"/x"}]',
  );
  mkdirSync(from + "/roms/partidas/gba", { recursive: true });
  writeFileSync(from + "/roms/partidas/gba/a.gba.srm", "pila");
  writeFileSync(from + "/roms/partidas/gba/b.srm.12.tmp", "a medias");
  mkdirSync(from + "/copias");
  const before = readFileSync(from + "/megu.sqlite");
  await copy(from, to);
  assert.deepEqual(readFileSync(from + "/megu.sqlite"), before);
  assert.equal(
    readFileSync(to + "/roms/partidas/gba/a.gba.srm", "utf8"),
    "pila",
  );
  assert.ok(!existsSync(to + "/roms/partidas/gba/b.srm.12.tmp"));
  assert.ok(!existsSync(to + "/copias"));
  await assert.rejects(copy(from, to), /no se tocan/);
  const read = (k: string) => {
    const d = new DatabaseSync(to + "/megu.sqlite", { readOnly: true }),
      v = JSON.parse(String(d.prepare("SELECT v FROM kv WHERE k=?").get(k)!.v));
    d.close();
    return v;
  };
  move(to, "/home/megu/Vídeos/Megu", "/home/a/Vídeos/Megu");
  assert.deepEqual(read("files"), {
    "1:1:1": "/home/megu/Vídeos/Megu/uno.mkv",
    "2:1:1": "/otra/dos.mkv",
  });
  assert.equal(read("config").root, "/home/megu/Vídeos/Megu");
  isolate(to, to + "/anime");
  assert.equal(read("jobs").length, 1);
  assert.equal(read("config").root, to + "/anime");
  db.close();
});

test("sonido: HDMI si hay TV, sin quitárselo a unos auriculares", () => {
  const sink = (name: string, type: string, availability: string) => ({
      name,
      active_port: "p",
      ports: [{ name: "p", type, availability }],
    }),
    speaker = sink("alsa_output.altavoz", "Speaker", "unknown"),
    tv = (n: number, how: string) => sink("alsa_output.HDMI" + n, "HDMI", how);
  const all = [speaker, tv(1, "not available"), tv(2, "available")];
  assert.equal(output(all, speaker.name), "alsa_output.HDMI2");
  assert.equal(output(all, "alsa_output.HDMI2"), undefined);
  assert.equal(output(all, "bluez_output.AA"), undefined);
  assert.equal(
    output([speaker, tv(1, "not available")], speaker.name),
    undefined,
  );
  const card = {
    name: "c",
    active_profile: "analog",
    profiles: {
      analog: { priority: 9, available: true, sinks: 1 },
      "hdmi-stereo": { priority: 5, available: true, sinks: 1 },
      "hdmi-surround": { priority: 7, available: false, sinks: 1 },
    },
    ports: {
      hdmi: {
        type: "HDMI",
        availability: "available",
        profiles: ["hdmi-stereo", "hdmi-surround"],
      },
    },
  };
  assert.equal(profile(card), "hdmi-stereo");
  assert.equal(profile({ ...card, active_profile: "hdmi-stereo" }), undefined);
  card.ports.hdmi.availability = "not available";
  assert.equal(profile(card), undefined);
});

test("medir: cuadros de la página y memoria", async (t) => {
  const b = await launch({ args: ["--remote-debugging-port=9334"] });
  t.after(() => b.close());
  const p = await b.newPage();
  await p.goto("data:text/html,<p>hola");
  const c = await connect(9334);
  const first = await c.read();
  await p.waitForTimeout(500);
  const then = await c.read();
  assert.ok(then!.page > first!.page);
  assert.equal(then!.game, null);
  assert.ok(memory().megu > 0);
  c.close();
});

// Un Shell de mentira: basta con que su socket esté abierto.
async function impostor() {
  const path_ = temporary("shell") + "/shell.sock",
    clients = new Set<net.Socket>(),
    fake = net.createServer((c) => {
      clients.add(c);
      c.on("error", () => {});
    });
  fake.listen(path_);
  await once(fake, "listening");
  return { path_, clients, fake };
}

test("Shell: un solo aviso de mando al tomar y devolver la pantalla", async (t) => {
  const { path_, clients, fake } = await impostor();
  const disconnect = () => {
    for (const c of clients) c.destroy();
    if (fake.listening) fake.close();
  };
  t.after(disconnect);
  const { base } = await megu(t, 4441, "prueba", { MEGU_SHELL: path_ }),
    b = await launch();
  t.after(() => b.close());
  const p = await b.newPage(), over = await b.newPage();
  for (const page of [p, over]) page.setDefaultTimeout(8000);
  const overlayReady = over.waitForResponse(base + "shell/encima");
  await over.goto(base + "encima.html");
  await overlayReady;
  const { promise: ready, resolve: connect } = Promise.withResolvers<void>();
  t.after(() => connect());
  await p.route("**/shell/pagina?*", async (route) => {
    if (route.request().method() === "GET") await ready;
    await route.continue();
  });
  await p.route("**/mandos", (route) => route.fulfill({ json: { plugged: 0 } }));
  await p.goto(base + "?pantalla=consola");
  await p.locator("header").waitFor();
  await p.evaluate(() => {
    let changes = 0;
    window.addEventListener("megu-shell", () => {
      document.body.dataset.shellChanges = String(++changes);
    });
  });
  const changes = (n: number) =>
    p.locator(`body[data-shell-changes="${n}"]`).waitFor();
  const say = (detail: { text: string; more?: string; gone?: boolean }) =>
    p.evaluate(
      (detail) => window.dispatchEvent(new CustomEvent("megu-pad", { detail })),
      detail,
    );
  const local = p.locator(".pad-news"),
    above = over.locator(".pad-news"),
    connected = {
      text: "Mando conectado",
      more: "Pulsa cualquier botón para usarlo",
    };
  await say(connected);
  await local.waitFor();
  connect();
  await changes(1);
  await say(connected);
  await above.filter({ hasText: connected.text }).waitFor();
  assert.equal(await local.count(), 0, "Shell y la página no se superponen");
  disconnect();
  await changes(2);
  const gone = { text: "Mando desconectado", gone: true };
  await say(gone);
  await local.filter({ hasText: gone.text }).waitFor();
  assert.equal(await above.filter({ hasText: gone.text }).count(), 0);
});

test("Shell: la guía se dibuja fuera, y sin él vuelve a la página", async (t) => {
  const plain = await megu(t, 4348);
  assert.equal((await fetch(plain.base + "shell/pagina")).status, 404);
  const { path_, clients, fake } = await impostor();
  const { base } = await megu(t, 4349, "prueba", { MEGU_SHELL: path_ }),
    b = await launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } }),
    over = await b.newPage({ viewport: { width: 1366, height: 768 } });
  for (const x of [p, over]) x.setDefaultTimeout(8000);
  const errors: string[] = [];
  for (const x of [p, over]) x.on("pageerror", (e) => errors.push(e.message));
  await over.goto(base + "encima.html");
  await p.addInitScript(() => localStorage.setItem("arcade-boot", "none"));
  await p.goto(base + "?pantalla=consola");
  await p.locator("header").waitFor();
  await p.waitForTimeout(400);
  const inside = p.locator(".mg"),
    guide = over.getByRole("dialog", { name: "Menú guía" }),
    ring = () => over.evaluate(() => (window as any).guia());
  // Sobre el anime: se abre fuera y la página no dibuja nada.
  await ring();
  await guide.waitFor();
  assert.equal(await inside.count(), 0);
  assert.equal(await p.getByRole("dialog").count(), 0);
  await guide.getByRole("button", { name: "Ir al arcade" }).click();
  await p.waitForFunction(() => location.hash === "#/arcade");
  await p.locator(".ma.vis").waitFor();
  await guide.waitFor({ state: "detached" });
  // En el arcade, un ajuste cambiado fuera llega a la página.
  await ring();
  await guide.waitFor();
  await guide.getByRole("button", { name: "Sonido", exact: true }).click();
  await guide.getByRole("button", { name: /^Silenciar Megu/ }).click();
  await p.waitForFunction(() => localStorage["arcade-quiet"] === "1");
  await ring();
  await guide.waitFor({ state: "detached" });
  // Apagar se pregunta, empieza por «Cancelar» y en prueba solo se dice.
  await ring();
  await guide.waitFor();
  await guide.getByRole("button", { name: "Salir", exact: true }).click();
  await guide.getByRole("button", { name: "Apagar equipo" }).click();
  await guide.getByRole("heading", { name: "¿Apagar el equipo?" }).waitFor();
  assert.equal(
    await guide.locator(".mg-rows [aria-current]").innerText(),
    "Cancelar",
  );
  await guide.getByRole("button", { name: "Apagar", exact: true }).click();
  await guide.getByText("Modo de prueba: aquí se apagaría").waitFor();
  await ring();
  await guide.waitFor({ state: "detached" });
  // Una partida: se pausa al abrir y sigue si Shell se cae.
  await p.evaluate(() => (location.hash = "#/arcade/snake"));
  await p.locator(".room.snake").waitFor();
  await p.waitForTimeout(1200);
  await ring();
  await guide.getByRole("button", { name: "Volver al estante" }).waitFor();
  for (const c of clients) c.destroy();
  fake.close();
  // Sin Shell, la guía es la de siempre, dentro de la página.
  await guide.waitFor({ state: "detached" });
  await p.waitForTimeout(300);
  await p.keyboard.press("g");
  await inside.waitFor();
  assert.deepEqual(errors, []);
});

test("contexto: cada pantalla el suyo, y se borra con ella", async (t) => {
  const { path_, clients, fake } = await impostor();
  t.after(() => {
    for (const c of clients) c.destroy();
    fake.close();
  });
  const { base, tmp } = await megu(t, 4350, "prueba", { MEGU_SHELL: path_ }),
    b = await launch();
  t.after(() => b.close());
  mkdirSync(tmp + "/art", { recursive: true });
  // Lo que oye Shell.
  const heard: any[] = [],
    stop = new AbortController();
  t.after(() => stop.abort());
  void (async () => {
    const r = await fetch(base + "shell/encima", { signal: stop.signal });
    let rest = "";
    for await (const part of r.body!.pipeThrough(new TextDecoderStream())) {
      const all = (rest + part).split("\n\n");
      rest = all.pop()!;
      for (const x of all)
        if (x.startsWith("data: ")) heard.push(JSON.parse(x.slice(6)));
    }
  })().catch(() => {});
  const last = () => heard.filter((x) => x.type === "contexto").at(-1),
    until = async (ok: () => boolean, what: string) => {
      for (let i = 0; i < 120 && !ok(); i++)
        await new Promise((r) => setTimeout(r, 50));
      assert.ok(ok(), what + ": " + JSON.stringify(last()));
    },
    is = (titulo: string) =>
      until(() => last()?.context?.titulo === titulo, titulo);
  await until(() => last()?.open === false, "aún no hay pantalla");
  const size = { viewport: { width: 1366, height: 768 } },
    over = await b.newPage(size),
    tv = await b.newPage(size),
    other = await b.newPage(size),
    errors: string[] = [];
  for (const x of [over, tv, other]) {
    x.setDefaultTimeout(8000);
    x.on("pageerror", (e) => errors.push(e.message));
    await x.addInitScript(() => localStorage.setItem("arcade-boot", "none"));
  }
  const guide = over.getByRole("dialog", { name: "Menú guía" }),
    heading = guide.locator("h2"),
    ring = () => over.evaluate(() => (window as any).guia()),
    go = (p: typeof tv, hash: string) =>
      p.evaluate((h) => (location.hash = h), hash);
  await over.goto(base + "encima.html");
  // Sin ninguna pantalla abierta, la guía lo dice y no inventa nada.
  await ring();
  await heading.filter({ hasText: "Megu no está abierto" }).waitFor();
  assert.equal(await guide.locator(".mg-head img").count(), 0);
  // La pantalla se abre con la guía puesta, y la guía pasa a hablar de ella.
  await tv.goto(base + "?pantalla=consola");
  await is("Inicio");
  await heading.filter({ hasText: "Inicio" }).waitFor();
  await ring();
  await guide.waitFor({ state: "detached" });
  await go(tv, "#/biblioteca");
  await is("Biblioteca");
  // Otro dispositivo mira otra cosa: ni se ve en esa guía ni la cambia.
  await other.goto(base);
  await go(other, "#/arcade/snake");
  await other.locator(".room.snake").waitFor();
  await other.waitForTimeout(400);
  assert.equal(last().context.titulo, "Biblioteca");
  await ring();
  await heading.filter({ hasText: "Biblioteca" }).waitFor();
  assert.equal(await other.locator(".mg").count(), 0);
  await ring();
  await guide.waitFor({ state: "detached" });
  // Si se mantiene, no sale la guía sino la pregunta, y la hace la página.
  await over.evaluate(() => (window as any).larga());
  const ask = tv.getByRole("dialog", { name: "¿Qué hacemos?" });
  await ask.waitFor();
  assert.equal(await other.getByRole("dialog").count(), 0);
  // Otro toque la cierra, sin dejar una guía detrás.
  await ring();
  await ask.waitFor({ state: "detached" });
  await over.waitForTimeout(1000);
  assert.equal(await guide.count(), 0);
  // La suya se abre dentro de su página, y con lo suyo.
  await other.bringToFront();
  await other.keyboard.press("g");
  await other.locator(".mg h2", { hasText: "Snake" }).waitFor();
  assert.equal(await guide.count(), 0);
  // El anime abierto, con su imagen; el juego, con su título.
  const id = 16498,
    name = await tv.evaluate(
      async (id) => (await (await fetch("/state")).json()).items[id]?.title,
      id,
    );
  if (name) {
    await go(tv, "#/anime/" + id);
    await until(
      () => last()?.context?.imagen === `/art/${id}cover.jpg`,
      "portada",
    );
    assert.ok(Object.values(name).includes(last().context.titulo));
  }
  await go(tv, "#/arcade");
  await is("Megu Arcade");
  await go(tv, "#/arcade/tetris");
  await is("Tetris");
  // Mientras la cámara va hacia el juego no se abre, pero tampoco dice que Megu no responde.
  await ring();
  await tv.waitForTimeout(1300);
  assert.equal(await guide.getByText("Megu no responde").count(), 0);
  if (await guide.count()) await ring();
  await guide.waitFor({ state: "detached" });
  // Cerrar el otro no borra lo de esta pantalla.
  await other.close();
  await tv.waitForTimeout(300);
  assert.equal(last().context.titulo, "Tetris");
  // Cerrar esta sí, también con la guía delante.
  await ring();
  await heading.filter({ hasText: "Tetris" }).waitFor();
  await tv.close();
  await until(() => last()?.open === false && !last().context, "se borra");
  await heading.filter({ hasText: "Megu no está abierto" }).waitFor();
  assert.equal(await guide.getByText("Tetris").count(), 0);
  assert.deepEqual(errors, []);
});

test("contexto: el servidor solo acepta el de una pantalla abierta", async (t) => {
  const { path_, clients, fake } = await impostor();
  t.after(() => {
    for (const c of clients) c.destroy();
    fake.close();
  });
  const { base } = await megu(t, 4351, "prueba", { MEGU_SHELL: path_ }),
    sesion = crypto.randomUUID(),
    url = base + "shell/pagina?sesion=" + sesion,
    put = async (context: unknown, headers = {}, to = url) => {
      const r = await fetch(to, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ type: "contexto", context }),
      });
      return r.ok ? (await r.json()).heard : r.status;
    },
    good = { app: "anime", titulo: "Ao no Hako", imagen: "/art/1cover.jpg" };
  assert.equal(await put(good), false, "nadie la ha abierto");
  assert.equal(await put(good, {}, base + "shell/pagina"), 400);
  const stop = new AbortController();
  const r = await fetch(url + "&pantalla=consola", { signal: stop.signal });
  await r.body!.getReader().read();
  assert.equal(await put(good), true);
  assert.equal(await put({ app: "arcade", titulo: "Tetris" }), true);
  for (const bad of [
    // Un juego nativo lo cuenta Shell, nunca una página.
    { app: "nativo", titulo: "Crash Bandicoot" },
    { app: "anime" },
    { app: "anime", titulo: "  " },
    { app: "anime", titulo: "x".repeat(201) },
    { ...good, imagen: "http://malo.example/x.jpg" },
    { ...good, imagen: "//malo.example/art/x.jpg" },
    { ...good, imagen: '/art/x.jpg" onerror="' },
    { ...good, posicion: -1 },
    { ...good, acciones: [{ id: "rm -rf /", texto: "Borrar" }] },
    { ...good, recientes: Array(4).fill({ id: "ver:1:1:1", texto: "x" }) },
  ])
    assert.equal(await put(bad), 400, JSON.stringify(bad));
  assert.equal(await put(good, { origin: "http://malo.example" }), 403);
  stop.abort();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await put(good), false, "ya se cerró");
});

test("acciones: pausa, siguiente y recientes, solo las que ofrece la pantalla", async (t) => {
  const { path_, clients, fake } = await impostor();
  t.after(() => {
    for (const c of clients) c.destroy();
    fake.close();
  });
  const { base, tmp } = await megu(t, 4352, "prueba", { MEGU_SHELL: path_ }),
    call = async (op: string, body?: object) => {
      const r = await fetch(
        base + op,
        body && {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      return { status: r.status, ...((await r.json()) as any) };
    },
    root = tmp + "/library";
  mkdirSync(root);
  execFileSync("ffmpeg", [
    ..."-nostdin -loglevel error -f lavfi -i testsrc2=size=160x90:rate=5 -t 100 -g 5 -c:v libvpx -deadline realtime".split(
      " ",
    ),
    root + "/Naruto S01E01.webm",
  ]);
  copyFileSync(root + "/Naruto S01E01.webm", root + "/Naruto S01E02.webm");
  await call("config", { root, limit: 1 });
  await call("scan", {});
  for (let i = 0; i < 100 && (await call("state")).scanning; i++)
    await new Promise((r) => setTimeout(r, 100));
  const b = await launch();
  t.after(() => b.close());
  const size = { viewport: { width: 1366, height: 768 } },
    over = await b.newPage(size),
    tv = await b.newPage(size),
    errors: string[] = [];
  for (const x of [over, tv]) {
    x.setDefaultTimeout(8000);
    x.on("pageerror", (e) => errors.push(e.message));
    await x.addInitScript(() => localStorage.setItem("arcade-boot", "none"));
  }
  const guide = over.getByRole("dialog", { name: "Menú guía" }),
    row = (name: string | RegExp) => guide.getByRole("button", { name }),
    ring = async () => {
      await over.evaluate(() => (window as any).guia());
      await guide.waitFor();
    },
    gone = () => guide.waitFor({ state: "detached" }),
    film = (key: string, going: boolean) =>
      tv.waitForFunction(
        ([key, going]) => {
          const v = document.querySelector("video");
          return v?.dataset.episode === key && v.paused !== going;
        },
        [key, going] as const,
      ),
    ask = (id: string) => call("shell/encima", { type: "accion", id, n: 1 });
  await over.goto(base + "encima.html");
  await tv.goto(base + "?pantalla=consola#/anime/20");
  await tv.getByRole("button", { name: "Reproducir T1 E1" }).first().click();
  await film("20:1:1", true);
  await tv.evaluate(() => {
    const v = document.querySelector("video")!;
    // Que el «opening» no se salte ni se acabe durante la prueba.
    v.currentTime = 40;
  });
  await tv.waitForTimeout(500);
  // Dice qué episodio es, por dónde va y qué se puede hacer; lo detiene.
  await ring();
  await film("20:1:1", false);
  await guide.getByText(/^T1 E1 · 0:4\d de 1:40$/).waitFor();
  assert.equal(await guide.locator(".mg-head .mg-run").count(), 1);
  // Lo que se está viendo no sale también como reciente.
  assert.equal(await guide.locator(".brief").count(), 0);
  // La primera fila solo cierra, y sigue lo que la guía detuvo.
  await row("Seguir viendo").click();
  await gone();
  await film("20:1:1", true);
  // «Dejar en pausa» cierra sin seguir.
  await ring();
  await row("Dejar en pausa").click();
  await gone();
  await tv.waitForTimeout(400);
  await film("20:1:1", false);
  // Ya estaba en pausa: ni se ofrece, ni se acepta, ni «Seguir viendo» la quita.
  await ring();
  await row(/Siguiente episodio/).waitFor();
  assert.equal(await row("Dejar en pausa").count(), 0);
  assert.equal((await ask("pausa")).status, 409);
  await row("Seguir viendo").click();
  await gone();
  await tv.waitForTimeout(400);
  await film("20:1:1", false);
  // Lo que no se ha ofrecido se rechaza, aunque exista o parezca una orden.
  for (const id of ["ver:20:1:1", "ver:1:1:1", "reiniciar"])
    assert.equal((await ask(id)).status, 409, id);
  for (const id of ["../x", "rm -rf /", ""])
    assert.equal((await ask(id)).status, 400, id);
  // El siguiente cierra la guía y se reproduce, aunque el otro estuviera en pausa.
  await ring();
  await row(/Siguiente episodio\s*T1 E2/).click();
  await gone();
  await film("20:1:2", true);
  await ring();
  await guide.getByText(/^T1 E2/).waitFor();
  // Si no se puede abrir, la guía sigue ahí, lo dice y lo de debajo no cambia.
  await row(/Siguiente episodio\s*T1 E3/).click();
  await guide.getByText(/No hay una fuente compatible|conexión/).waitFor({
    timeout: 20000,
  });
  await film("20:1:2", false);
  await row("Seguir viendo").click();
  await gone();
  await film("20:1:2", true);
  await tv.evaluate(() => (document.querySelector("video")!.currentTime = 50));
  await tv.waitForTimeout(500);
  await tv.keyboard.press("Escape");
  await tv.locator("video").waitFor({ state: "detached" });
  // Fuera del episodio, lo que quedó a medias se abre desde la guía y no espera en pausa.
  await tv.evaluate(() => (location.hash = "#/biblioteca"));
  await tv.waitForTimeout(2600);
  await ring();
  await guide.getByText("Continuar viendo").waitFor();
  assert.equal(await row("Dejar en pausa").count(), 0);
  await row(/Naruto\s*T1 E2/i).click();
  await gone();
  await film("20:1:2", true);
  assert.deepEqual(errors, []);
});

test("nativos: el navegador dice cuál y nada más; lo de delante lo cuenta Shell", async (t) => {
  const { path_, clients, fake } = await impostor();
  t.after(() => {
    for (const c of clients) c.destroy();
    fake.close();
  });
  const { base, tmp } = await megu(t, 4353, "prueba", { MEGU_SHELL: path_ }),
    dir = tmp + "/roms/ps1/Juego (Europe)",
    png = Buffer.alloc(64);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.write("IHDR", 12);
  png.write("IEND", 56);
  png.writeUInt32BE(300, 16);
  png.writeUInt32BE(300, 20);
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + "/a.bin", "x");
  writeFileSync(dir + "/a.png", png);
  // Este nombra una pista que no está; el otro, una de fuera.
  writeFileSync(dir + "/Juego (Europe).cue", 'FILE "no.bin" BINARY\n');
  writeFileSync(dir + "/b.cue", 'FILE "../../../megu.sqlite" BINARY\n');
  writeFileSync(dir + "/bueno.cue", 'FILE "a.bin" BINARY\n');
  mkdirSync(tmp + "/roms/ps1/Vacía");
  const list = await (await fetch(base + "nativos")).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "ps1/Juego (Europe)");
  assert.equal(list[0].titulo, "Juego");
  assert.match(list[0].imagen, /^\/caratulas\/ps1\/Juego%20\(Europe\)\?v=\d+$/);
  // Los mismos, como los pide el estante, y cuáles tienen partida.
  const left = tmp + "/roms/partidas/ps1/Juego (Europe)";
  mkdirSync(left, { recursive: true });
  writeFileSync(left + "/bueno.state", "x");
  const [shown] = await (await fetch(base + "roms")).json();
  assert.equal(shown.file, "Juego (Europe)");
  assert.equal(shown.system, "ps1");
  assert.equal(shown.cover.w, 300);
  assert.ok(shown.left > 0);
  const face = await fetch(new URL(list[0].imagen, base));
  assert.equal(face.headers.get("content-type"), "image/png");
  const open = (body: object) =>
    fetch(base + "nativos/abrir", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  for (const id of ["ps1/../../megu.sqlite", "ps1/Vacía", "snes/Juego", "/etc"])
    assert.equal((await open({ id })).status, 404, id);
  assert.equal((await open({ disco: "/etc/passwd" })).status, 400);
  // Shell recibe el disco que ha buscado el servidor.
  const c = [...clients][0],
    orders: any[] = [];
  let refuse = "";
  c.setEncoding("utf8");
  c.on("data", (d: string) => {
    for (const line of d.trim().split("\n")) {
      const o = JSON.parse(line);
      orders.push(o);
      if (!refuse) c.write(JSON.stringify({ type: "nativo", id: o.id }) + "\n");
      c.write(
        JSON.stringify({ type: "hecho", n: o.n, error: refuse || undefined }) +
          "\n",
      );
    }
  });
  const stop = new AbortController(),
    heard: any[] = [],
    line = await fetch(base + "shell/encima", { signal: stop.signal });
  void (async () => {
    let text = "";
    for await (const part of line.body as any) {
      text += Buffer.from(part);
      for (const m of text.matchAll(/^data: (.*)\n\n/gm))
        heard.push(JSON.parse(m[1]));
      text = text.slice(text.lastIndexOf("\n\n") + 2);
    }
  })().catch(() => {});
  const front = async (want: string | undefined) => {
    for (let i = 0; i < 60; i++) {
      const last = heard.filter((h) => h.type === "contexto").at(-1);
      if (last && last.context?.titulo === want) return last.context;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.fail("delante no está " + want);
  };
  assert.equal(
    (await open({ id: list[0].id, disco: "/etc/passwd" })).status,
    200,
  );
  assert.equal(orders[0].disco, "roms/ps1/Juego (Europe)/bueno.cue");
  assert.equal((await front("Juego")).app, "nativo");
  // Lo que no se entiende no rompe nada.
  c.write("basura\n" + JSON.stringify({ type: "nativo", id: 3 }) + "\n");
  c.write(JSON.stringify({ type: "nativo", id: null }) + "\n");
  await front(undefined);
  refuse = "Falta RetroArch";
  const no = await open({ id: list[0].id });
  assert.equal(no.status, 409);
  assert.equal((await no.json()).error, refuse);
  // Un cartucho lleva además el programa que lo abre.
  const cart = Buffer.alloc(64);
  cart.writeUInt32BE(0x80371240, 0);
  cart.write("NALE", 59, "latin1");
  mkdirSync(tmp + "/roms/n64", { recursive: true });
  writeFileSync(tmp + "/roms/n64/Smash (U).z64", cart);
  assert.equal((await open({ id: "n64/Smash (U).z64" })).status, 409);
  assert.equal(orders.at(-1).programa, "battleship");
  assert.equal(orders.at(-1).disco, "roms/n64/Smash (U).z64");
  // La página de la consola se entera de que se está preparando.
  const ear = await fetch(
    base + "shell/pagina?pantalla=consola&sesion=" + crypto.randomUUID(),
    { signal: stop.signal },
  );
  let told = "";
  void (async () => {
    for await (const part of ear.body as any) told += Buffer.from(part);
  })().catch(() => {});
  c.removeAllListeners("data");
  c.on("data", (d: string) => {
    const { n } = JSON.parse(d);
    c.write(JSON.stringify({ type: "espera", n }) + "\n");
    setTimeout(() => c.write(JSON.stringify({ type: "hecho", n }) + "\n"), 200);
  });
  assert.equal((await open({ id: "n64/Smash (U).z64" })).status, 200);
  assert.match(told, /"type":"preparando"/);
  // Si Shell se va, su juego también.
  c.write(JSON.stringify({ type: "nativo", id: list[0].id }) + "\n");
  await front("Juego");
  c.destroy();
  await front(undefined);
  stop.abort();
});

test("guía sobre un juego nativo: guarda, reinicia, sigue y cierra", async (t) => {
  const { path_, clients, fake } = await impostor();
  t.after(() => {
    for (const c of clients) c.destroy();
    fake.close();
  });
  const { base } = await megu(t, 4354, "prueba", { MEGU_SHELL: path_ }),
    b = await launch();
  t.after(() => b.close());
  const over = await b.newPage({ viewport: { width: 1366, height: 768 } });
  over.setDefaultTimeout(8000);
  // Un Shell de mentira también dentro de la página.
  await over.addInitScript(() => {
    const w = window as any;
    w.orders = [];
    w.webkit = {
      messageHandlers: {
        megu: {
          postMessage(m: any) {
            const what = typeof m === "string" ? JSON.parse(m) : m;
            if (what.type === "motor") {
              w.orders.push(what.id);
              setTimeout(() => {
                w.hecho(what.n, w.refuse || "");
                if (what.id === "cerrar") w.adios();
              }, 30);
            }
            if (what.type === "cerrada") setTimeout(() => w.suelto?.(), 10);
          },
        },
      },
    };
  });
  await over.goto(base + "encima.html");
  await over.waitForFunction(() => !!(window as any).guia);
  const guide = over.getByRole("dialog", { name: "Menú guía" }),
    row = (name: string) => guide.getByRole("button", { name, exact: true }),
    orders = () => over.evaluate(() => (window as any).orders.splice(0)),
    ring = async (pausado = false, aviso = "") => {
      await over.waitForFunction(() => !(window as any).suelto);
      await over.evaluate(
        ([pausado, aviso]) =>
          (window as any).guia("Crash Bandicoot", {
            titulo: "Crash Bandicoot",
            minutos: 65,
            pausado,
            aviso,
            acciones: [
              ...(pausado || aviso
                ? []
                : [{ id: "pausa", texto: "Dejar en pausa" }]),
              { id: "guardar", texto: "Guardar" },
              { id: "reiniciar", texto: "Reiniciar" },
            ],
          }),
        [pausado, aviso] as const,
      );
      await guide.waitFor();
    },
    gone = () => guide.waitFor({ state: "detached" });
  await ring();
  await guide.getByRole("heading", { name: "Crash Bandicoot" }).waitFor();
  await guide.getByText("Llevas 1 h 5 min").waitFor();
  // Guardar no cierra, y si falla lo dice.
  await row("Guardar").click();
  await guide.getByText("Guardado", { exact: true }).waitFor();
  await over.evaluate(() => ((window as any).refuse = "No se pudo guardar."));
  await row("Guardar").click();
  await guide.getByText("No se pudo guardar.").waitFor();
  // Ni se cierra si no se ha podido guardar.
  await row("Volver a Megu").click();
  await row("Guardar y cerrar").click();
  await guide.getByText("No se pudo guardar.").waitFor();
  assert.deepEqual(await orders(), ["guardar", "guardar", "guardar"]);
  await over.evaluate(() => ((window as any).refuse = ""));
  await row("Cancelar").click();
  // Seguir solo cierra; el juego lo reanuda Shell.
  await row("Seguir jugando").click();
  await gone();
  assert.deepEqual(await orders(), []);
  // Si lo dejó en pausa quien juega, seguir lo pone en marcha.
  await ring(true);
  await guide.getByText("En pausa · 1 h 5 min").waitFor();
  assert.equal(await row("Dejar en pausa").count(), 0);
  await row("Seguir jugando").click();
  await gone();
  assert.deepEqual(await orders(), ["reanudar"]);
  await ring(false, "El juego sigue corriendo");
  await guide.getByText("El juego sigue corriendo").waitFor();
  // Reiniciar pregunta y empieza por cancelar.
  await row("Reiniciar").click();
  await guide
    .getByRole("heading", { name: "¿Reiniciar Crash Bandicoot?" })
    .waitFor();
  assert.equal(
    await guide.locator(".mg-rows [aria-current]").innerText(),
    "Cancelar",
  );
  await row("Reiniciar").click();
  await gone();
  assert.deepEqual(await orders(), ["reiniciar"]);
  // Apagar guarda antes.
  await ring();
  await row("Salir").click();
  await row("Apagar equipo").click();
  await guide.getByText("Antes se guarda la partida.").waitFor();
  await row("Apagar").click();
  await guide.getByText("Modo de prueba: aquí se apagaría").waitFor();
  assert.deepEqual(await orders(), ["guardar"]);
  await row("Cancelar").click();
  await row("Ahora").click();
  await row("Volver a Megu").click();
  await row("Guardar y cerrar").click();
  await gone();
  assert.deepEqual(await orders(), ["guardar", "cerrar"]);
  // Un mando que entra a mitad: tapa lo de debajo hasta que el juego vuelve.
  const enter = (detail: object, hide: boolean) =>
    over.evaluate(([d, h]) => (window as any).mando(d, h), [
      detail,
      hide,
    ] as const);
  await enter({ text: "Preparando el mando" }, true);
  const back = () =>
    over.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(await back(), "rgb(0, 0, 0)");
  await over.locator(".pad-news", { hasText: "Preparando el mando" }).waitFor();
  await enter({ text: "Mando listo", player: 1 }, false);
  assert.equal(await back(), "rgba(0, 0, 0, 0)");
  await over.locator(".pad-news", { hasText: "Mando listo" }).waitFor();
  // Un reciente del arcade: guarda, cierra y lo abre en la página de debajo.
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.setDefaultTimeout(8000);
  await p.addInitScript(() => {
    localStorage.setItem("arcade-boot", "none");
    localStorage.setItem(
      "arcade-recent",
      JSON.stringify([{ id: "snake", at: Date.now() }]),
    );
  });
  // La página tarda más de lo que la guía espera: sus recientes llegan con ella ya puesta.
  await over.route("**/shell/encima", async (r) => {
    if (r.request().method() === "POST") await sleep(700);
    await r.continue();
  });
  const joined = p.waitForResponse(/\/shell\/pagina\?/);
  await p.goto(base + "?pantalla=consola");
  await p.locator("header").waitFor();
  await joined;
  await ring();
  await row("Recientes").click();
  await guide
    .locator(".mg-rows")
    .getByRole("button", { name: /Snake/ })
    .click();
  await gone();
  assert.deepEqual(await orders(), ["guardar", "cerrar"]);
  await p.waitForFunction(() => location.hash === "#/arcade/snake");
});

test("guía sobre un juego que solo se guarda desde dentro: avisa antes de cerrarlo", async (t) => {
  const { path_, clients, fake } = await impostor();
  t.after(() => {
    for (const c of clients) c.destroy();
    fake.close();
  });
  const { base } = await megu(t, 4356, "prueba", { MEGU_SHELL: path_ }),
    b = await launch();
  t.after(() => b.close());
  const over = await b.newPage({ viewport: { width: 1366, height: 768 } });
  over.setDefaultTimeout(8000);
  await over.addInitScript(() => {
    const w = window as any;
    w.orders = [];
    w.webkit = {
      messageHandlers: {
        megu: {
          postMessage(text: string) {
            const what = JSON.parse(text);
            if (what.type !== "motor") return;
            w.orders.push(what.id);
            setTimeout(() => w.hecho(what.n, ""));
          },
        },
      },
    };
  });
  await over.goto(base + "encima.html");
  await over.waitForFunction(() => (window as any).guia);
  await over.evaluate(() =>
    (window as any).guia("Zelda", {
      titulo: "Zelda",
      minutos: 3,
      acciones: [],
      aviso: "",
      pausado: false,
    }),
  );
  const row = (name: string) =>
    over.getByRole("button", { name, exact: true }).first();
  await row("Seguir jugando").waitFor();
  // Lo que no sabe hacer no aparece.
  for (const name of ["Guardar", "Reiniciar", "Dejar en pausa"])
    assert.equal(await row(name).count(), 0);
  await row("Volver a Megu").click();
  await over.getByText("Lo que no hayas guardado se pierde.").waitFor();
  await row("Cerrar").click();
  await over.waitForFunction(() => (window as any).orders.length);
  assert.deepEqual(await over.evaluate(() => (window as any).orders), [
    "cerrar",
  ]);
});

test("motor: pausa, guarda, reinicia y retoma con un RetroArch de mentira", () => {
  const said = execFileSync("python3", ["tests/motor.py", temporary("motor")], {
    encoding: "utf8",
    timeout: 40000,
  });
  assert.match(said, /bien/);
});

test("partidas: una copia al día, solo si algo cambió, y todas en un archivo", async () => {
  const data = temporary("partidas"),
    root = data + "/roms/partidas/",
    kept = data + "/copias/partidas/",
    s = saves(data),
    put = (name: string, text: string) => {
      mkdirSync(path.dirname(root + name), { recursive: true });
      writeFileSync(root + name, text);
    };
  assert.equal(s.copy("2026-01-01"), false);
  put("ps1/Crash (Europe)/Crash.srm", "tarjeta");
  put("n64/soh/Save/file1.sav", "zelda");
  // Esto se vuelve a hacer solo.
  put("n64/soh/oot.o2r", "enorme");
  put("n64/soh/logs/uno.txt", "x");
  put("n64/soh/.version", "x");
  symlinkSync("/etc/hostname", root + "n64/enlace");
  assert.deepEqual(
    s.list().map((f) => f.name),
    ["n64/soh/Save/file1.sav", "ps1/Crash (Europe)/Crash.srm"],
  );
  assert.equal(s.copy("2026-01-01"), true);
  assert.equal(s.copy("2026-01-02"), false);
  for (let day = 2; day < 11; day++) {
    put("n64/soh/Save/file1.sav", "zelda".repeat(day));
    const date = "2026-01-" + String(day).padStart(2, "0");
    assert.equal(s.copy(date), true);
    assert.equal(s.copy(date), false);
  }
  assert.deepEqual(
    readdirSync(kept).sort(),
    [4, 5, 6, 7, 8, 9, 10].map((d) => "2026-01-" + String(d).padStart(2, "0")),
  );
  assert.equal(
    readFileSync(kept + "2026-01-04/n64/soh/Save/file1.sav", "utf8"),
    "zelda".repeat(4),
  );
  // El archivo se abre y trae lo mismo, byte a byte.
  const out = data + "/fuera";
  mkdirSync(out);
  const parts: Buffer[] = [];
  for await (const part of s.pack()) parts.push(part as Buffer);
  execFileSync("tar", ["-xz", "-C", out], { input: Buffer.concat(parts) });
  assert.equal(
    readFileSync(out + "/ps1/Crash (Europe)/Crash.srm", "utf8"),
    "tarjeta",
  );
  assert.deepEqual(readdirSync(out + "/n64/soh"), ["Save"]);
});

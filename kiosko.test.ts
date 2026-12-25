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
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import { copy, isolate, move } from "./kiosko/datos.ts";
import { connect, memory } from "./kiosko/medir.ts";
import { output, profile } from "./kiosko/sesion/sonido.ts";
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
  copyFileSync("data/discover.json", tmp + "/discover.json");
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
    child.kill();
    await once(child, "exit");
  });
  await once(child.stdout, "data");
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

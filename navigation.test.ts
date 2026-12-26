import { waitForMegu } from "./tests/process.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { plugged } from "./gamepads.ts";
import { launch } from "./tests/browser.ts";
import { temporary } from "./tests/temp.ts";

test("navegación, ventanas y capítulos vistos", async (t) => {
  const tmp = temporary("nav"),
    root = tmp + "/library",
    base = "http://127.0.0.1:4384/";
  mkdirSync(root);
  copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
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
  await waitForMegu(child);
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

  const b = await launch();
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

// Como aparece un mando de Xbox en la lista del kernel, y un ratón que no lo es.
const xbox = `I: Bus=0003 Vendor=045e Product=028e Version=0110
N: Name="Microsoft X-Box 360 pad"
H: Handlers=event20 js0
B: EV=20000b
B: KEY=7cdb000000000000 0 0 0 0
B: ABS=3003f
`,
  mouse = `N: Name="Raton"
H: Handlers=mouse3 event9
B: KEY=ff0000 0 0 0 0
`;
test("mando: se ve al enchufarlo y recorre el anime", async (t) => {
  assert.equal(plugged(xbox + "\n" + mouse), 1);
  assert.equal(plugged(mouse), 0);
  const tmp = temporary("mando"),
    root = tmp + "/library",
    base = "http://127.0.0.1:4347/",
    list = tmp + "/mandos";
  mkdirSync(root);
  writeFileSync(list, mouse);
  copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
  execFileSync("ffmpeg", [
    ..."-nostdin -loglevel error -f lavfi -i testsrc2=size=160x90:rate=5 -t 60 -g 10 -c:v libvpx -deadline realtime".split(
      " ",
    ),
    root + "/Naruto S01E01.webm",
  ]);
  const child = spawn(
    process.execPath,
    ["--import", "./tests/fixture.mjs", "server.ts"],
    {
      env: {
        ...process.env,
        MEGU_TEST: "1",
        MEGU_DATA: tmp,
        MEGU_MANDOS: list,
        PORT: "4347",
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(() => {
    child.kill();
  });
  await waitForMegu(child);
  const call = async (op: string, body?: object) =>
    (await (
      await fetch(
        base + op,
        body && {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      )
    ).json()) as any;
  await call("config", { root, limit: 1 });
  await call("scan", {});
  while ((await call("state")).scanning) await sleep(100);
  const b = await launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 1200, height: 700 } });
  p.setDefaultTimeout(6000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  // El navegador calla el mando hasta el primer botón, como Chromium. La cruceta llega como ejes.
  await p.addInitScript(() => {
    const w = window as any;
    w.held = [];
    w.axes = [0, 0, -1, 0, 0, -1, 0, 0];
    let shown = false;
    navigator.getGamepads = () => {
      const pad = {
        id: "Prueba",
        index: 0,
        connected: true,
        mapping: "",
        axes: w.axes,
        buttons: Array.from({ length: 11 }, (_, i) => ({
          pressed: w.held.includes(i),
          touched: false,
          value: +w.held.includes(i),
        })),
      };
      shown ||= w.held.length > 0 || !!w.axes[6] || !!w.axes[7];
      return (shown ? [pad] : []) as any;
    };
  });
  const tap = async (n: number, ms = 90) => {
      await p.evaluate((n) => ((window as any).held = [n]), n);
      await sleep(ms);
      await p.evaluate(() => ((window as any).held = []));
      await sleep(90);
    },
    cross = async (x: number, y: number) => {
      await p.evaluate(
        ([x, y]) => ((window as any).axes = [0, 0, -1, 0, 0, -1, x, y]),
        [x, y],
      );
      await sleep(90);
      await p.evaluate(
        () => ((window as any).axes = [0, 0, -1, 0, 0, -1, 0, 0]),
      );
      await sleep(90);
    },
    hash = (x: string) =>
      p.waitForFunction((x) => location.hash.startsWith(x), x),
    focused = () =>
      p.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        return {
          tag: e.tagName,
          ring: getComputedStyle(e).outlineStyle === "solid",
        };
      });
  await p.goto(base);
  await p.locator("header").waitFor();
  await sleep(1500);
  assert.equal(await p.locator(".pad-news").count(), 0);
  // Se enchufa: Megu lo dice sin que se haya pulsado nada.
  writeFileSync(list, xbox + "\n" + mouse);
  await p.locator(".pad-news", { hasText: "Mando conectado" }).waitFor();
  await sleep(900);
  const said = (await p.locator(".pad-news").boundingBox())!;
  assert.ok(said.y >= 0 && said.y + said.height < 200, "aviso arriba");
  if (process.env.MEGU_FOTO) {
    await p.screenshot({ path: process.env.MEGU_FOTO + "/aviso.png" });
  }
  // La cruceta basta para empezar, y lo elegido se ve.
  await cross(0, 1);
  await p.locator(".pad-news", { hasText: "Mando listo" }).waitFor();
  await cross(0, 1);
  assert.deepEqual(await focused(), { tag: "BUTTON", ring: true });
  // Bajar y volver a subir enseña el carrusel entero, como con las flechas del teclado.
  for (let i = 0; i < 6; i++) await cross(0, 1);
  await sleep(400);
  assert.ok((await p.evaluate(() => scrollY)) > 50, "ha bajado");
  for (let i = 0; i < 9; i++) await cross(0, -1);
  await p.waitForFunction(() => scrollY === 0);
  // RT y LT pasan el carrusel sin perder lo elegido, y dan la vuelta.
  const slide = () =>
      p.evaluate(() =>
        [...document.querySelectorAll(".dots .dot")].findIndex((e) =>
          e.matches(".lit"),
        ),
      ),
    pull = async (left: number, right: number) => {
      await p.evaluate(
        ([l, r]) => ((window as any).axes = [0, 0, l, 0, 0, r, 0, 0]),
        [left, right],
      );
      await sleep(90);
      await p.evaluate(
        () => ((window as any).axes = [0, 0, -1, 0, 0, -1, 0, 0]),
      );
      await sleep(120);
    },
    many = await p.locator(".dots .dot").count();
  assert.ok(many > 1);
  await p.locator(".hero .actions button").first().focus();
  const at = await slide();
  await pull(-1, 1);
  assert.equal(await slide(), (at + 1) % many);
  assert.ok(
    await p.evaluate(() => !!document.activeElement?.closest(".hero .actions")),
    "lo elegido sigue elegido",
  );
  await pull(1, -1);
  await pull(1, -1);
  assert.equal(await slide(), (at - 1 + many) % many);
  // Los botones, y el dedo: a los lados pasa, hacia abajo no.
  await p.getByRole("button", { name: "Anime siguiente" }).click();
  assert.equal(await slide(), at);
  await p.getByRole("button", { name: "Anime anterior" }).click();
  await p.getByRole("button", { name: "Anime siguiente" }).click();
  const cdp = await p.context().newCDPSession(p),
    drag = async (dx: number, dy: number) => {
      const touch = (type: string, points: object[]) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: points,
        } as any);
      await touch("touchStart", [{ x: 700, y: 300 }]);
      for (let i = 1; i <= 6; i++)
        await touch("touchMove", [
          { x: 700 + (dx * i) / 6, y: 300 + (dy * i) / 6 },
        ]);
      await touch("touchEnd", []);
      await sleep(200);
    };
  await drag(-160, 10);
  assert.equal(await slide(), (at + 1) % many);
  await drag(160, 10);
  assert.equal(await slide(), at);
  await drag(20, -160);
  assert.equal(await slide(), at);
  // El arrastre deja la página bajando sola: se espera a que pare.
  for (let y = -1; y !== (y = await p.evaluate(() => scrollY));)
    await sleep(250);
  await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  // Dos dedos en el touchpad: uno por gesto, aunque la inercia siga, y sin mover la página.
  await p.mouse.move(700, 300);
  const glide = async (way: 1 | -1) => {
    for (const x of [6, 18, 34, 40, 34, 26, 20, 15, 11, 8, 6, 4, 3, 2, 1, 1]) {
      await p.mouse.wheel(x * way, 1);
      await sleep(28);
    }
  };
  await glide(1);
  assert.equal(await slide(), (at + 1) % many);
  // Otro gesto antes de que se apague la inercia del primero también cuenta.
  await glide(1);
  assert.equal(await slide(), (at + 2) % many);
  await sleep(250);
  await glide(-1);
  await sleep(250);
  await glide(-1);
  assert.equal(await slide(), at);
  await p.mouse.wheel(4, 120);
  await p.waitForFunction(() => scrollY > 50);
  assert.equal(await slide(), at);
  // Los botones quedan donde mismo en todos, sea cual sea el texto, y nada tapa la cabecera.
  for (const [width, height] of [
    [1000, 700],
    [1366, 768],
    [1920, 1080],
    [390, 844],
    [360, 740],
  ]) {
    await p.setViewportSize({ width, height });
    // Los botones cambian de tamaño con una transición corta.
    await sleep(350);
    await p.evaluate(() => scrollTo(0, 0));
    const spots = new Set<number>();
    for (let i = 0; i < many; i++) {
      for (const [name, text] of [
        ["Uno", ""],
        ["Shingeki no Kyojin Season 3", "Una frase larga. ".repeat(30)],
      ]) {
        const at = await p.evaluate(
          ([name, text]) => {
            const one = (s: string) => document.querySelector(s)!;
            one(".hero h1").textContent = name;
            one(".hero .copy p").textContent = text;
            const top = (s: string) =>
              Math.round(one(s).getBoundingClientRect().top + scrollY);
            return [
              top(".hero .actions"),
              top(".hero .eyebrow"),
              Math.round(one("header nav").getBoundingClientRect().bottom),
            ];
          },
          [name, text],
        );
        spots.add(at[0]);
        assert.ok(at[1] >= at[2] - 4, `${width}: ${at}`);
      }
      await p.getByRole("button", { name: "Anime siguiente" }).click();
    }
    assert.equal(spots.size, 1, `${width}: ${[...spots]}`);
  }
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.evaluate(() => scrollTo(0, 0));
  // RB y LB cambian de sección sin entrar al arcade.
  const page = () =>
      p.evaluate(() =>
        document
          .querySelector<HTMLElement>("header nav [aria-current]")
          ?.innerText.trim(),
      ),
    start = await page(),
    seen: (string | undefined)[] = [];
  for (let i = 0; i < 12; i++) {
    await tap(5);
    seen.push(await page());
    if (seen.at(-1) === start) break;
  }
  assert.equal(seen.at(-1), start);
  assert.ok(seen.length > 2, seen.join());
  assert.ok(!seen.some((x) => /Arcade/.test(x || "")));
  // A abre, B vuelve.
  await p.evaluate(() => (location.hash = "#/buscar?q=a"));
  await p.locator(".poster").nth(8).waitFor();
  const onPoster = () =>
    p.evaluate(() => !!document.activeElement?.closest(".poster"));
  for (let i = 0; i < 12 && !(await onPoster()); i++) await cross(0, 1);
  await cross(1, 0);
  assert.ok(await onPoster());
  if (process.env.MEGU_FOTO)
    await p.screenshot({ path: process.env.MEGU_FOTO + "/buscar.png" });
  await tap(0);
  await hash("#/anime/");
  await tap(1);
  await hash("#/buscar?q=a");
  await p.waitForFunction(() => !!document.activeElement?.closest(".poster"));
  // En un episodio: A pausa y sigue, B sale.
  await p.evaluate(() => (location.hash = "#/anime/20"));
  await p
    .getByRole("button", { name: /^(Ver|Reproducir|Continuar)/ })
    .first()
    .click();
  const playing = () =>
    p.evaluate(() => !document.querySelector("video")!.paused);
  await p.locator(".player video").waitFor();
  await p.waitForFunction(
    () =>
      !document.querySelector("video")!.paused &&
      document.querySelector("video")!.currentTime > 0,
  );
  await tap(0);
  assert.equal(await playing(), false);
  await tap(0);
  assert.equal(await playing(), true);
  // Start abre sus opciones, se recorren, y B las cierra sin salir del episodio.
  await tap(7);
  await p.locator(".player [role=menu]").waitFor();
  await cross(0, 1);
  assert.ok(
    await p.evaluate(() => !!document.activeElement?.closest("[role=menu]")),
  );
  assert.equal((await focused()).ring, true);
  if (process.env.MEGU_FOTO)
    await p.screenshot({ path: process.env.MEGU_FOTO + "/opciones.png" });
  await tap(1);
  await p.locator(".player [role=menu]").waitFor({ state: "detached" });
  assert.ok(await p.locator(".player").isVisible());
  await tap(1);
  await p.locator(".player").waitFor({ state: "detached" });
  // La guía sigue preguntando, y ahí el mando maneja la pregunta y no lo de detrás.
  await p.evaluate(() => ((window as any).held = [6, 7]));
  await sleep(120);
  await p.evaluate(() => ((window as any).held = []));
  const door = p.getByRole("dialog", { name: "¿Entrar a Megu Arcade?" });
  await door.waitFor();
  await tap(1);
  await door.waitFor({ state: "detached" });
  await hash("#/anime/20");
  assert.deepEqual(errors, []);
});

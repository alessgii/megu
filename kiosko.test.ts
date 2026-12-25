import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { launch } from "./tests/browser.ts";
import { temporary } from "./tests/temp.ts";

async function megu(t: TestContext, port: number, mode?: string) {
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
  const plain = await megu(t, 4381),
    trial = await megu(t, 4382, "prueba"),
    real = await megu(t, 4383, "1");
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
  const plain = await megu(t, 4384),
    trial = await megu(t, 4385, "prueba"),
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
  const { base, tmp } = await megu(t, 4386),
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

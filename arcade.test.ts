import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium, type Page } from "playwright";
import { fresh, merge, upgrade } from "./model.ts";
import * as snake from "./arcade/snake.ts";
import * as mines from "./arcade/mines.ts";
import * as classic from "./arcade/classic.ts";
import * as tetris from "./arcade/tetris.ts";
import { trace } from "./arcade/position.ts";
import { blunder, parse } from "./arcade/engine.ts";
import { temporary } from "./tests/temp.ts";

test("snake: avanza, crece, choca y cruza bordes", () => {
  const s = snake.begin(12, 8, true, () => 0);
  s.food = { x: s.body[0].x + 1, y: s.body[0].y };
  snake.step(s, () => 0);
  assert.equal(s.score, 10);
  snake.step(s, () => 0);
  assert.equal(s.body.length, 5);
  snake.turn(s, "left");
  assert.deepEqual(s.turns, [], "no puede dar media vuelta");
  // Dos giros seguidos entre pasos se guardan los dos.
  snake.turn(s, "up");
  snake.turn(s, "left");
  assert.deepEqual(s.turns, ["up", "left"]);
  const wall = snake.begin(6, 5, true, () => 0);
  wall.food = { x: 0, y: 0 };
  for (let i = 0; i < 6; i++) snake.step(wall);
  assert.equal(wall.over, "dead");
  const loop = snake.begin(6, 5, false, () => 0);
  loop.food = { x: 0, y: 0 };
  for (let i = 0; i < 12; i++) snake.step(loop);
  assert.equal(loop.over, "");
  // Seguir a la propia cola es legal: se aparta en el mismo paso.
  const tail = snake.begin(8, 8, true, () => 0);
  tail.food = { x: 0, y: 0 };
  for (const w of ["up", "left", "down", "right", "up", "left"] as const) {
    snake.turn(tail, w);
    snake.step(tail);
  }
  assert.equal(tail.over, "");
});

test("buscaminas: primera casilla segura, sin adivinar y con acorde", () => {
  for (const { w, h, mines: n } of Object.values(mines.levels))
    for (const first of [0, w - 1, Math.floor((w * h) / 2)]) {
      const f = mines.field(w, h, n);
      const opened = mines.reveal(f, first);
      assert.ok(opened.length > 3);
      assert.equal(f.mine.filter(Boolean).length, n);
      assert.ok(mines.solvable(f, f.mine, f.near, first));
    }
  const f = mines.field(3, 3, 1);
  f.mine = [true, ...Array(8).fill(false)];
  f.near = [0, 1, 0, 1, 1, 0, 0, 0, 0];
  mines.reveal(f, 4);
  assert.deepEqual(mines.chord(f, 4), [], "sin bandera no abre nada");
  mines.mark(f, 0);
  assert.deepEqual(mines.reveal(f, 0), [], "una bandera protege");
  mines.chord(f, 4);
  assert.equal(f.over, "won");
  const bad = mines.field(3, 1, 1);
  bad.mine = [true, false, false];
  bad.near = [0, 1, 0];
  mines.reveal(bad, 0);
  assert.equal(bad.over, "lost");
});

test("tetris: bolsa, giros, líneas y piezas guardadas", () => {
  const t = tetris.begin();
  assert.equal(new Set([t.piece.kind, ...t.next.slice(0, 6)]).size, 7);
  t.piece = { kind: "T", turn: 0, x: -0, y: 5 };
  assert.ok(tetris.rotate(t, 1));
  assert.ok(tetris.move(t, -1));
  // Pegada a la pared, el giro la empuja hacia dentro.
  assert.ok(tetris.rotate(t, 1));
  assert.ok(tetris.spots(t.piece).every(([x]) => x >= 0));
  const clear = (lines: number, streak = false) => {
    const t = tetris.begin();
    t.streak = streak;
    for (let i = 1; i <= lines; i++)
      t.rows[t.rows.length - i] = Array.from({ length: 10 }, (_, x) =>
        x === 9 ? "" : "J",
      );
    t.piece = { kind: "I", turn: 1, x: 7, y: 3 };
    const at = tetris.ghost(t).y - 3;
    tetris.drop(t);
    return [t.lines, t.score - at * 2, t.level];
  };
  assert.deepEqual(clear(1), [1, 100, 1]);
  assert.deepEqual(clear(4), [4, 800, 1]);
  assert.deepEqual(clear(4, true), [4, 1200, 1]);
  const h = tetris.begin(),
    kind = h.piece.kind;
  assert.ok(tetris.swap(h));
  assert.equal(h.hold, kind);
  assert.equal(tetris.swap(h), false, "solo una vez por pieza");
  for (let i = 0; i < 60 && !h.over; i++) tetris.drop(h);
  assert.equal(h.over, "lost");
  // Apoyada, espera medio segundo antes de fijarse.
  const w = tetris.begin();
  w.piece = tetris.ghost(w);
  assert.equal(tetris.advance(w, 400).length, 0);
  assert.equal(tetris.advance(w, 150)[0].type, "lock");
});

test("tetris clásico: velocidad, giros, puntos y sorteo del original", () => {
  const run = (g: classic.Classic, frames: number, pad = {}) => {
    for (let i = 0; i < frames; i++) classic.tick(g, pad);
  };
  const g = classic.begin(0);
  g.piece = { kind: "T", turn: 0, x: 3, y: 0 };
  run(g, 52);
  assert.equal(g.piece.y, 0);
  run(g, 1);
  assert.equal(g.piece.y, 1);
  // Al mantener: un paso al pulsar, otro a los 23 fotogramas y luego cada 9.
  g.piece = { kind: "T", turn: 0, x: 0, y: 0 };
  classic.push(g, 1);
  run(g, 22, { right: true });
  assert.equal(g.piece.x, 1);
  run(g, 1, { right: true });
  assert.equal(g.piece.x, 2);
  run(g, 9, { right: true });
  assert.equal(g.piece.x, 3);
  // Pegada a la pared no gira: aquí no hay empujones.
  g.piece = { kind: "T", turn: 3, x: -1, y: 5 };
  assert.equal(classic.rotate(g, 1), false);
  // Bajar a mano: una fila cada 3 fotogramas y un punto por fila. Se fija sin margen.
  const d = classic.begin(0);
  d.piece = { kind: "O", turn: 0, x: 3, y: 0 };
  run(d, 45, { down: true });
  assert.equal(d.piece!.y, 15);
  run(d, 3, { down: true });
  assert.equal(d.piece, undefined);
  assert.equal(d.score, 15);
  // La siguiente sale a los 2 fotogramas y no baja rápido hasta soltar el botón.
  run(d, 2 + 9, { down: true });
  const fresh = d.piece as classic.Piece | undefined;
  assert.equal(fresh?.y, fresh?.kind === "I" ? -1 : 0);
  const clear = (start: number, lines: number) => {
    const g = classic.begin(start);
    g.lines = lines;
    for (let y = 14; y < 18; y++)
      g.rows[y] = Array.from({ length: 10 }, (_, x) => (x === 9 ? "" : "J"));
    g.piece = { kind: "I", turn: 1, x: 8, y: 14 };
    for (let i = 0; i < 60 && !g.clearing.length; i++) run(g, 1);
    assert.equal(g.clearing.length, 4);
    run(g, 92);
    assert.equal(g.lines, lines);
    run(g, 1);
    return [g.lines, g.score, g.level];
  };
  assert.deepEqual(clear(0, 0), [4, 1200, 0]);
  assert.deepEqual(clear(9, 90), [94, 12000, 9]);
  assert.deepEqual(clear(9, 96), [100, 12000, 10]);
  // El fallo del sorteo: la L sale menos que el resto y O, S y T, más.
  const n: Record<string, number> = {};
  let a: tetris.Kind = "T",
    b: tetris.Kind = "O",
    seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 60000; i++) {
    const c = classic.draw(a, b, { random });
    n[c] = (n[c] || 0) + 1;
    [a, b] = [b, c];
  }
  for (const [k, want] of Object.entries({
    L: 10.7,
    J: 13.7,
    I: 13.7,
    Z: 13.7,
    O: 16.1,
    S: 16.1,
    T: 16.1,
  }))
    assert.ok(Math.abs(n[k] / 600 - want) < 0.8, k + " " + n[k] / 600);
  assert.deepEqual(
    [99999, 100000, 150000, 200000].map(classic.rocket),
    [0, 1, 2, 3],
  );
});

test("ajedrez: tablero, valoración y récords combinados", () => {
  const at = (moves: string, s: string) =>
    trace(moves.split(" ")).find((m) => m.at === s);
  assert.equal(at("e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1", "f1")?.type, "R");
  const passant = trace("e2e4 a7a6 e4e5 d7d5 e5d6".split(" "));
  assert.equal(passant.length, 31);
  assert.ok(!passant.some((m) => m.at === "d5"));
  assert.equal(
    at("a2a4 b7b5 a4b5 a7a6 b5a6 c8b7 a6b7 h7h6 b7a8q", "a8")?.type,
    "Q",
  );
  assert.deepEqual(
    parse("info depth 9 seldepth 10 score mate -3 nodes 1 pv e2e4 e7e5"),
    { score: { mate: -3, depth: 9 }, pv: "e2e4 e7e5", rank: 1 },
  );
  assert.equal(
    parse("info depth 9 score cp 3 lowerbound nodes 1 pv e2e4"),
    undefined,
  );
  const a = fresh("a"),
    b = fresh("b"),
    old = fresh("c") as any;
  a.arcade.best = { snake: 50, "mines-easy": 9000 };
  b.arcade.best = { snake: 80, "mines-easy": 12000 };
  assert.deepEqual(merge(a, b, "merge" as any).arcade.best, {
    snake: 80,
    "mines-easy": 9000,
  });
  delete old.arcade;
  assert.deepEqual((upgrade(old) ?? old).arcade.best, {});
});

test("ajedrez: los fallos a propósito son creíbles", () => {
  const lines = [
      { move: "d4c5", value: 0 },
      { move: "a2a3", value: -40 },
      { move: "e1e2", value: -150 },
      { move: "g1f3", value: -200 },
      { move: "d1h5", value: -900 },
    ],
    slip = { odds: 1, from: 100, to: 400 };
  for (let i = 0; i < 20; i++)
    assert.equal(
      blunder(lines, slip, { king: "e1", early: true }, () => i / 20),
      "g1f3",
    );
  assert.equal(blunder(lines, slip, { recapture: "c5" }), "d4c5");
  // Si nada encaja, juega bien; sin jugadas, nada.
  assert.equal(blunder(lines, { odds: 1, from: 5000, to: 6000 }), "d4c5");
  assert.equal(blunder([], slip), undefined);
});

async function open(t: TestContext, port: number) {
  const tmp = temporary("arcade"),
    base = "http://127.0.0.1:" + port + "/";
  copyFileSync("data/discover.json", tmp + "/discover.json");
  const child = spawn(
    process.execPath,
    ["--import", "./tests/fixture.mjs", "server.ts"],
    {
      env: { ...process.env, MEGU_TEST: "1", MEGU_DATA: tmp, PORT: "" + port },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const b = await chromium.launch();
  t.after(async () => {
    await b.close();
    child.kill();
    await once(child, "exit");
  });
  await once(child.stdout, "data");
  const errors: string[] = [],
    p = await b.newPage({
      viewport: { width: 1366, height: 768 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    // El servidor de prueba no tiene las portadas del inicio.
    const { url } = m.location();
    if (
      m.type() === "error" &&
      !new URL(url || base).pathname.startsWith("/art/")
    )
      errors.push(m.text() + " " + url);
  });
  const post = async (op: string, body: object) => {
    const r = await fetch(base + op, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return r.status;
  };
  const book = async () => {
    const r = await fetch(base + "state");
    return ((await r.json()) as any).p.arcade;
  };
  return { b, p, base, post, book, errors };
}
const start = (p: Page) =>
  p.getByRole("button", { name: "Jugar", exact: true }).click();
async function wait(ok: () => Promise<unknown>) {
  for (let i = 0; i < 100; i++) {
    if (await ok()) return;
    await sleep(100);
  }
  assert.fail(ok.toString());
}

test("arcade en el navegador: snake, tetris y buscaminas", async (t) => {
  const { p, base, post, book, errors } = await open(t, 4376);
  await p.goto(base);
  // La animación de entrada tapa la portada y se salta con cualquier tecla.
  await p.getByRole("button", { name: "Arcade", exact: true }).click();
  const intro = p.locator("body > div[aria-hidden=true] > canvas");
  await intro.waitFor();
  await sleep(600);
  await p.keyboard.press("Escape");
  await intro.waitFor({ state: "detached" });
  assert.match(p.url(), /#\/arcade$/);
  assert.equal(
    await p
      .locator("header .brand")
      .evaluate((e) => getComputedStyle(e).visibility),
    "visible",
  );
  await p.getByRole("button", { name: /Snake/ }).click();
  assert.match(p.url(), /#\/arcade\/snake$/);
  await start(p);
  // El protector y otras interrupciones ponen el juego en pausa.
  await p.evaluate(() => window.dispatchEvent(new Event("megu-idle")));
  await p.getByRole("heading", { name: "En pausa" }).waitFor();
  await p.keyboard.press("p");
  await p.keyboard.press("ArrowUp");
  await p.getByRole("button", { name: "Otra vez" }).waitFor();
  await wait(async () => (await book()).stats["snake-normal"]?.played === 1);
  await p.getByRole("button", { name: "Volver a Arcade" }).click();
  await p.getByRole("button", { name: /Tetris/ }).click();
  // Abre en el clásico; los modernos se eligen debajo.
  await p.locator(".cartridge").waitFor();
  await p.getByRole("button", { name: "Maratón" }).click();
  await start(p);
  for (let i = 0; i < 30; i++) {
    if (await p.getByRole("button", { name: "Otra vez" }).isVisible()) break;
    await p.keyboard.press("Space");
    await sleep(25);
  }
  await p.getByText("Récord nuevo").waitFor();
  await wait(async () => (await book()).best.tetris > 0);
  // El clásico, con su menú, su pausa y su propio récord.
  await p.getByRole("button", { name: "Clásico" }).click();
  await p.locator(".cartridge").waitFor();
  await p.getByRole("button", { name: "9", exact: true }).click();
  await p.keyboard.press("Enter");
  await p.locator(".cartridge").waitFor({ state: "detached" });
  await p.evaluate(() => window.dispatchEvent(new Event("megu-idle")));
  await p.getByText("En pausa").waitFor({ state: "attached" });
  await p.keyboard.press("Enter");
  for (let i = 0; i < 40; i++) {
    if (await p.locator(".notice").isVisible()) break;
    await p.keyboard.down("ArrowDown");
    await sleep(850 - Math.min(700, i * 90));
    await p.keyboard.up("ArrowDown");
  }
  await p.locator(".notice").waitFor();
  await wait(async () => (await book()).best["tetris-classic"] > 0);
  await p.goBack();
  await p.getByRole("button", { name: /Buscaminas/ }).click();
  await p.locator("[data-i='40']").click();
  const open_ = await p.locator(".tile.open").count();
  assert.ok(open_ > 3);
  const covered = p.locator(".tile:not(.open)").first();
  await covered.click({ button: "right" });
  assert.equal(await p.locator(".tile.flag").count(), 1);
  await covered.click();
  assert.equal(await p.locator(".tile.open").count(), open_);
  await covered.click({ button: "right" });
  // Con el teclado: foco en una casilla, flechas y F.
  await p.locator("[data-i='40']").focus();
  await p.keyboard.press("ArrowLeft");
  assert.equal(
    await p.evaluate(() => (document.activeElement as HTMLElement).dataset.i),
    "39",
  );
  for (let i = 0; i < 80; i++) {
    if (await p.locator(".verdict").isVisible()) break;
    await p.locator(".tile:not(.open)").first().click();
  }
  await p.locator(".verdict").waitFor();
  assert.equal(await post("arcade", { game: "../x", value: 1 }), 400);
  assert.equal(await post("arcade", { game: "snake", value: -4 }), 400);
  assert.deepEqual(errors, []);
});

test("ajedrez en el navegador, con Stockfish y partida guardada", async (t) => {
  const { p, base, post, book, errors } = await open(t, 4377);
  const at = (s: string) => p.locator(`[data-square=${s}]`);
  const move = async (from: string, to: string) => {
    await at(from).click();
    await at(to).click();
  };
  await p.goto(base + "#/arcade/ajedrez");
  await start(p);
  const a = (await at("e2").boundingBox())!,
    z = (await at("e4").boundingBox())!;
  await p.mouse.move(a.x + 20, a.y + 20);
  await p.mouse.down();
  await p.mouse.move(z.x + 25, z.y + 25, { steps: 4 });
  await p.mouse.up();
  const played = p.locator(".moves button");
  assert.equal(await played.first().innerText(), "e4");
  // La respuesta sale del motor real, en su hilo y con la política de seguridad puesta.
  await wait(async () => (await played.count()) === 2);
  await p.getByRole("button", { name: "Valoración" }).click();
  await p.getByRole("img", { name: /^Valoración/ }).waitFor();
  await p.getByRole("button", { name: "Pista" }).click();
  await p.locator(".arrows").waitFor();
  await wait(async () => (await book()).chess?.moves.split(" ").length === 2);
  await p.reload();
  await wait(async () => (await played.count()) === 2);
  await p.getByRole("button", { name: "Deshacer" }).click();
  assert.equal(await played.count(), 0);
  // Dos personas: coronación y mate.
  await p.getByRole("button", { name: "Nueva" }).click();
  await p.getByRole("button", { name: "Dos personas" }).click();
  await start(p);
  for (const m of [
    "a2a4",
    "b7b5",
    "a4b5",
    "a7a6",
    "b5a6",
    "c8b7",
    "a6b7",
    "h7h6",
  ])
    await move(m.slice(0, 2), m.slice(2));
  await move("b7", "a8");
  await p.getByRole("button", { name: "Coronar caballo" }).click();
  assert.match(await played.last().innerText(), /=C$/);
  await p.getByRole("button", { name: "Nueva" }).click();
  await start(p);
  for (const m of ["f2f3", "e7e5", "g2g4", "d8h4"])
    await move(m.slice(0, 2), m.slice(2));
  await p.getByText("Ganan negras").waitFor();
  const copied = async () => {
    await p.getByRole("button", { name: "Copiar PGN" }).click();
    await p.getByText("Partida copiada").waitFor();
    return p.evaluate(() => navigator.clipboard.readText());
  };
  const mate = await copied();
  assert.match(mate, /\[Result "0-1"\]/);
  assert.match(mate, /\[Date "20\d\d\.\d\d\.\d\d"\]/);
  assert.match(mate, /Qh4# 0-1\s*$/);
  await wait(async () => (await book()).chess === null);
  // Rendirse contra el motor cuenta como partida perdida.
  await p.getByRole("button", { name: "Cambiar rival" }).click();
  await p.getByRole("button", { name: "Stockfish" }).click();
  await p.getByRole("button", { name: "Negras", exact: true }).click();
  await start(p);
  await wait(async () => (await played.count()) === 1);
  await p.getByRole("button", { name: "Rendirse" }).click();
  await p.getByText("Gana Stockfish").waitFor();
  const lost = await copied();
  assert.match(lost, /\[White "Stockfish \(\S.*\)"\]/);
  assert.match(lost, /\[Result "1-0"\]/);
  assert.match(lost, /\[Termination "por abandono"\]/);
  await wait(async () => (await book()).stats.chess?.played === 1);
  assert.equal((await book()).stats.chess.won, 0);
  assert.equal(
    await post("arcade", { chess: { moves: "e2e4", side: "x" } }),
    400,
  );
  assert.deepEqual(errors, []);
});

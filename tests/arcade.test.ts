import { waitForMegu, stopMegu } from "./process.ts";
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Page } from "playwright";
import { launch } from "./browser.ts";
import { fresh, merge, upgrade } from "../shared/model.ts";
import * as snake from "../arcade/snake.ts";
import * as mines from "../arcade/mines.ts";
import * as classic from "../arcade/classic.ts";
import * as tetris from "../arcade/tetris.ts";
import { trace } from "../arcade/position.ts";
import { blunder, parse } from "../arcade/engine.ts";
import { rolling, wheeling } from "../arcade/gestures.ts";
import { translate } from "../arcade/pads.ts";
import { drawn as scenes } from "../arcade/scenes.ts";
import { match, shape } from "../arcade/boxart.ts";
import { arcade } from "../arcade/neogeo.ts";
import { entries, proper, systemOf } from "../arcade/biblioteca-roms.ts";
import type { Rom } from "../arcade/sistemas-arcade.ts";
import { temporary } from "./temp.ts";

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

// Un ZIP mínimo, sin comprimir, con un archivo dentro.
function zip(name: string, body: Buffer) {
  const head = Buffer.alloc(30),
    index = Buffer.alloc(46),
    end = Buffer.alloc(22),
    n = Buffer.from(name);
  head.writeUInt32LE(0x04034b50, 0);
  index.writeUInt32LE(0x02014b50, 0);
  for (const [b, at] of [
    [head, 18],
    [index, 20],
  ] as const) {
    b.writeUInt32LE(body.length, at);
    b.writeUInt32LE(body.length, at + 4);
    b.writeUInt16LE(n.length, at + 8);
  }
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(30 + n.length + body.length, 16);
  return Buffer.concat([head, n, body, index, n, end]);
}
test("mandos: los que llegan en bruto se traducen al orden estándar", () => {
  const pad = (mapping: string, n: number, on: number[], axes: number[]) =>
    translate({
      mapping: mapping as GamepadMappingType,
      axes,
      buttons: Array.from({ length: n }, (_, i) => ({
        pressed: on.includes(i),
      })),
    });
  const held = (p: ReturnType<typeof pad>) =>
    Array.from({ length: 17 }, (_, i) => i).filter(p.pressed);
  const still = [0, 0, 0, 0, -1, -1, 0, 0];
  // GameSir por hid-generic: los gatillos son 8 y 9; Select y Start, 10 y 11.
  assert.deepEqual(held(pad("", 15, [8, 9], still)), [6, 7]);
  assert.deepEqual(held(pad("", 15, [10, 11], still)), [8, 9]);
  assert.deepEqual(
    held(pad("", 15, [0, 1, 3, 4, 6, 7], still)),
    [0, 1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    held(pad("", 15, [], [0, 0, 0, 0, -1, -1, 1, -1])),
    [12, 15],
  );
  // Xbox 360 por xpad.
  assert.deepEqual(
    held(pad("", 11, [6, 7], [0, 0, -1, 0, 0, -1, -1, 1])),
    [8, 9, 13, 14],
  );
  // Sus gatillos llegan como ejes: sueltos en -1, y en 0 hasta que se tocan.
  assert.deepEqual(held(pad("", 11, [], [0, 0, 1, 0, 0, 0.8, 0, 0])), [6, 7]);
  // GameSir en Firefox: dice ser estándar, con C y Z de más, pero trae X e Y cruzados.
  const fox = (id: string, n: number, on: number) =>
    held(
      translate({
        id,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: n }, (_, i) => ({ pressed: i === on })),
      }),
    );
  assert.deepEqual(fox("3537-1022-GameSir-G7 Pro", 19, 3), [2]);
  assert.deepEqual(fox("3537-1022-GameSir-G7 Pro", 19, 2), [3]);
  assert.deepEqual(fox("054c-09cc-Wireless Controller", 17, 2), [2]);
  // Lo que ya viene en orden no se toca.
  assert.deepEqual(
    held(pad("standard", 17, [8, 9, 12], [0, 0, 0, 0])),
    [8, 9, 12],
  );
});
test("estante: cada gesto de la rueda avanza un solo puesto", () => {
  let steps: number[][] = [];
  const wheel = wheeling((way) => steps.push(way)),
    turn = (deltaY: number, now: number, deltaX = 0) =>
      wheel({ deltaX, deltaY, deltaMode: 0 }, now);
  // Un empujón en el panel táctil, con toda su inercia.
  for (let i = 0, d = 60; d > 1; i++, d *= 0.93) turn(d, 1000 + i * 16);
  assert.deepEqual(steps, [[0, 1]]);
  // Otro empujón antes de que se apague el primero.
  turn(70, 1750);
  assert.deepEqual(steps.length, 2);
  steps = [];
  // Un atasco a mitad de la inercia: cinco avisos llegan sumados, y sigue siendo el mismo gesto.
  let held = 0;
  for (let i = 0, d = 60; d > 1; i++, d *= 0.93) {
    held += d;
    if (i > 20 && i < 26) continue;
    turn(held, 3000 + i * 16);
    held = 0;
  }
  assert.equal(steps.length, 1);
  steps = [];
  // Avisos que llegan tarde y pegados al siguiente, como con el equipo ocupado.
  for (let i = 0, d = 60; d > 1; i++, d *= 0.93)
    turn(d, 6000 + i * 28 + (i % 3 ? 0 : 26));
  assert.equal(steps.length, 1);
  steps = [];
  // Tres golpes de una rueda de ratón son tres pasos.
  for (let i = 0; i < 3; i++) turn(-120, 9000 + i * 300);
  assert.deepEqual(steps, [
    [0, -1],
    [0, -1],
    [0, -1],
  ]);
  steps = [];
  turn(3, 12000, -90);
  assert.deepEqual(steps, [[-1, 0]]);
});
test("carrusel: un gesto pasa uno solo, aunque los avisos lleguen tarde", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 400; n++) {
    let steps = 0,
      now = 1000,
      heard = 0;
    const roll = rolling(() => steps++);
    for (const want of [1, 2]) {
      for (const d of [
        6, 18, 34, 40, 34, 26, 20, 15, 11, 8, 6, 4, 3, 2, 1, 1,
      ]) {
        now += 33;
        heard = Math.max(heard + 1, now + (random() < 0.3 ? random() * 90 : 0));
        roll(d, heard);
      }
      // El segundo empieza sin esperar a que se apague el primero.
      assert.equal(steps, want);
      now = heard;
    }
  }
});
test("consolas: nombres y archivos comprimidos", () => {
  assert.equal(systemOf("Juego (USA).SFC"), "super");
  assert.equal(systemOf("kof98.zip"), "neo");
  assert.ok(proper("The Legend of X (U) [!].gba"));
  for (const bad of ["../x.gba", "a/b.gba", ".x.gba", "x.exe", "a\\b.gb", ""])
    assert.ok(!proper(bad), bad);
  const [e] = entries(zip("a.gb", Buffer.from("hola")));
  assert.equal(e.name, "a.gb");
  assert.equal(e.read().toString(), "hola");
  assert.throws(() => entries(Buffer.from("no es un zip")), /ZIP/);
});
test("portadas: solo la del mismo juego, y ninguna ante la duda", () => {
  const all = [
    "Legend of Zelda, The - A Link to the Past (USA)",
    "Legend of Zelda, The - A Link to the Past (Europe)",
    "Legend of Zelda, The - A Link to the Past (USA) (Virtual Console)",
    "Mega Man 7 (USA)",
    "Mega Man X2 (USA)",
    "Super Mario World (USA)",
    "Super Mario World 2 - Yoshi's Island (USA)",
    "Super Mario Advance 2 - Super Mario World (USA, Australia)",
    "Super Mario Advance 4 - Super Mario Bros. 3 (USA)",
    "Super Mario Advance 4 - Otra Cosa (USA)",
    "Super Bomberman 5 (Japan)",
    "Street Fighter II (USA)",
    "Street Fighter II Turbo (USA)",
    "Metroid Fusion (USA) (Beta)",
  ];
  const is = (file: string, name?: string) =>
    assert.equal(match(file, all), name, file);
  is("The Legend of Zelda - A Link to the Past (U) [!].sfc", all[0]);
  is("Legend of Zelda, The - A Link to the Past (E).sfc", all[1]);
  is("Mega Man VII (U).sfc", all[3]);
  is("Mega Man X 2.smc", all[4]);
  is("Super Mario World.sfc", all[5]);
  is("Super Mario Advance 2.gba", all[7]);
  is("Street Fighter II - The World Warrior (U).sfc", all[11]);
  // Dos candidatos, una edición distinta, una copia modificada o una versión sin terminar.
  is("Super Mario Advance 4.gba");
  is("Super Bomberman 5 Gold Cartridge (J).sfc");
  is("Super Mario World (Hack).sfc");
  is("Super Mario World 3.sfc");
  is("Metroid Fusion.gba");
  is("Super Mario.sfc");
  // En arcade manda la tabla: el nombre del archivo no dice el título.
  const kof = [
    "The King of Fighters '98 - The Slugfest _ King of Fighters '98 (NGM-2420)",
    "The King of Fighters '98 - The Slugfest _ King of Fighters '98 (NGH-2420)",
    "The King of Fighters '99 - Millennium Battle (NGM-2510)",
  ];
  assert.equal(match("kof98.zip", kof, "neo"), kof[1]);
  assert.equal(match("kof98h.zip", kof, "neo"), kof[1]);
  assert.equal(match("kof97.zip", kof, "neo"), undefined);
  assert.equal(match("raro.zip", kof, "neo"), undefined);
  assert.equal(arcade("kof2002.zip")?.year, 2002);
  // Una descarga cortada no cuenta como imagen.
  const png = readFileSync("tests/portada.png");
  assert.deepEqual(shape(png), { type: "png", w: 40, h: 28 });
  assert.equal(shape(png.subarray(0, png.length - 20)), undefined);
  assert.equal(shape(Buffer.from("<html>".repeat(40))), undefined);
});
test("portadas: se descargan, se guardan y sirven sin internet", async (t) => {
  const { base, tmp } = await open(t, 4375),
    dir = tmp + "/roms/snes/";
  mkdirSync(dir, { recursive: true });
  const cut = () => writeFileSync(tmp + "/offline", ""),
    list = async (): Promise<Rom[]> => (await fetch(base + "roms")).json(),
    of = async (file: string) => (await list()).find((r) => r.file === file)!,
    url = (file: string) =>
      base + "caratulas/super/" + encodeURIComponent(file),
    png = readFileSync("tests/portada.png");
  for (const f of ["Kirby Super Star (U).sfc", "Kirby Super Star (Hack).sfc"])
    writeFileSync(dir + f, "x");
  // La primera descarga llega cortada: se repite.
  await wait(async () => (await list()).every((r) => r.cover !== undefined));
  const kirby = await of("Kirby Super Star (U).sfc");
  assert.deepEqual(
    { ...kirby.cover, v: 0 },
    { v: 0, w: 40, h: 28, own: false },
  );
  assert.equal(kirby.year, 1996);
  assert.equal((await of("Kirby Super Star (Hack).sfc")).cover, null);
  assert.equal((await fetch(url("Kirby Super Star (Hack).sfc"))).status, 404);
  // Sin internet sigue ahí; la de un juego nuevo queda para cuando vuelva.
  cut();
  writeFileSync(dir + "Final Fantasy - Mystic Quest (U).sfc", "x");
  await wait(async () => (await list()).every((r) => r.cover !== undefined));
  assert.equal((await of("Final Fantasy - Mystic Quest (U).sfc")).cover, null);
  const kept = await fetch(url(kirby.file));
  assert.equal(kept.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await kept.arrayBuffer()), png);
  // La que pone cada uno gana, y al quitarla vuelve la encontrada.
  const put = (body: Buffer) =>
    fetch(url(kirby.file), {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body: new Uint8Array(body),
    });
  assert.equal((await put(Buffer.from("no es una imagen"))).status, 400);
  assert.equal((await put(png)).status, 200);
  assert.equal((await of(kirby.file)).cover?.own, true);
  assert.equal(
    (await fetch(url(kirby.file), { method: "DELETE" })).status,
    200,
  );
  assert.equal((await of(kirby.file)).cover?.own, false);
});

async function open(t: TestContext, port: number) {
  const tmp = temporary("arcade"),
    base = "http://127.0.0.1:" + port + "/";
  copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
  const child = spawn(
    process.execPath,
    ["--import", "./tests/fixture.mjs", "server.ts"],
    {
      env: {
        ...process.env,
        // Un wpctl de mentira: las pruebas no tocan el volumen del equipo.
        PATH: path.resolve("tests/altavoz") + path.delimiter + process.env.PATH,
        MEGU_TEST: "1",
        MEGU_DATA: tmp,
        PORT: "" + port,
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(() => stopMegu(child));
  await waitForMegu(child);
  const b = await launch();
  t.after(() => b.close());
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
  return { b, p, base, tmp, post, book, errors };
}
const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: true });
// En qué está el juego que se dibuja en un lienzo.
const phase = (p: Page, name: string) =>
  p.locator(`.stage[data-phase=${name}]`).waitFor();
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
  // Al volver atrás mientras se abre un juego, la cámara regresa al estante.
  const shelf = p.locator(".ma.vis"),
    pick = async (name: string) => {
      await p.locator(".room").waitFor({ state: "detached" });
      await shelf.waitFor();
      // Los clásicos están abajo del todo, uno al lado del otro.
      for (let i = 0; i < 5; i++) await p.keyboard.press("ArrowDown");
      for (let i = 0; i < 4; i++) {
        if ((await shelf.locator(".here h1").innerText()) === name) break;
        await p.keyboard.press("ArrowRight");
      }
      await p.keyboard.press("Enter");
      // La cámara entra en el aparato y el estante se aparta.
      await p.locator(".ma:not(.vis)").waitFor({ state: "attached" });
      await p.locator(".room [data-ready]").waitFor();
    };
  await shelf.waitFor();
  // La primera vez se abre por la primera consola.
  assert.equal(await p.locator(".ma").getAttribute("data-scene"), "neo");
  for (let i = 0; i < 5; i++) await p.keyboard.press("ArrowDown");
  assert.equal(await shelf.locator(".here h1").innerText(), "Tetris");
  await p.keyboard.press("Enter");
  await p.goBack();
  await sleep(2300);
  assert.match(p.url(), /#\/arcade$/);
  assert.equal(await p.locator(".room").count(), 0);
  // El protector lo aparta; al despertar vuelve sin mover la selección.
  await shelf.waitFor();
  await p.evaluate(() => window.dispatchEvent(new Event("megu-saver")));
  await p.locator(".saver").waitFor();
  assert.equal(await shelf.count(), 0);
  await p.keyboard.press("ArrowRight");
  await p.locator(".saver").waitFor({ state: "detached" });
  await shelf.waitFor();
  assert.equal(await shelf.locator(".here h1").innerText(), "Tetris");
  // Mantener Esc apaga la consola.
  await p.keyboard.down("Escape");
  await p.waitForURL((u) => !u.hash.includes("arcade"));
  await p.keyboard.up("Escape");
  await p.locator(".ma").waitFor({ state: "detached" });
  await p.goto(base + "#/arcade");
  await pick("Snake");
  assert.match(p.url(), /#\/arcade\/snake$/);
  await phase(p, "title");
  await p.keyboard.press("Enter");
  await phase(p, "play");
  // El protector y otras interrupciones ponen el juego en pausa.
  await p.evaluate(() => window.dispatchEvent(new Event("megu-idle")));
  await phase(p, "pause");
  await p.evaluate(() => window.dispatchEvent(new Event("megu-awake")));
  // El marco se cambia en las opciones y se guarda.
  await button(p, "opciones").click();
  await button(p, "marco: sutil").click();
  await p.locator(".room.console").waitFor();
  await p.keyboard.press("Escape");
  await phase(p, "pause");
  await p.keyboard.press("p");
  await p.keyboard.press("ArrowUp");
  await phase(p, "over");
  await wait(async () => (await book()).stats["snake-normal"]?.played === 1);
  // Al salir, la cámara vuelve al estante con el mismo juego elegido.
  await button(p, "salir").click();
  await shelf.waitFor();
  await p.locator(".room").waitFor({ state: "detached" });
  assert.equal(await shelf.locator(".here h1").innerText(), "Snake");
  await pick("Tetris");
  // Abre en el clásico, con su menú, su pausa y su propio récord.
  await button(p, "Nivel 9").click();
  await p.keyboard.press("Enter");
  await phase(p, "play");
  await p.evaluate(() => window.dispatchEvent(new Event("megu-idle")));
  await phase(p, "pause");
  await p.evaluate(() => window.dispatchEvent(new Event("megu-awake")));
  await p.keyboard.press("Escape");
  await phase(p, "play");
  for (let i = 0; i < 40; i++) {
    if (await p.locator(".stage[data-phase=over]").count()) break;
    await p.keyboard.down("ArrowDown");
    await sleep(850 - Math.min(700, i * 90));
    await p.keyboard.up("ArrowDown");
  }
  await phase(p, "over");
  await wait(async () => (await book()).best["tetris-classic"] > 0);
  // Los modernos se eligen en el mismo menú.
  await button(p, "menu").click();
  await button(p, /^modo/i).click();
  await p.keyboard.press("Enter");
  await phase(p, "play");
  for (let i = 0; i < 30; i++) {
    if (await p.locator(".stage[data-phase=over]").count()) break;
    await p.keyboard.press("Space");
    await sleep(40);
  }
  await phase(p, "over");
  await wait(async () => (await book()).best.tetris > 0);
  await p.goBack();
  await pick("Buscaminas");
  await p.locator("[data-i='40']").click();
  const open_ = await p.locator(".tile.open").count();
  assert.ok(open_ > 3);
  const covered = p.locator(".tile:not(.open)").first();
  await covered.click({ button: "right" });
  assert.equal(await p.locator(".tile.flag").count(), 1);
  await covered.click();
  assert.equal(await p.locator(".tile.open").count(), open_);
  await covered.click({ button: "right" });
  // Con el teclado: la primera flecha enseña el cursor y la segunda lo mueve.
  await p.locator("[data-i='40']").click({ button: "right" });
  await p.keyboard.press("ArrowLeft");
  await p.keyboard.press("ArrowLeft");
  assert.equal(
    await p.evaluate(() => (document.activeElement as HTMLElement).dataset.i),
    "39",
  );
  for (let i = 0; i < 80; i++) {
    if (await p.locator(".tiles-grid.won, .tiles-grid.lost").count()) break;
    await p.locator(".tile:not(.open)").first().click();
  }
  await button(p, "Otra vez").click();
  await p.keyboard.press("Escape");
  await p.getByRole("dialog", { name: "Pausa" }).waitFor();
  await p.keyboard.press("Escape");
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
  const fresh = async () => {
    await p.keyboard.press("Escape");
    await button(p, "Cambiar rival").click();
  };
  await p.goto(base + "#/arcade/ajedrez");
  await button(p, "Empezar").click();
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
  await p.getByRole("button", { name: "Valorar" }).click();
  await p.getByRole("img", { name: /^Valoración/ }).waitFor();
  await p.getByRole("button", { name: "Pista" }).click();
  await p.locator(".arrows").waitFor();
  await wait(async () => (await book()).chess?.moves.split(" ").length === 2);
  await p.reload();
  await wait(async () => (await played.count()) === 2);
  await p.getByRole("button", { name: "Deshacer" }).click();
  assert.equal(await played.count(), 0);
  // Dos personas: coronación y mate.
  await fresh();
  await button(p, "Dos personas").click();
  await button(p, "Empezar").click();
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
  await p.keyboard.press("Escape");
  await button(p, "Reiniciar").click();
  for (const m of ["f2f3", "e7e5", "g2g4", "d8h4"])
    await move(m.slice(0, 2), m.slice(2));
  await p.getByText("GANAN NEGRAS").waitFor();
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
  await button(p, "Cambiar rival").click();
  // Tras jugar a dos, cambiar de rival ya propone a Stockfish.
  await button(p, "Stockfish: elegido").waitFor();
  await button(p, "Juegas: Blancas").click();
  await button(p, "Empezar").click();
  await wait(async () => (await played.count()) === 1);
  await p.keyboard.press("Escape");
  await button(p, "Rendirse").click();
  await p.getByText("GANA STOCKFISH").waitFor();
  await button(p, "Revancha").waitFor();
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

// Mandos simulados: enchufar, desenchufar y pulsar.
const fakePads = () => {
  const w = window as any,
    all: any[] = [null, null, null, null];
  const tell = (name: string, gamepad: unknown) =>
    window.dispatchEvent(Object.assign(new Event(name), { gamepad }));
  w.plug = (index: number, more = {}) => {
    all[index] = {
      index,
      id: "Mando " + index,
      connected: true,
      mapping: "standard",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      ...more,
    };
    tell("gamepadconnected", all[index]);
  };
  w.unplug = (index: number) => {
    const old = all[index];
    all[index] = null;
    tell("gamepaddisconnected", old);
  };
  w.hold = (index: number, buttons: number[], on: boolean) => {
    for (const b of buttons) all[index].buttons[b].pressed = on;
  };
  navigator.getGamepads = () => [...all];
};
test("mando: P1, botón guía y entrada desde el anime", async (t) => {
  const { p, base, errors } = await open(t, 4374);
  await p.addInitScript(fakePads);
  await p.goto(base);
  await p.locator("header").waitFor();
  const run = (f: string, ...a: unknown[]) =>
      p.evaluate(([f, a]) => (window as any)[f as string](...(a as [])), [
        f,
        a,
      ] as const),
    tap = async (pad: number, buttons: number[], ms = 80) => {
      await run("hold", pad, buttons, true);
      await sleep(ms);
      await run("hold", pad, buttons, false);
      await sleep(80);
    },
    news = (text: string) =>
      p.locator(".pad-news", { hasText: text }).waitFor(),
    door = p.getByRole("dialog", { name: "¿Entrar a Megu Arcade?" });
  // P1 es el primero que pulsa, no el primero que se enchufa.
  await run("plug", 0);
  await run("plug", 1);
  await tap(1, [0]);
  await news("P1");
  await tap(0, [0]);
  await news("P2");
  // Mantener la guía cuenta una sola vez; otra pulsación cierra la pregunta.
  await tap(1, [16], 700);
  await door.waitFor();
  await tap(1, [16]);
  await door.waitFor({ state: "detached" });
  await tap(1, [8, 9]);
  await door.waitFor();
  await tap(1, [0]);
  await p.waitForURL(/#\/arcade$/);
  await p.locator("body > div[aria-hidden=true] > canvas").waitFor();
  await tap(1, [0]);
  await p.locator(".ma.vis").waitFor();
  await p.goto(base + "#/arcade/snake");
  await phase(p, "title");
  await sleep(1200);
  await tap(1, [0]);
  await phase(p, "play");
  // La guía detiene la partida, y su menú se recorre entero con el mando.
  const menu = p.getByRole("dialog", { name: "Menú guía" }),
    here = () => menu.locator("[aria-current]").allInnerTexts();
  await tap(1, [16]);
  await menu.waitFor();
  await phase(p, "pause");
  assert.deepEqual(await here(), ["Ahora", "Seguir jugando"]);
  for (const row of [
    "Dejar en pausa",
    "Guardar",
    "Reiniciar",
    "Cerrar el juego",
    "Volver al estante",
    "Ir al anime",
    "Seguir jugando",
  ]) {
    await tap(1, [13]);
    assert.deepEqual(await here(), ["Ahora", row]);
  }
  await tap(1, [13]);
  await tap(1, [13]);
  await tap(1, [0]);
  await menu.getByText("Guardado", { exact: true }).waitFor();
  await tap(1, [5]);
  await tap(1, [5]);
  // Detrás del volumen del equipo y su silencio.
  await tap(1, [13]);
  await tap(1, [13]);
  // Un volumen se agarra con A, se ajusta a los lados y se suelta.
  await tap(1, [0]);
  await tap(1, [14]);
  await tap(1, [1]);
  assert.equal(await p.evaluate(() => localStorage["arcade-volume"]), "95");
  // Suelto, la izquierda vuelve a llevar a las secciones.
  await tap(1, [14]);
  await tap(1, [15]);
  assert.equal(await p.evaluate(() => localStorage["arcade-volume"]), "95");
  await tap(1, [5]);
  await tap(1, [13]);
  await tap(1, [13]);
  await tap(1, [0]);
  // El ajuste cambia en el juego que hay detrás.
  await p.locator("main.room.snake.console").waitFor();
  await tap(1, [5]);
  assert.deepEqual(await here(), ["Salir", "Volver a Megu anime"]);
  await tap(1, [5]);
  assert.deepEqual(await here(), ["Ahora", "Seguir jugando"]);
  // A la izquierda están las secciones.
  await tap(1, [14]);
  await tap(1, [13]);
  assert.deepEqual(await here(), ["Recientes"]);
  await tap(1, [12]);
  await tap(1, [15]);
  await tap(1, [16]);
  await menu.waitFor({ state: "detached" });
  await phase(p, "play");
  // Que se vaya P2 no detiene nada; que se vaya P1, sí.
  await run("unplug", 0);
  await sleep(150);
  await phase(p, "play");
  await run("unplug", 1);
  await phase(p, "pause");
  await news("Mando desconectado");
  // Un mando fuera del orden estándar aprende su botón guía, y se recuerda.
  await p.goto(base + "#/arcade");
  await p.locator(".ma.vis").waitFor();
  await run("plug", 2, {
    id: "Mando raro",
    mapping: "",
    buttons: Array.from({ length: 19 }, () => ({ pressed: false })),
  });
  await tap(2, [0]);
  const lesson = p.getByRole("dialog", { name: "Botón guía" });
  await lesson.waitFor();
  await tap(2, [3]);
  await lesson.getByText("Ese ya sirve para jugar").waitFor();
  await tap(2, [18]);
  await lesson.waitFor({ state: "detached" });
  assert.equal(
    await p.evaluate(() => localStorage.getItem("arcade-guide:Mando raro")),
    "18",
  );
  assert.deepEqual(errors, []);
});
test("estante: consolas arriba y los clásicos en una sola parada", async (t) => {
  const { p, base, errors } = await open(t, 4392);
  await p.addInitScript(fakePads);
  await p.addInitScript(() => (localStorage["arcade-boot"] = "none"));
  const at = async (id: string) => {
      await p.locator(`.ma.vis:not(.play)[data-scene=${id}]`).waitFor();
      assert.equal(await p.locator(".ma-scene.here").count(), 1);
    },
    rail = (side: string) => p.locator(`.ma-${side} b`).textContent(),
    // Mantenido hasta que se note: sin mando, el estante mira más despacio.
    tap = async (button: number, id: string) => {
      const hold = (on: boolean) =>
        p.evaluate(([b, on]) => (window as any).hold(0, [b], on), [
          button,
          on,
        ] as const);
      await hold(true);
      await at(id);
      await hold(false);
      await sleep(90);
    };
  for (const [width, height] of [
    [1920, 1200],
    [1366, 768],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    await p.goto(base);
    await p.evaluate(() => localStorage.removeItem("arcade-recent"));
    await p.goto(base + "#/arcade");
    await at("neo");
    for (const id of ["ps1", "n64", "advance", "super", "tetris"]) {
      await p.keyboard.press("ArrowDown");
      await at(id);
    }
    // Una sola entrada para los cuatro, y debajo no hay nada.
    assert.equal(await p.locator(".ma-minis i").count(), 6);
    assert.ok(await p.locator(".ma-next").isDisabled());
    await p.keyboard.press("ArrowDown");
    await at("tetris");
    for (const id of ["snake", "buscaminas", "ajedrez", "tetris"]) {
      await p.keyboard.press("ArrowRight");
      await at(id);
    }
    await p.keyboard.press("ArrowLeft");
    await at("ajedrez");
    await p.locator(".ma-left").click();
    await at("buscaminas");
    // Al subir y volver a bajar sigue el mismo, también con el mando.
    await p.evaluate(() => (window as any).plug(0));
    await tap(12, "super");
    assert.equal(await rail("next"), "Clásicos de Megu");
    await tap(13, "buscaminas");
    await tap(14, "snake");
    // Se abre, y al salir la cámara vuelve a su aparato.
    await p.evaluate(() => (window as any).hold(0, [0], true));
    await p.waitForURL(/#\/arcade\/snake$/);
    await p.evaluate(() => (window as any).hold(0, [0], false));
    await phase(p, "title");
    await p.goBack();
    await at("snake");
    await p.locator(".room").waitFor({ state: "detached" });
    await p.evaluate(() => (window as any).unplug(0));
    // Al entrar otra vez, por lo último que se usó.
    await p.reload();
    await at("snake");
    // Las direcciones de siempre siguen abriendo su juego.
    await p.goto(base + "#/arcade/tetris");
    await phase(p, "title");
    await p.goto(base + "#/arcade");
    await at("tetris");
    await p.keyboard.press("ArrowUp");
    await at("super");
    // Deslizar de lado mueve el estante y no es «atrás».
    await p.keyboard.press("ArrowDown");
    await at("tetris");
    await p.evaluate(() =>
      window.addEventListener(
        "wheel",
        (e) => ((window as any).kept = e.defaultPrevented),
        { once: true },
      ),
    );
    await p.mouse.move(width / 2, height / 2);
    await p.mouse.wheel(60, 1);
    await at("snake");
    assert.equal(await p.evaluate(() => (window as any).kept), true);
    const edge = () =>
      p.evaluate(
        () => getComputedStyle(document.documentElement).overscrollBehaviorX,
      );
    assert.equal(await edge(), "none");
    // Al salir y volver, por la consola que se estaba viendo, aunque no se haya jugado.
    await p.keyboard.press("ArrowUp");
    await at("super");
    await p.goto(base + "#/biblioteca");
    await p.locator(".ma").waitFor({ state: "detached" });
    assert.equal(await edge(), "auto");
    await p.goto(base + "#/arcade");
    await at("super");
  }
  assert.deepEqual(errors, []);
});
test("estante: PS1 enseña sus juegos y dice por qué no se abren aquí", async (t) => {
  const { p, base, errors, tmp } = await open(t, 4393),
    dir = tmp + "/roms/ps1/Juego Vol. 2 (Europe)";
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + "/a.bin", "x");
  writeFileSync(dir + "/a.cue", 'FILE "a.bin" BINARY\n');
  copyFileSync("tests/portada.png", dir + "/portada.png");
  await p.addInitScript(() => (localStorage["arcade-boot"] = "none"));
  const view = p.locator(".ma-scene.here"),
    ready = p.locator(".ma.vis:not(.play)[data-scene=ps1]");
  // La dirección de un juego nativo lleva a su sitio en el estante.
  await p.goto(
    base + "#/arcade/ps1/" + encodeURIComponent("Juego Vol. 2 (Europe)"),
  );
  await p.waitForURL(/#\/arcade\/ps1$/);
  await p.locator(".ma-notice", { hasText: "se abre en la consola" }).waitFor();
  await ready.waitFor();
  assert.equal(await view.locator("h1").innerText(), "Juego Vol. 2");
  assert.equal(
    await p.evaluate(() => localStorage["arcade-recent"]),
    undefined,
  );
  // Agregar explica cómo; en las opciones no se puede quitar ni cambiar nada de sus carpetas.
  await p.keyboard.press("y");
  await p.locator(".ma-notice", { hasText: "data/roms/ps1" }).waitFor();
  await p.keyboard.press("x");
  const sheet = p.getByRole("dialog", { name: "Opciones" });
  await sheet.waitFor();
  assert.deepEqual(
    (await sheet.locator("button span").allInnerTexts()).sort(),
    ["Agregar juego", "Controles", "Pantalla completa"],
  );
  // Los botones conservan sus mayúsculas.
  await sheet.getByRole("button", { name: "Controles" }).click();
  assert.match(await sheet.locator("dl").innerText(), /LB \/ RB\s+L1 \/ R1/);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  // Un disco soltado encima no se copia para luego rechazarlo.
  let sent = 0;
  p.on(
    "request",
    (r) => void (r.method() === "PUT" && /\/roms\//.test(r.url()) && sent++),
  );
  await p.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(["x"], "Juego.bin"));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: data }));
  });
  await sleep(300);
  assert.equal(sent, 0);
  const gone = await fetch(
    base + "roms/ps1/" + encodeURIComponent("Juego Vol. 2 (Europe)"),
    { method: "DELETE" },
  );
  assert.equal(gone.status, 400);
  assert.ok(existsSync(dir + "/a.bin"));
  // Al pulsar jugar tampoco se queda parado. El 409 lo escribe Chromium en su consola.
  await p.keyboard.press("Enter");
  await p.locator(".ma-notice", { hasText: "se abre en la consola" }).waitFor();
  await ready.waitFor();
  assert.deepEqual(
    errors.filter((e) => !e.includes("/nativos/abrir")),
    [],
  );
});
test("estante: Nintendo 64 enseña solo los juegos que se pueden abrir", async (t) => {
  const { p, base, errors, tmp } = await open(t, 4396),
    dir = tmp + "/roms/n64/";
  mkdirSync(dir, { recursive: true });
  const cart = (code: string) => {
    const rom = Buffer.alloc(4096);
    rom.writeUInt32BE(0x80371240, 0);
    rom.write(code, 59, "latin1");
    return rom;
  };
  const zelda = "Legend of Zelda, The - Ocarina of Time (U).z64";
  writeFileSync(dir + zelda, cart("CZLE"));
  // Este no tiene un programa que Megu sepa abrir.
  writeFileSync(dir + "Mario Party (U).z64", cart("CLBE"));
  writeFileSync(dir + "roto.z64", "x");
  copyFileSync("tests/portada.png", dir + "ocarina-of-time.png");
  await p.addInitScript(() => (localStorage["arcade-boot"] = "none"));
  await p.goto(base + "#/arcade/n64");
  const view = p.locator(".ma-scene.here"),
    ready = p.locator(".ma.vis:not(.play)[data-scene=n64]");
  await ready.waitFor();
  assert.equal(
    await view.locator("h1").innerText(),
    "The Legend of Zelda - Ocarina of Time",
  );
  await view.locator(".now img").waitFor();
  const roms = await (await fetch(base + "roms")).json();
  assert.equal(roms.filter((r: any) => r.system === "n64").length, 1);
  await p.keyboard.press("y");
  await p.locator(".ma-notice", { hasText: "data/roms/n64" }).waitFor();
  // Mientras se prepara la primera vez lo dice; al fallar, vuelve al estante con el motivo.
  let answer = () => {};
  await p.route("**/nativos/abrir", async (r) => {
    assert.equal(r.request().postDataJSON().id, "n64/" + zelda);
    await new Promise<void>((done) => (answer = done));
    await r.fulfill({ status: 409, json: { error: "Falta un programa" } });
  });
  await p.keyboard.press("Enter");
  await p.locator(".ma-notice", { hasText: /^Abriendo The Legend/ }).waitFor();
  await p.evaluate(() => window.dispatchEvent(new Event("megu-preparing")));
  await p.locator(".ma-notice", { hasText: "por primera vez" }).waitFor();
  answer();
  await p.locator(".ma-notice", { hasText: "Falta un programa" }).waitFor();
  await ready.waitFor();
  assert.deepEqual(
    errors.filter((e) => !e.includes("/nativos/abrir")),
    [],
  );
});
test("protector: no salta con un juego nativo delante, y al cerrarlo sigue el estante", async (t) => {
  const { p, base } = await open(t, 4395),
    shelf = p.locator(".ma.vis"),
    native = (on: boolean) =>
      p.evaluate(
        (detail) =>
          window.dispatchEvent(new CustomEvent("megu-native", { detail })),
        on,
      );
  await p.clock.install();
  await p.addInitScript(() => (localStorage["arcade-boot"] = "none"));
  await p.goto(base + "#/arcade/ps1");
  await p.clock.runFor(3000);
  await shelf.waitFor();
  await native(true);
  await p.clock.runFor(5 * 6e4);
  assert.equal(await p.locator(".saver").count(), 0);
  await native(false);
  await p.clock.runFor(1500);
  assert.equal(await shelf.count(), 1);
  // Sin juego delante vuelve a contar desde cero.
  await p.clock.runFor(2 * 6e4);
  assert.equal(await p.locator(".saver").count(), 0);
  await p.clock.runFor(2 * 6e4);
  assert.equal(await p.locator(".saver").count(), 1);
});
test("aviso del mando: nunca hay dos, y el texto cambia dentro del círculo", async (t) => {
  const { p, base, errors } = await open(t, 4394);
  await p.goto(base);
  await p.locator("header").waitFor();
  await sleep(300);
  const say = (detail: object) =>
      p.evaluate(
        (detail) =>
          window.dispatchEvent(new CustomEvent("megu-pad", { detail })),
        detail,
      ),
    chip = p.locator(".pad-news");
  await say({ text: "Mando conectado" });
  await p.locator(".pad-news.born").waitFor();
  await p.locator(".pad-news.open").waitFor();
  await say({ text: "Mando listo", player: 0 });
  // Se recoge con lo que decía y solo cerrado cambia.
  assert.match((await chip.getAttribute("class"))!, /fold/);
  assert.match(await chip.innerText(), /Mando conectado/);
  await p.locator(".pad-news.open", { hasText: "Mando listo" }).waitFor();
  assert.equal(await chip.count(), 1);
  assert.equal(await p.locator(".pad-ring .lit").count(), 1);
  await chip.waitFor({ state: "detached", timeout: 6000 });
  assert.deepEqual(errors, []);
});
test("menú guía: guardar, cerrar y retomar una partida", async (t) => {
  const { p, base, errors } = await open(t, 4375);
  const menu = p.getByRole("dialog", { name: "Menú guía" }),
    pick = (name: string) => menu.getByRole("button", { name }).click(),
    half = () =>
      p.evaluate(() =>
        JSON.parse(localStorage["arcade-half-tetris"] || "null"),
      );
  await p.goto(base + "#/arcade/tetris");
  await phase(p, "title");
  await p.keyboard.press("Enter");
  await phase(p, "play");
  await p.keyboard.press("ArrowLeft");
  await sleep(400);
  await p.keyboard.press("g");
  await pick("Volver al estante");
  await p.waitForURL(/#\/arcade$/);
  await p.locator(".ma.vis:not(.play)").waitFor();
  const before = await half();
  assert.equal(before.mode, "classic");
  // Fuera de un juego ofrece lo último, y la partida espera donde estaba.
  await p.keyboard.press("g");
  await menu.getByText("Lo último: Tetris").waitFor();
  // La primera fila no lanza nada: solo cierra.
  await p.keyboard.press("Enter");
  await menu.waitFor({ state: "detached" });
  assert.ok(p.url().endsWith("#/arcade"));
  await p.keyboard.press("g");
  // Elegida en la guía no espera en pausa: sigue donde se dejó.
  await pick("Tetris");
  await phase(p, "play");
  assert.deepEqual((await half()).one.piece, before.one.piece);
  // «Dejar en pausa» cierra sin seguir.
  await p.keyboard.press("g");
  await pick("Dejar en pausa");
  await menu.waitFor({ state: "detached" });
  await sleep(300);
  await phase(p, "pause");
  // Ya estaba en pausa: ni se ofrece ni «Seguir jugando» la quita.
  await p.keyboard.press("g");
  await menu.waitFor();
  assert.equal(await menu.getByText("Dejar en pausa").count(), 0);
  await pick("Seguir jugando");
  await menu.waitFor({ state: "detached" });
  await sleep(300);
  await phase(p, "pause");
  // Cerrar sin guardar se pregunta, y empieza de cero.
  await p.keyboard.press("g");
  await pick("Cerrar el juego");
  await pick("Cerrar sin guardar");
  await p.waitForURL(/#\/arcade$/);
  await p.locator(".ma.vis:not(.play)").waitFor();
  assert.equal(await half(), null);
  await p.keyboard.press("g");
  await pick("Salir");
  await pick("Volver a Megu anime");
  await p.locator("header").waitFor();
  assert.deepEqual(errors, []);
});
test("menú guía: los cuatro diseños se recorren y se cambian", async (t) => {
  const { p, base, errors } = await open(t, 4379);
  const menu = p.getByRole("dialog", { name: "Menú guía" }),
    row = () => menu.locator(".mg-rows [aria-current]").innerText(),
    part = () => p.locator(".mg").getAttribute("data-part"),
    press = async (...keys: string[]) => {
      for (const k of keys) await p.keyboard.press(k);
    },
    wear = (style: string) =>
      p.evaluate((s) => (localStorage["arcade-menu"] = s), style);
  // El eje de las filas y el de las secciones en cada uno.
  for (const [style, forth, over] of [
    ["spines", "ArrowDown", "ArrowRight"],
    ["ribbon", "ArrowRight", "ArrowDown"],
    ["service", "ArrowDown", "ArrowRight"],
  ]) {
    await p.goto(base);
    await wear(style);
    await p.goto(base + "#/arcade");
    await p.locator(".ma.vis").waitFor();
    await press("g");
    await p.locator(".mg." + style).waitFor();
    assert.equal(await part(), "game");
    // Hasta Sonido: sin juegos abiertos, la lista única se salta Recientes.
    while ((await part()) !== "sound") await press(over);
    const first = await row();
    // Un roce del ratón no le quita la selección al teclado ni al mando; moverlo de verdad, sí.
    const box = (await menu.locator(".mg-rows [aria-current]").boundingBox())!,
      [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await p.mouse.move(x, y);
    await press(forth);
    const second = await row();
    // La marca cambia en el acto, sin que la fila anterior siga encendida.
    assert.equal(
      await menu
        .locator(".mg-rows:not(.mg-foot)")
        .evaluate((e) => e.getAnimations({ subtree: true }).length),
      0,
    );
    assert.notEqual(second, first);
    await p.mouse.move(x + 1, y);
    await p.mouse.move(x + 2, y + 1);
    assert.equal(await row(), second);
    if (style !== "ribbon") {
      // La lista ha podido desplazarse: se apunta a donde está ahora esa fila.
      const now = (await menu
        .locator(".mg-rows > button", { hasText: first.split("\n")[0] })
        .first()
        .boundingBox())!;
      await p.mouse.move(x + 30, now.y + now.height / 2, { steps: 3 });
      assert.equal(await row(), first);
    }
    await p.mouse.move(2, 2);
    await press("e");
    assert.equal(await part(), "settings");
    // De una página se vuelve a la fila de la que se salió.
    while (!/Controles/.test(await row())) await press(forth);
    await press("Enter");
    await menu.getByRole("heading", { name: "Controles" }).waitFor();
    await press("Escape");
    assert.match(await row(), /Controles/);
    await press("g");
    await menu.waitFor({ state: "detached" });
  }
  // Abrir y cerrar sin respiro: ninguna pulsación se pierde.
  const lost = await p.evaluate(async () => {
    const open = () => !!document.querySelector(".mg");
    const until = (on: boolean) =>
      new Promise<boolean>((done) => {
        if (open() === on) return done(true);
        const t = setTimeout(() => (o.disconnect(), done(false)), 600),
          o = new MutationObserver(() => {
            if (open() !== on) return;
            clearTimeout(t);
            o.disconnect();
            done(true);
          });
        o.observe(document.body, { childList: true });
      });
    let n = 0;
    for (let i = 0; i < 30; i++) {
      dispatchEvent(new Event("megu-guide"));
      if (!(await until(i % 2 === 0))) n++;
    }
    return n;
  });
  assert.equal(lost, 0);
  // Se cambia sin cerrar el menú ni perder el sitio.
  await press("g");
  await menu.waitFor();
  while (!/Diseño/.test(await row())) await press("ArrowDown");
  for (const [style, name] of [
    ["panel", "Panel"],
    ["spines", "Lomos"],
    ["ribbon", "Cinta"],
    ["service", "Servicio"],
  ]) {
    await press("Enter");
    await p.locator(".mg." + style).waitFor();
    assert.match(await row(), new RegExp("Diseño del menú\\s*" + name));
  }
  assert.deepEqual(errors, []);
});
test("menú guía: el cursor no cambia de fila si llega el volumen", async (t) => {
  const { p, base, errors } = await open(t, 4371);
  const menu = p.getByRole("dialog", { name: "Menú guía" }),
    row = () => menu.locator(".mg-rows [aria-current]").innerText();
  let come = () => {};
  const wait = new Promise<void>((done) => (come = done));
  await p.route("**/volumen", async (r) => {
    await wait;
    await r.fulfill({ json: { level: 31, muted: false } });
  });
  await p.goto(base);
  await p.evaluate(() => (localStorage["arcade-menu"] = "service"));
  await p.goto(base + "#/arcade");
  await p.locator(".ma.vis").waitFor();
  await p.keyboard.press("g");
  await menu.waitFor();
  while (!/Diseño/.test(await row())) await p.keyboard.press("ArrowDown");
  assert.equal(await menu.getByText("Volumen del equipo").count(), 0);
  come();
  await menu.getByText("Volumen del equipo").waitFor();
  assert.match(await row(), /Diseño/);
  await p.keyboard.press("Enter");
  await p.locator(".mg.panel").waitFor();
  assert.deepEqual(errors, []);
});
test("menú guía: «Ahora» cabe entero y nada cruza la diagonal", async (t) => {
  const { p, base, errors } = await open(t, 4376);
  await p.addInitScript(() => {
    localStorage["arcade-boot"] = "none";
    localStorage["arcade-recent"] = JSON.stringify(
      ["snake", "tetris", "buscaminas", "ajedrez"].map((id, i) => ({
        id,
        at: Date.now() - i * 6e5,
      })),
    );
  });
  const menu = p.getByRole("dialog", { name: "Menú guía" });
  await p.goto(base + "#/arcade/snake");
  await phase(p, "title");
  await p.keyboard.press("Enter");
  await phase(p, "play");
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width, height });
    for (const style of ["panel", "spines", "ribbon", "service"]) {
      await p.evaluate((s) => (localStorage["arcade-menu"] = s), style);
      await p.keyboard.press("g");
      await menu.waitFor();
      await sleep(250);
      if (process.env.MEGU_FOTO)
        await p.screenshot({
          path: `${process.env.MEGU_FOTO}/w${width}-${style}.png`,
        });
      // Tres recientes como mucho, y sin el que está abierto.
      const brief = await menu.locator(".brief").allInnerTexts();
      assert.equal(brief.length, style === "service" ? 0 : 3);
      assert.ok(!brief.some((x) => /Snake/.test(x)));
      assert.match(await menu.locator(".mg-foot").innerText(), /Ir al anime/);
      if (style === "panel") {
        const over = await p.evaluate(() => {
          const section = document.querySelector(".mg section")!,
            box = section.getBoundingClientRect(),
            lean = innerHeight * 0.25,
            // El borde de la diagonal a esa altura.
            edge = (y: number) => box.right - lean * (y / innerHeight),
            red = parseFloat(getComputedStyle(section, "::before").width),
            band = (y: number) => red - lean * (y / innerHeight),
            bad: string[] = [];
          const words = (e: Element) => {
            const r = document.createRange();
            r.selectNodeContents(e);
            return r.getBoundingClientRect();
          };
          for (const e of section.querySelectorAll(".mg-rows > button")) {
            const r = e.getBoundingClientRect();
            if (r.right > edge(r.bottom) - 6)
              bad.push(`${e.textContent} ${r.right} ${edge(r.bottom)}`);
          }
          for (const e of section.querySelectorAll(
            ".mg-parts button span, .mg-parts kbd",
          )) {
            const r = words(e);
            if (r.right > band(r.bottom) - 14)
              bad.push(`${e.textContent} ${r.right} ${band(r.bottom)}`);
          }
          // La ayuda empieza donde el texto de las filas.
          const help = section
              .querySelector(".mg-keys kbd")!
              .getBoundingClientRect().left,
            text = words(section.querySelector(".mg-rows button span")!).left;
          if (Math.abs(help - text) > 2) bad.push(`ayuda ${help} ${text}`);
          return bad;
        });
        assert.deepEqual(over, [], `${width}x${height}`);
      }
      // Todas las filas se alcanzan, y la elegida siempre se ve entera.
      const many = await menu.locator(".mg-rows > button").count(),
        forth = style === "ribbon" ? "ArrowRight" : "ArrowDown";
      for (let i = 0; i < many; i++) {
        const ok = await p.evaluate(() => {
          const e = document.querySelector(".mg-rows [aria-current]")!,
            r = e.getBoundingClientRect(),
            b = e.parentElement!.getBoundingClientRect();
          return r.top >= b.top - 1 && r.bottom <= b.bottom + 1;
        });
        assert.ok(ok, `${width} ${style} fila ${i}`);
        await p.keyboard.press(forth);
      }
      await p.keyboard.press("g");
      await menu.waitFor({ state: "detached" });
    }
  }
  assert.deepEqual(errors, []);
});
test("menú guía: cambio en caliente, ida y vuelta", async (t) => {
  const { p, base, errors } = await open(t, 4377);
  const menu = p.getByRole("dialog", { name: "Menú guía" }),
    half = (id: string) =>
      p.evaluate(
        (id) => JSON.parse(localStorage["arcade-half-" + id] || "null"),
        id,
      ),
    swap = async (to: RegExp) => {
      await p.keyboard.press("g");
      await menu.getByRole("button", { name: "Recientes" }).click();
      await menu.getByRole("button", { name: to }).click();
      await p.locator(".mg-swap").waitFor();
      await p.locator(".mg-swap").waitFor({ state: "detached" });
    };
  await p.goto(base + "#/arcade/tetris");
  await phase(p, "title");
  await p.keyboard.press("Enter");
  await phase(p, "play");
  await p.goto(base + "#/arcade/snake");
  await p.locator("main.snake").waitFor();
  await p.keyboard.press("Enter");
  await phase(p, "play");
  await sleep(300);
  await swap(/^Tetris/);
  await p.locator("main.tetris").waitFor();
  await phase(p, "play");
  // Uno solo montado, y el que se fue conserva su sitio y una imagen del momento.
  assert.equal(await p.locator("main.room").count(), 1);
  const left = await half("snake");
  assert.ok(left.game.body.length >= 3);
  assert.match(
    await p.evaluate(() => localStorage["arcade-moment-snake"]),
    /^data:image\//,
  );
  await swap(/^Snake A medias/);
  const piece = (await half("tetris")).one.piece;
  await phase(p, "play");
  assert.deepEqual((await half("snake")).game.body, left.game.body);
  await swap(/^Tetris A medias/);
  await phase(p, "play");
  assert.deepEqual((await half("tetris")).one.piece, piece);
  // Si no se puede guardar, avisa y el juego sigue ahí.
  await p.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("lleno");
    };
  });
  await p.keyboard.press("g");
  await menu.getByRole("button", { name: "Recientes" }).click();
  await menu.getByRole("button", { name: /^Snake/ }).click();
  await menu.getByText("No se pudo guardar").waitFor();
  await p.locator("main.tetris").waitFor();
  assert.deepEqual(errors, []);
});
test("arranques: se eligen, se saltan y dejan el logo en su sitio", async (t) => {
  const { p, base, errors } = await open(t, 4417),
    intro = p.locator(".ma-intro"),
    set = (boot: string, span: string) =>
      p.evaluate(
        ([boot, span]) => {
          localStorage["arcade-boot"] = boot;
          localStorage["arcade-boot-span"] = span;
        },
        [boot, span],
      ),
    enter = async () => {
      await p.goto(base + "#/");
      await p.locator("header").waitFor();
      await p.getByRole("button", { name: "Arcade" }).first().click();
    };
  await p.goto(base);
  for (const which of Object.keys(scenes)) {
    // Entera dura ocho segundos o menos, y la corta unos tres.
    const { short, end } = scenes[which].times;
    assert.ok(end <= 8 && end - short >= 2.5 && end - short <= 3.6, which);
    await set(which, "full");
    await enter();
    await intro.waitFor();
    await sleep(500);
    await p.keyboard.press("Enter");
    await intro.waitFor({ state: "detached", timeout: 2500 });
    await p.locator(".ma.vis .ma-logo").waitFor();
    // La tecla que la salta no abre el juego que hay detrás.
    assert.match(p.url(), /#\/arcade$/);
  }
  await set("canal", "short");
  await enter();
  await intro.waitFor();
  await intro.waitFor({ state: "detached", timeout: 5000 });
  // «Ninguno» va directo al estante.
  await set("none", "daily");
  await enter();
  await p.locator(".ma.vis").waitFor();
  assert.equal(
    await p.locator("body > div[aria-hidden=true] > canvas").count(),
    0,
  );
  // Desde Ajustes se cambia y se ve antes de elegir.
  const menu = p.getByRole("dialog", { name: "Menú guía" });
  await p.keyboard.press("g");
  await menu.getByRole("button", { name: "Ajustes" }).click();
  await menu.getByRole("button", { name: /^Arranque/ }).click();
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  assert.equal(await p.evaluate(() => localStorage["arcade-boot"]), "canal");
  await menu.getByRole("button", { name: "Ver ahora" }).click();
  await intro.waitFor();
  await sleep(400);
  await p.keyboard.press(" ");
  await intro.waitFor({ state: "detached", timeout: 2500 });
  await menu.waitFor();
  assert.deepEqual(errors, []);
});
test("volumen del equipo: valores válidos y solo desde Megu", async (t) => {
  const { p, base, tmp, errors } = await open(t, 4376),
    url = base + "volumen",
    json = { "content-type": "application/json" },
    ask = (body: unknown, headers = {}) =>
      fetch(url, {
        method: "POST",
        headers: { ...json, ...headers },
        body: JSON.stringify(body),
      }),
    speaker = () => readFileSync(tmp + "/altavoz", "utf8");
  assert.deepEqual(await (await fetch(url)).json(), {
    level: 31,
    muted: false,
  });
  assert.deepEqual(await (await ask({ level: 45, muted: true })).json(), {
    level: 45,
    muted: true,
  });
  assert.equal(speaker(), "0.45 1");
  // Solo un número de 0 a 100 y el silencio.
  for (const bad of [
    { level: 101 },
    { level: -1 },
    { level: 20.5 },
    { level: "50; touch /tmp/x" },
    { level: null },
    { muted: "1" },
    { level: 20, sink: "otro" },
    {},
  ])
    assert.equal((await ask(bad)).status, 400, JSON.stringify(bad));
  assert.equal(
    (await ask({ level: 20 }, { origin: "http://malo.example" })).status,
    403,
  );
  assert.equal(
    (await fetch(url, { method: "POST", body: '{"level":20}' })).status,
    403,
    "un formulario de otra página no pasa",
  );
  assert.equal(
    (await fetch(url.replace("127.0.0.1", "localhost")).catch(() => undefined))
      ?.status ?? 403,
    403,
  );
  assert.equal(speaker(), "0.45 1");
  // El menú guía lee el valor real, y subirlo quita el silencio.
  const menu = p.getByRole("dialog", { name: "Menú guía" });
  await p.goto(base + "#/arcade");
  await p.locator(".ma.vis").waitFor();
  await p.keyboard.press("g");
  await menu.waitFor();
  await p.keyboard.press("e");
  await p.keyboard.press("e");
  await menu.getByRole("button", { name: /Volumen del equipo ?45/ }).waitFor();
  await p.keyboard.press("Enter");
  await p.keyboard.press("ArrowRight");
  for (let i = 0; i < 40 && speaker() !== "0.50 0"; i++) await sleep(50);
  assert.equal(speaker(), "0.50 0");
  // Sin nada que sepa cambiarlo, ese control no está.
  await p.keyboard.press("g");
  await menu.waitFor({ state: "detached" });
  writeFileSync(tmp + "/altavoz", "roto");
  await p.keyboard.press("g");
  await menu.waitFor();
  await p.keyboard.press("e");
  await p.keyboard.press("e");
  await menu.getByRole("button", { name: "Volumen de Megu" }).waitFor();
  await sleep(600);
  assert.equal(await menu.getByText("equipo").count(), 0);
  assert.deepEqual(errors, []);
});
test("consolas en el navegador: agregar, elegir, quitar y partidas", async (t) => {
  const { p, base, tmp, errors } = await open(t, 4378);
  await p.addInitScript(fakePads);
  const put = (path: string, body: Buffer, headers = {}) =>
    fetch(base + path, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream", ...headers },
      body: new Uint8Array(body),
    });
  const list = async () =>
    ((await (await fetch(base + "roms")).json()) as any[]).map((r) => r.file);
  assert.equal((await put("roms/..%2Fx.gba", Buffer.from("x"))).status, 400);
  assert.equal((await put("roms/x.exe", Buffer.from("x"))).status, 400);
  assert.equal((await put("roms/x.gba", Buffer.alloc(0))).status, 400);
  assert.equal((await put("roms/x.zip", Buffer.from("x"))).status, 400);
  // Otra página no puede escribir aquí.
  assert.equal(
    (await put("roms/x.gba", Buffer.from("x"), { origin: "http://otra" }))
      .status,
    403,
  );
  assert.equal((await fetch(base + "motor/otro")).status, 400);
  assert.deepEqual(await list(), []);
  // Un cartucho comprimido se guarda suelto; uno de Neo Geo, tal cual.
  await put("roms/copia.zip", zip("Prueba (USA).gb", Buffer.from("rom")));
  await put("roms/KOF98.zip", zip("242-p1.p1", Buffer.from("rom")));
  assert.deepEqual(await list(), ["kof98.zip", "Prueba (USA).gb"]);
  // Cada consola tiene su carpeta. Lo copiado a mano, suelto o en ZIP, también aparece.
  const mine = tmp + "/roms/";
  assert.ok(existsSync(mine + "neogeo/kof98.zip"));
  assert.ok(existsSync(mine + "gba/Prueba (USA).gb"));
  writeFileSync(mine + "gba/mano.zip", zip("dentro.gba", Buffer.from("hola")));
  writeFileSync(mine + "neogeo/NEOGEO.zip", zip("sp-s2.sp1", Buffer.from("x")));
  writeFileSync(mine + "suelto.sfc", "rom");
  utimesSync(mine + "suelto.sfc", 1, 1);
  const roms = ((await (await fetch(base + "roms")).json()) as any[]).map((r) =>
    [r.system, r.file, r.as].join(" "),
  );
  assert.deepEqual(roms, [
    "neo kof98.zip kof98.zip",
    "advance mano.zip dentro.gba",
    "neo NEOGEO.zip neogeo.zip",
    "advance Prueba (USA).gb Prueba (USA).gb",
    "super suelto.sfc suelto.sfc",
  ]);
  assert.ok(existsSync(mine + "snes/suelto.sfc"));
  assert.equal(
    await (await fetch(base + "roms/advance/mano.zip")).text(),
    "hola",
  );
  assert.equal((await fetch(base + "roms/otra/x.gba")).status, 400);
  for (const f of ["gba/mano.zip", "neogeo/NEOGEO.zip", "snes/suelto.sfc"])
    rmSync(mine + f);
  // Las partidas van y vuelven byte a byte.
  const save = Buffer.from([0, 255, 7]),
    at = "partidas/advance/" + encodeURIComponent("Prueba (USA).gb") + "/";
  assert.equal((await fetch(base + at + "srm")).status, 204);
  assert.equal((await put(at + "srm", save)).status, 200);
  assert.equal((await put(at + "otra", save)).status, 400);
  assert.deepEqual(
    Buffer.from(await (await fetch(base + at + "srm")).arrayBuffer()),
    save,
  );
  // Solo el marco del emulador se puede meter dentro de Megu.
  const policy = async (path: string) =>
    (await fetch(base + path)).headers.get("content-security-policy")!;
  assert.match(await policy("emu.html"), /frame-ancestors 'self'/);
  assert.match(await policy(""), /frame-ancestors 'none'/);

  // Con alguien siempre a la escucha, y desde antes de pulsar nada, Playwright no deja de
  // interceptar la ventana de archivos.
  p.on("filechooser", () => {});
  await p.goto(base + "#/arcade/advance");
  const at2 = (name: string) => p.getByRole("button", { name, exact: true }),
    now = p.locator(".ma.vis .here .now");
  const is = (name: string) =>
    wait(async () => (await now.getAttribute("aria-label")) === name);
  await is("Prueba");
  const files = async (key: string) => {
    const [chooser] = await Promise.all([
      p.waitForEvent("filechooser"),
      p.keyboard.press(key),
    ]);
    return chooser;
  };
  const chooser = await files("y");
  await chooser.setFiles({
    name: "Otro juego.gba",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("rom"),
  });
  // Izquierda y derecha cambian de juego; al volver a la consola sigue el último.
  await at2("Otro juego").waitFor();
  await is("Prueba");
  await p.keyboard.press("ArrowLeft");
  await is("Otro juego");
  // La fila no se acaba: por el mismo lado se vuelve al primero, y siempre hay vecinos.
  await p.keyboard.press("ArrowLeft");
  await is("Prueba");
  await p.keyboard.press("ArrowLeft");
  await is("Otro juego");
  assert.ok((await p.locator(".here .ma-tile").count()) >= 3);
  // LT y RT, o Re Pág y Av Pág, avanzan de cinco en cinco y también dan la vuelta.
  for (const n of [1, 2, 3, 4, 5])
    await put(`roms/a${n}.gba`, Buffer.from("rom"));
  await p.reload();
  await is("Otro juego");
  const hold = (button: number, on: boolean) =>
    p.evaluate(([b, on]) => (window as any).hold(0, [b], on), [
      button,
      on,
    ] as const);
  // Mantenido, avanza una sola vez.
  const trigger = async (button: number, name: string) => {
    await hold(button, true);
    await is(name);
    await sleep(80);
    await hold(button, false);
    await sleep(80);
    await is(name);
  };
  await p.evaluate(() => (window as any).plug(0));
  await trigger(7, "a4");
  await trigger(6, "Otro juego");
  await trigger(6, "a1");
  await p.keyboard.press("PageDown");
  await is("Otro juego");
  await p.keyboard.press("PageUp");
  await is("a1");
  await p.keyboard.press("PageDown");
  await p.evaluate(() => (window as any).unplug(0));
  for (const n of [1, 2, 3, 4, 5]) rmSync(mine + `gba/a${n}.gba`);
  await p.reload();
  await is("Otro juego");
  await p.keyboard.press("ArrowDown");
  await p.locator(".ma[data-scene=super]").waitFor();
  await p.keyboard.press("ArrowUp");
  await is("Otro juego");
  await p.reload();
  await is("Otro juego");
  // Las opciones se recorren con teclado y se queda con lo que hay debajo quieto.
  await p.keyboard.press("x");
  const sheet = p.getByRole("dialog", { name: "Opciones" });
  await sheet.waitFor();
  await (await files("Enter")).setFiles("tests/portada.png");
  await sheet.getByRole("button", { name: "Quitar mi portada" }).waitFor();
  await p.locator(".here .now img").waitFor({ state: "attached" });
  await sheet.getByRole("button", { name: "Quitar juego" }).click();
  await sheet.getByRole("button", { name: "Quitar", exact: true }).click();
  await sheet.waitFor({ state: "detached" });
  await is("Prueba");
  assert.deepEqual(await list(), ["kof98.zip", "Prueba (USA).gb"]);
  await p.goto(base + "#/arcade/neo");
  await p.locator(".ma[data-scene=neo]").waitFor();
  await is("The King of Fighters '98");
  await p.keyboard.press("x");
  await sheet.getByText("Falta neogeo.zip").waitFor();
  await p.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  // Una dirección a un juego que ya no está lo dice y vuelve al estante.
  await p.goto(base + "#/arcade/neo/no-existe.zip");
  await phase(p, "fail");
  await sleep(1200);
  await p.keyboard.press("Enter");
  await p.locator(".ma.vis[data-scene=neo]").waitFor();
  assert.deepEqual(errors, []);
});

test("arcade: volver cancela la entrada mientras se carga el ajedrez", async (t) => {
  const { p, base, errors } = await open(t, 4431);
  let requested!: () => void;
  let release!: () => void;
  const loading = new Promise<void>((resolve) => {
    requested = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await p.route("**/assets/play-chess-*.js", async (route) => {
    requested();
    await gate;
    await route.continue();
  });
  try {
    await p.goto(base + "#/arcade");
    await p.locator(".ma.vis").waitFor();
    await p.locator(".ma-intro").waitFor({ state: "detached" });
    await p.evaluate(() => {
      location.hash = "#/arcade/ajedrez";
    });
    await Promise.race([
      loading,
      sleep(5000).then(() => assert.fail("No se pidió el módulo de ajedrez")),
    ]);
    await p.locator(".room").waitFor();
    await p.goBack();
    await p.locator(".room").waitFor({ state: "detached", timeout: 2000 });
    await p.locator(".ma.vis").waitFor();
    assert.match(p.url(), /#\/arcade$/);
  } finally {
    release();
  }
  assert.equal(await p.locator(".room").count(), 0);
  assert.deepEqual(errors, []);
});

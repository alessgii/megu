// Tetris como el de Game Boy (modo A): 10×18, sin sombra, sin guardar y sin segundas oportunidades.
// Velocidades, esperas, puntos y sorteo según la documentación de Hard Drop Wiki.
import type { Kind } from "./tetris.ts";
export const W = 10,
  H = 18,
  FPS = 59.73;
// Fotogramas por fila en cada nivel.
export const speeds = [
  53, 49, 45, 41, 37, 33, 28, 22, 17, 11, 10, 9, 8, 7, 6, 6, 5, 5, 4, 4, 3,
];
const DELAY = 23,
  REPEAT = 9,
  SOFT = 3,
  ENTRY = 2,
  CLEAR = 93;
// El orden importa: el sorteo compara estos números bit a bit.
const order: Kind[] = ["L", "J", "I", "O", "Z", "S", "T"];
type Point = [number, number];
const flat = (rows: string[]): Point[] =>
  rows.flatMap((r, y) =>
    [...r].flatMap((c, x) => (c === "#" ? [[x, y] as Point] : [])),
  );
// Giros de Nintendo «a la izquierda», cada uno girando a la derecha desde el anterior.
const shapes: Record<Kind, Point[][]> = {
  T: [
    ["...", "###", ".#."],
    [".#.", "##.", ".#."],
    [".#.", "###", "..."],
    [".#.", ".##", ".#."],
  ].map(flat),
  J: [
    ["...", "###", "..#"],
    [".#.", ".#.", "##."],
    ["#..", "###", "..."],
    [".##", ".#.", ".#."],
  ].map(flat),
  L: [
    ["...", "###", "#.."],
    ["##.", ".#.", ".#."],
    ["..#", "###", "..."],
    [".#.", ".#.", ".##"],
  ].map(flat),
  S: [
    ["...", ".##", "##."],
    ["#..", "##.", ".#."],
  ].map(flat),
  Z: [
    ["...", "##.", ".##"],
    [".#.", "##.", "#.."],
  ].map(flat),
  I: [
    ["....", "....", "####", "...."],
    [".#..", ".#..", ".#..", ".#.."],
  ].map(flat),
  O: [flat(["....", ".##.", ".##."])],
};
export type Piece = { kind: Kind; turn: number; x: number; y: number };
export type Classic = {
  rows: (Kind | "")[][];
  piece?: Piece;
  next: Kind;
  last: Kind;
  score: number;
  lines: number;
  start: number;
  level: number;
  // Fotogramas que faltan para la pieza siguiente y filas que se están borrando.
  wait: number;
  clearing: number[];
  fall: number;
  shift: number;
  way: number;
  // Filas bajadas seguidas con el botón, y si hay que soltarlo antes de seguir.
  soft: number;
  tired: boolean;
  over: boolean;
  random: () => number;
};
export type Pad = { left?: boolean; right?: boolean; down?: boolean };
export type Beat = "move" | "lock" | "clear" | "tetris" | "level" | "over";
const any = (g: Pick<Classic, "random">) => Math.floor(g.random() * 7);
// Intentaba evitar repeticiones, pero por un descuido castiga sobre todo a la L.
export function draw(
  locking: Kind,
  preview: Kind,
  g: Pick<Classic, "random">,
): Kind {
  const a = order.indexOf(locking),
    b = order.indexOf(preview);
  let pick = any(g);
  for (let tries = 0; tries < 2 && (a | b | pick) === a; tries++) pick = any(g);
  return order[pick];
}
const spawn = (kind: Kind): Piece => ({
  kind,
  turn: 0,
  x: 3,
  y: kind === "I" ? -1 : 0,
});
export function begin(start = 0, random: () => number = Math.random): Classic {
  const g = { random },
    first = order[any(g)],
    next = draw(first, first, g);
  return {
    rows: Array.from({ length: H }, () => Array<Kind | "">(W).fill("")),
    piece: spawn(first),
    next,
    last: first,
    score: 0,
    lines: 0,
    start,
    level: start,
    wait: 0,
    clearing: [],
    fall: 0,
    shift: 0,
    way: 0,
    soft: 0,
    tired: false,
    over: false,
    random,
  };
}
export const cells = (p: Piece): Point[] =>
  shapes[p.kind][p.turn].map(([x, y]) => [x + p.x, y + p.y]);
const fits = (g: Classic, p: Piece) =>
  cells(p).every(
    ([x, y]) => x >= 0 && x < W && y < H && (y < 0 || !g.rows[y][x]),
  );
function attempt(g: Classic, change: Partial<Piece>) {
  if (!g.piece || g.over) return false;
  const p = { ...g.piece, ...change };
  if (!fits(g, p)) return false;
  g.piece = p;
  return true;
}
// Al pulsar se mueve ya; si se mantiene, `tick` repite.
export function push(g: Classic, way: -1 | 1) {
  g.way = way;
  g.shift = 0;
  return !!g.piece && attempt(g, { x: g.piece.x + way });
}
// Sin empujones: si no cabe, no gira.
export function rotate(g: Classic, by: 1 | -1) {
  if (!g.piece) return false;
  const turns = shapes[g.piece.kind].length;
  return turns > 1 && attempt(g, { turn: (g.piece.turn + by + turns) % turns });
}
function settle(g: Classic): Beat[] {
  const p = g.piece!;
  for (const [x, y] of cells(p)) if (y >= 0) g.rows[y][x] = p.kind;
  g.score = Math.min(999999, g.score + g.soft);
  g.soft = 0;
  g.tired = true;
  g.last = p.kind;
  g.piece = undefined;
  g.clearing = g.rows.flatMap((r, y) => (r.every(Boolean) ? [y] : []));
  g.wait = g.clearing.length ? CLEAR : ENTRY;
  return g.clearing.length
    ? ["lock", g.clearing.length === 4 ? "tetris" : "clear"]
    : ["lock"];
}
function follow(g: Classic): Beat[] {
  const beats: Beat[] = [],
    n = g.clearing.length;
  if (n) {
    g.rows = g.rows.filter((_, y) => !g.clearing.includes(y));
    while (g.rows.length < H) g.rows.unshift(Array<Kind | "">(W).fill(""));
    g.clearing = [];
    g.score = Math.min(
      999999,
      g.score + [0, 40, 100, 300, 1200][n] * (g.level + 1),
    );
    g.lines += n;
    // El primer ascenso llega a las (inicio + 1) × 10 líneas; después, cada diez.
    const level = Math.max(g.start, Math.min(20, Math.floor(g.lines / 10)));
    if (level > g.level) {
      g.level = level;
      beats.push("level");
    }
  }
  g.piece = spawn(g.next);
  g.next = draw(g.last, g.piece.kind, g);
  g.fall = 0;
  if (!fits(g, g.piece)) {
    g.over = true;
    beats.push("over");
  }
  return beats;
}
// Un fotograma de la consola.
export function tick(g: Classic, pad: Pad): Beat[] {
  if (g.over) return [];
  if (!pad.down) {
    g.tired = false;
    g.soft = 0;
  }
  if (g.wait) return --g.wait ? [] : follow(g);
  const beats: Beat[] = [],
    held = g.way < 0 ? pad.left : g.way > 0 ? pad.right : false;
  if (!held) {
    g.shift = 0;
    g.way = pad.left ? -1 : pad.right ? 1 : 0;
  } else if (++g.shift >= DELAY) {
    g.shift = DELAY - REPEAT;
    if (attempt(g, { x: g.piece!.x + g.way })) beats.push("move");
  }
  const soft = !!pad.down && !g.tired,
    each = soft ? Math.min(SOFT, speeds[g.level]) : speeds[g.level];
  // Sin margen al tocar fondo: se fija cuando le tocaría bajar otra vez.
  if (++g.fall >= each) {
    g.fall = 0;
    if (attempt(g, { y: g.piece!.y + 1 })) {
      if (soft) g.soft++;
    } else beats.push(...settle(g));
  }
  return beats;
}
// Desde 100.000 puntos despega un cohete; cuanto mejor la partida, más grande.
export const rocket = (score: number) =>
  score >= 200000 ? 3 : score >= 150000 ? 2 : score >= 100000 ? 1 : 0;

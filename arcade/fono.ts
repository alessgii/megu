// Lo que se ve en la pantalla del Megu Fono. Una sola tinta y casillas de 6 píxeles.
import { box, plate, text, type C, type Spot } from "./lcd";
import { ways, type Cell, type Snake } from "./snake";

export const U = 6;
export const size = (cols: number, rows: number): [number, number] => [
  cols * U + 5,
  rows * U + 15,
];
const draw = (c: C, x: number, y: number, art: string[]) =>
  art.forEach((row, b) =>
    [...row].forEach((k, a) => k === "#" && box(c, x + a, y + b, 1, 1, 3)),
  );
const bite = ["..#..", ".###.", "##.##", ".###.", "..#.."];
const bugs = [
  ["#...#", ".###.", "##.##", ".###.", "#...#"],
  [".#.#.", "#####", ".#.#.", "#####", ".#.#."],
];
export function food(c: C, x: number, y: number) {
  draw(c, x, y, bite);
}
// Cabeza con ojo hacia donde mira y cuerpo de cuadros sueltos.
export function body(
  c: C,
  cells: Cell[],
  way: Snake["way"],
  at: (p: Cell) => [number, number],
  fat: (p: Cell) => boolean = () => false,
  edge = [-99, -99, 999, 999],
) {
  cells.forEach((p, i) => {
    const [x, y] = at(p);
    // Lo comido abulta por los costados libres, sin pegarse al resto ni a la pared.
    if (fat(p) && i)
      for (const d of Object.values(ways)) {
        const next = [cells[i - 1], cells[i + 1]].some(
            (n) => n && n.x === p.x + d.x && n.y === p.y + d.y,
          ),
          bx = d.x ? x + 2 + d.x * 3 : x + 1,
          by = d.y ? y + 2 + d.y * 3 : y + 1;
        if (
          !next &&
          bx >= edge[0] &&
          by >= edge[1] &&
          bx < edge[2] &&
          by < edge[3]
        )
          box(c, bx, by, d.x ? 1 : 3, d.y ? 1 : 3, 3);
      }
    box(c, x, y, 5, 5, 3);
    if (i) return;
    const d = ways[way];
    // Cuello: la cabeza va unida al cuerpo.
    box(c, x - d.x * 1, y - d.y * 1, 5, 5, 3);
    const ex = x + 2 + d.x,
      ey = y + 2 + d.y;
    box(c, ex + d.y, ey + d.x, 1, 1, 0);
    box(c, ex - d.y, ey - d.x, 1, 1, 0);
  });
}
// Una serpiente que se pasea por el menú.
function parade(c: C, w: number, y: number, step: number) {
  const span = Math.floor(w / U) + 12,
    lead = step % span,
    cells = Array.from({ length: 9 }, (_, i) => ({
      x: lead - i,
      y: [0, 0, 0, -1, -1, 0, 0, 0, 0][(((lead - i) % 9) + 9) % 9],
    }));
  const line: Cell[] = [];
  cells.forEach((p, i) => {
    const old = cells[i - 1];
    // Las esquinas también se dibujan.
    if (old && old.y !== p.y) line.push({ x: old.x, y: p.y });
    line.push(p);
  });
  body(c, line, "right", (p) => [p.x * U + 3, y + p.y * U]);
}
export function title(
  c: C,
  [w, h]: [number, number],
  g: {
    rows: [string, string][];
    cursor: number;
    record: number;
    blink: boolean;
    step: number;
  },
): Spot[] {
  const mid = w / 2,
    tall = w < 120,
    big = tall ? 16 : 24,
    found: Spot[] = [];
  box(c, 0, 0, w, h, 0);
  text(c, "SNAKE", mid + 1, 4 + (tall ? 5 : 0), "center", 3, big);
  parade(c, w, tall ? 39 : 38, g.step);
  g.rows.forEach(([id, label], i) => {
    const y = (tall ? 56 : 49) + i * (tall ? 13 : 11),
      on = i === g.cursor,
      wide = Math.min(w - 4, 112);
    box(c, mid - wide / 2, y - 1, wide, 10, on ? 3 : 0);
    text(c, label, mid, y, "center", on ? 0 : 3);
    if (on && id !== "options") {
      text(c, "<", mid - wide / 2 + 1, y, "left", 0);
      text(c, ">", mid + wide / 2, y, "right", 0);
    }
    found.push({ id, box: [mid - wide / 2, y - 1, wide, 10] });
  });
  const low = h - 11;
  if (tall) text(c, "RECORD " + g.record, mid, low - 13, "center");
  if (g.blink || !tall)
    text(
      c,
      tall ? "PULSA 5" : g.blink ? "PULSA 5" : "RECORD " + g.record,
      mid,
      low,
      "center",
    );
  found.push({ id: "start", box: [mid - 40, low - 3, 80, 13] });
  return found;
}
const pad = (n: number) => String(n).padStart(4, "0");
export function field(
  c: C,
  [w, h]: [number, number],
  s: Snake,
  o: { shown: boolean; record: number; fat: Set<string>; beat: boolean },
) {
  box(c, 0, 0, w, h, 0);
  text(c, pad(s.score), 2, 2);
  if (s.bonus) {
    draw(c, w - 26, 3, bugs[o.beat ? 0 : 1]);
    text(c, String(s.bonus.left).padStart(2, "0"), w - 2, 2, "right");
  } else if (w > 120) text(c, "RECORD " + pad(o.record), w - 2, 2, "right");
  else {
    // En vertical no cabe la palabra: una corona.
    draw(c, w - 43, 3, ["#.#.#", "#####", "#####", ".....", "#####"]);
    text(c, pad(o.record), w - 2, 2, "right");
  }
  const x = 1,
    y = 11,
    a = s.w * U + 3,
    b = s.h * U + 3;
  if (s.walls) {
    box(c, x, y, a, 1, 3);
    box(c, x, y + b - 1, a, 1, 3);
    box(c, x, y, 1, b, 3);
    box(c, x + a - 1, y, 1, b, 3);
  } else {
    // Bordes que se cruzan: línea de puntos.
    for (let i = 0; i < a; i += 6) {
      box(c, x + i, y, 2, 1, 3);
      box(c, x + i, y + b - 1, 2, 1, 3);
    }
    for (let i = 0; i < b; i += 6) {
      box(c, x, y + i, 1, 2, 3);
      box(c, x + a - 1, y + i, 1, 2, 3);
    }
  }
  const at = (p: Cell): [number, number] => [3 + p.x * U, 13 + p.y * U];
  food(c, ...at(s.food));
  if (s.bonus) draw(c, ...at(s.bonus), bugs[o.beat ? 0 : 1]);
  if (o.shown)
    body(c, s.body, s.way, at, (p) => o.fat.has(p.x + "," + p.y), [
      3,
      13,
      a - 1,
      y + b - 2,
    ]);
}

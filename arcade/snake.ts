// Reglas de Snake, sin pantalla ni reloj.
export type Cell = { x: number; y: number };
export type Way = "up" | "down" | "left" | "right";
export const ways: Record<Way, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
export const paces = {
  calm: { name: "Tranquilo", start: 175, end: 110 },
  normal: { name: "Normal", start: 130, end: 72 },
  fast: { name: "Veloz", start: 92, end: 50 },
};
export type Pace = keyof typeof paces;
export type Snake = {
  w: number;
  h: number;
  walls: boolean;
  body: Cell[];
  // Casilla que dejó la cola en el último paso, para animar el avance.
  tail: Cell;
  way: Way;
  // Hasta dos giros pendientes: un quiebro rápido no se pierde.
  turns: Way[];
  food: Cell;
  bonus?: Cell & { left: number };
  score: number;
  eaten: number;
  growing: number;
  over: "" | "dead" | "won";
  ate: "" | "food" | "bonus";
};
type Random = () => number;
const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;
export function vacant(s: Snake, random: Random): Cell | undefined {
  const free: Cell[] = [];
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const c = { x, y };
      if (
        !s.body.some((b) => same(b, c)) &&
        !same(s.food, c) &&
        !(s.bonus && same(s.bonus, c))
      )
        free.push(c);
    }
  return free[Math.floor(random() * free.length)];
}
export function begin(
  w: number,
  h: number,
  walls: boolean,
  random: Random = Math.random,
): Snake {
  const y = Math.floor(h / 2),
    x = Math.floor(w / 3);
  const s: Snake = {
    w,
    h,
    walls,
    body: [0, 1, 2, 3].map((n) => ({ x: x - n, y })),
    tail: { x: x - 4, y },
    way: "right",
    turns: [],
    food: { x: -1, y: -1 },
    score: 0,
    eaten: 0,
    growing: 0,
    over: "",
    ate: "",
  };
  s.food = vacant(s, random)!;
  return s;
}
export function turn(s: Snake, way: Way) {
  const last = s.turns.at(-1) || s.way,
    a = ways[last],
    b = ways[way];
  // Ni repetir ni dar media vuelta sobre sí misma.
  if (s.turns.length > 1 || (a.x === b.x) === (a.y !== b.y)) return;
  s.turns.push(way);
}
export function step(s: Snake, random: Random = Math.random) {
  if (s.over) return;
  s.way = s.turns.shift() || s.way;
  s.ate = "";
  const d = ways[s.way],
    head = { x: s.body[0].x + d.x, y: s.body[0].y + d.y };
  if (s.walls) {
    if (head.x < 0 || head.y < 0 || head.x >= s.w || head.y >= s.h) {
      s.over = "dead";
      return;
    }
  } else {
    head.x = (head.x + s.w) % s.w;
    head.y = (head.y + s.h) % s.h;
  }
  // La cola se aparta en este mismo paso, salvo si está creciendo.
  const rest = s.growing ? s.body : s.body.slice(0, -1);
  if (rest.some((b) => same(b, head))) {
    s.over = "dead";
    return;
  }
  s.tail = s.body.at(-1)!;
  s.body = [head, ...rest];
  if (s.growing) s.growing--;
  if (s.bonus && --s.bonus.left <= 0) s.bonus = undefined;
  if (s.bonus && same(s.bonus, head)) {
    s.score += 50;
    s.growing += 1;
    s.bonus = undefined;
    s.ate = "bonus";
  }
  if (same(s.food, head)) {
    s.score += 10;
    s.eaten++;
    s.growing += 1;
    s.ate = "food";
    const next = vacant(s, random);
    if (!next) {
      s.over = "won";
      return;
    }
    s.food = next;
    // Cada cinco, una pieza dorada que dura poco.
    if (s.eaten % 5 === 0) {
      const at = vacant(s, random);
      if (at) s.bonus = { ...at, left: s.w + s.h };
    }
  }
}
export const delay = (s: Snake, pace: Pace) => {
  const { start, end } = paces[pace];
  return Math.max(end, start - s.eaten * ((start - end) / 40));
};
// Conduce sola la demostración de la portada.
export function autopilot(s: Snake) {
  const [head] = s.body,
    key = (c: Cell) => c.x + "," + c.y,
    walls = new Set(s.body.slice(0, -1).map(key));
  const open = (c: Cell) =>
    c.x >= 0 && c.y >= 0 && c.x < s.w && c.y < s.h && !walls.has(key(c));
  const from = new Map<string, Way>([[key(head), s.way]]);
  const line: { c: Cell; first?: Way }[] = [{ c: head }];
  let escape: Way | undefined;
  for (let at = line.shift(); at; at = line.shift()) {
    if (same(at.c, s.food) && at.first) return at.first;
    for (const way of Object.keys(ways) as Way[]) {
      const c = { x: at.c.x + ways[way].x, y: at.c.y + ways[way].y };
      if (!open(c) || from.has(key(c))) continue;
      from.set(key(c), way);
      line.push({ c, first: at.first || way });
      escape = at.first || way;
    }
  }
  return escape;
}

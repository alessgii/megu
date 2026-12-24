// Reglas de Tetris: bolsa de siete, giros SRS, pieza guardada y puntuación habitual.
export type Kind = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
export const kinds: Kind[] = ["I", "O", "T", "S", "Z", "J", "L"];
export const W = 10,
  H = 20,
  // Dos filas ocultas por encima, donde aparecen las piezas.
  TOP = 2;
type Point = [number, number];
const shapes: Record<Kind, { size: number; cells: Point[] }> = {
  I: {
    size: 4,
    cells: [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
  },
  O: {
    size: 2,
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
  },
  T: {
    size: 3,
    cells: [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  },
  S: {
    size: 3,
    cells: [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
    ],
  },
  Z: {
    size: 3,
    cells: [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  },
  J: {
    size: 3,
    cells: [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  },
  L: {
    size: 3,
    cells: [
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  },
};
export function cells(kind: Kind, turn = 0): Point[] {
  const { size, cells } = shapes[kind];
  return cells.map(([x, y]) => {
    for (let i = 0; i < turn; i++) [x, y] = [size - 1 - y, x];
    return [x, y];
  });
}
// Desplazamientos SRS; aquí «y» crece hacia abajo.
const kicks: Record<string, Point[]> = {
  "01": [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
  "10": [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ],
  "12": [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ],
  "21": [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
  "23": [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
  "32": [
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ],
  "30": [
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ],
  "03": [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
};
const long: Record<string, Point[]> = {
  "01": [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, 1],
    [1, -2],
  ],
  "10": [
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, -1],
    [-1, 2],
  ],
  "12": [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, -2],
    [2, 1],
  ],
  "21": [
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, 2],
    [-2, -1],
  ],
  "23": [
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, -1],
    [-1, 2],
  ],
  "32": [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, 1],
    [1, -2],
  ],
  "30": [
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, 2],
    [-2, -1],
  ],
  "03": [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, -2],
    [2, 1],
  ],
};
export type Piece = { kind: Kind; turn: number; x: number; y: number };
export type Tetris = {
  rows: (Kind | "")[][];
  piece: Piece;
  next: Kind[];
  hold: Kind | "";
  held: boolean;
  score: number;
  lines: number;
  first: number;
  level: number;
  combo: number;
  // Un Tetris tras otro vale más.
  streak: boolean;
  goal: number;
  over: "" | "lost" | "won";
  // Tiempo apoyada y movimientos que lo han reiniciado.
  resting: number;
  resets: number;
  falling: number;
  random: () => number;
};
export type Event =
  | { type: "lock"; cells: Point[]; kind: Kind }
  | { type: "clear"; rows: { y: number; row: (Kind | "")[] }[]; label: string };
const empty = () => Array<Kind | "">(W).fill("");
function refill(t: Pick<Tetris, "next" | "random">) {
  while (t.next.length < 7) {
    const bag = [...kinds];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(t.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    t.next.push(...bag);
  }
}
const spawn = (kind: Kind): Piece => ({
  kind,
  turn: 0,
  x: kind === "O" ? 4 : 3,
  y: kind === "I" ? TOP - 2 : TOP - 2,
});
export function begin(
  { level = 1, goal = 0 } = {},
  random: () => number = Math.random,
): Tetris {
  const bag = { next: [] as Kind[], random };
  refill(bag);
  const t: Tetris = {
    rows: Array.from({ length: H + TOP }, empty),
    piece: spawn(bag.next.shift()!),
    next: bag.next,
    hold: "",
    held: false,
    score: 0,
    lines: 0,
    first: level,
    level,
    combo: -1,
    streak: false,
    goal,
    over: "",
    resting: 0,
    resets: 0,
    falling: 0,
    random,
  };
  refill(t);
  return t;
}
export const spots = (p: Piece): Point[] =>
  cells(p.kind, p.turn).map(([x, y]) => [x + p.x, y + p.y]);
export const fits = (t: Tetris, p: Piece) =>
  spots(p).every(
    ([x, y]) => x >= 0 && x < W && y < H + TOP && (y < 0 || !t.rows[y][x]),
  );
export function ghost(t: Tetris): Piece {
  const p = { ...t.piece };
  while (fits(t, { ...p, y: p.y + 1 })) p.y++;
  return p;
}
const grounded = (t: Tetris) => !fits(t, { ...t.piece, y: t.piece.y + 1 });
function settle(t: Tetris, p: Piece) {
  t.piece = p;
  // Mover una pieza apoyada da más tiempo, con un límite.
  if (t.resting && t.resets < 15) {
    t.resting = 0;
    t.resets++;
  }
}
export function move(t: Tetris, dx: number) {
  const p = { ...t.piece, x: t.piece.x + dx };
  if (t.over || !fits(t, p)) return false;
  settle(t, p);
  return true;
}
export function rotate(t: Tetris, by: 1 | -1) {
  const { piece } = t;
  if (t.over || piece.kind === "O") return false;
  const turn = (piece.turn + by + 4) % 4;
  for (const [x, y] of (piece.kind === "I" ? long : kicks)[
    "" + piece.turn + turn
  ]) {
    const p = { ...piece, turn, x: piece.x + x, y: piece.y + y };
    if (fits(t, p)) {
      settle(t, p);
      return true;
    }
  }
  return false;
}
function enter(t: Tetris, kind: Kind) {
  t.piece = spawn(kind);
  t.resting = t.resets = t.falling = 0;
  if (!fits(t, t.piece)) t.over = "lost";
}
export function swap(t: Tetris) {
  if (t.over || t.held) return false;
  const { kind } = t.piece,
    back = t.hold || t.next.shift()!;
  refill(t);
  t.hold = kind;
  enter(t, back);
  t.held = true;
  return true;
}
function lock(t: Tetris): Event[] {
  const placed = spots(t.piece),
    { kind } = t.piece,
    events: Event[] = [{ type: "lock", cells: placed, kind }];
  for (const [x, y] of placed) if (y >= 0) t.rows[y][x] = kind;
  const full = t.rows.flatMap((row, y) =>
    row.every(Boolean) ? [{ y, row }] : [],
  );
  if (full.length) {
    t.rows = t.rows.filter((r) => !r.every(Boolean));
    while (t.rows.length < H + TOP) t.rows.unshift(empty());
    const four = full.length === 4,
      again = four && t.streak;
    t.combo++;
    t.score +=
      Math.floor([0, 100, 300, 500, 800][full.length] * (again ? 1.5 : 1)) *
        t.level +
      t.combo * 50 * t.level;
    t.streak = four;
    t.lines += full.length;
    t.level = Math.max(t.level, t.first + Math.floor(t.lines / 10));
    const label = again
      ? "¡Otro Tetris!"
      : ["", "", "Doble", "Triple", "¡Tetris!"][full.length];
    events.push({
      type: "clear",
      rows: full,
      label: label || (t.combo > 1 ? "Combo ×" + t.combo : ""),
    });
    if (t.goal && t.lines >= t.goal) {
      t.over = "won";
      return events;
    }
  } else t.combo = -1;
  t.held = false;
  // Fijar una pieza entera por encima de lo visible también pierde.
  if (placed.every(([, y]) => y < TOP)) {
    t.over = "lost";
    return events;
  }
  enter(t, t.next.shift()!);
  refill(t);
  return events;
}
export function drop(t: Tetris): Event[] {
  if (t.over) return [];
  const down = ghost(t);
  t.score += (down.y - t.piece.y) * 2;
  t.piece = down;
  return lock(t);
}
// Milisegundos por fila según el nivel.
export const pace = (level: number) =>
  Math.pow(0.8 - (Math.min(level, 20) - 1) * 0.007, Math.min(level, 20) - 1) *
  1000;
export function advance(t: Tetris, ms: number, soft = false): Event[] {
  if (t.over) return [];
  if (grounded(t)) {
    t.falling = 0;
    t.resting += ms;
    return t.resting >= 500 ? lock(t) : [];
  }
  const each = soft ? Math.min(45, pace(t.level)) : pace(t.level);
  t.falling += ms;
  while (t.falling >= each && !grounded(t)) {
    t.falling -= each;
    t.piece = { ...t.piece, y: t.piece.y + 1 };
    if (soft) t.score++;
    t.resting = 0;
  }
  return [];
}
// Mejor sitio para la pieza actual; lo usa la demostración de la portada.
export function best(t: Tetris) {
  let top = -Infinity,
    found = t.piece;
  for (let turn = 0; turn < 4; turn++)
    for (let x = -2; x < W; x++) {
      const p = { ...t.piece, turn, x };
      if (!fits(t, p)) continue;
      while (fits(t, { ...p, y: p.y + 1 })) p.y++;
      const rows = t.rows.map((r) => [...r]);
      for (const [a, b] of spots(p)) if (rows[b]) rows[b][a] = p.kind;
      const full = rows.filter((r) => r.every(Boolean)).length;
      let holes = 0,
        height = 0,
        rough = 0,
        last = -1;
      for (let c = 0; c < W; c++) {
        const from = rows.findIndex((r) => r[c]),
          tall = from < 0 ? 0 : rows.length - from;
        if (from >= 0) holes += rows.slice(from).filter((r) => !r[c]).length;
        if (last >= 0) rough += Math.abs(tall - last);
        last = tall;
        height += tall;
      }
      const value = full * 7.6 - height * 5.1 - holes * 3.6 * 5 - rough * 1.8;
      if (value > top) {
        top = value;
        found = p;
      }
    }
  return found;
}

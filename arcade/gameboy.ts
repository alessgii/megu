// Lo que se ve en la pantalla del Megu Boy: menú, los dos tableros y el cohete.
import { cells, H, W, type Classic, type Piece } from "./classic";
import { box, HEIGHT, plate, text, WIDTH, type C, type Spot } from "./lcd";
import {
  cells as shape,
  ghost,
  H as ROWS,
  spots,
  TOP,
  type Kind,
  type Tetris,
} from "./tetris";

export type Mode = "classic" | "marathon" | "sprint";
export const modes: Record<Mode, string> = {
  classic: "CLASICO",
  marathon: "MARATON",
  sprint: "40 LINEAS",
};
export const levels = (mode: Mode) =>
  mode === "classic"
    ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    : mode === "marathon"
      ? [1, 5, 10]
      : [];
// Sin tildes: esta letra las encoge, y los cartuchos tampoco las llevaban.
export function title(
  c: C,
  g: {
    mode: Mode;
    level: number;
    record: string;
    cursor: string;
    blink: boolean;
  },
): Spot[] {
  const found: Spot[] = [];
  box(c, 0, 0, WIDTH, HEIGHT, 0);
  text(c, "TETRIS", 82, 9, "center", 1, 24);
  text(c, "TETRIS", 80, 7, "center", 3, 24);
  const list = levels(g.mode),
    wide = list.length > 5 ? 5 : list.length;
  const picking = !!list.length && g.cursor === "level";
  if (picking) box(c, 16, 35, 128, 12, 3);
  text(
    c,
    list.length ? "NIVEL" : "A TODA PRISA",
    80,
    37,
    "center",
    picking ? 0 : 3,
  );
  if (picking) {
    text(c, "<", 18, 37, "left", 0);
    text(c, ">", 142, 37, "right", 0);
  }
  if (list.length) {
    const u = list.length > 5 ? 16 : 22,
      x = 80 - (wide * u) / 2,
      y = list.length > 5 ? 49 : 54,
      rows = Math.ceil(list.length / 5);
    box(c, x - 1, y - 1, wide * u + 2, rows * u + 2, 3);
    list.forEach((n, i) => {
      const a = x + (i % 5) * u,
        b = y + Math.floor(i / 5) * u,
        on = n === g.level;
      box(c, a, b, u, u, 3);
      box(c, a + 1, b + 1, u - 2, u - 2, on ? 3 : 0);
      if (on && g.cursor === "level") {
        box(c, a + 1, b + 1, u - 2, 1, 0);
        box(c, a + 1, b + u - 2, u - 2, 1, 0);
        box(c, a + 1, b + 1, 1, u - 2, 0);
        box(c, a + u - 2, b + 1, 1, u - 2, 0);
      }
      text(c, String(n), a + u / 2, b + u / 2 - 4, "center", on ? 0 : 3);
      found.push({ id: "level-" + n, box: [a, b, u, u] });
    });
  } else text(c, "HASTA 40 LINEAS", 80, 58, "center", 2);
  for (const [id, label, y] of [
    ["mode", "MODO " + modes[g.mode], 90],
    ["options", "OPCIONES", 103],
  ] as const) {
    const on = g.cursor === id;
    box(c, 16, y - 2, 128, 12, on ? 3 : 0);
    text(c, label, 80, y, "center", on ? 0 : 3);
    if (id === "mode") {
      text(c, "<", 18, y, "left", on ? 0 : 3);
      text(c, ">", 142, y, "right", on ? 0 : 3);
    }
    found.push({ id, box: [16, y - 2, 128, 12] });
  }
  text(c, "RECORD " + g.record, 80, 117, "center");
  if (g.blink) text(c, "PULSA START", 80, 131, "center");
  found.push({ id: "start", box: [30, 127, 100, 15] });
  return found;
}
// Cada pieza se reconoce por su trama, no por el color.
function brick(c: C, x: number, y: number, kind: Kind) {
  const fill = { I: 2, O: 0, T: 1, S: 2, Z: 0, J: 1, L: 2 }[kind];
  box(c, x, y, 8, 8, 3);
  box(c, x + 1, y + 1, 6, 6, fill);
  if (kind === "I") {
    for (const [a, b] of [
      [1, 2],
      [4, 1],
      [6, 4],
      [2, 5],
      [5, 6],
    ])
      box(c, x + a, y + b, 1, 1, 0);
  } else if (kind === "O") box(c, x + 3, y + 3, 2, 2, 3);
  else if (kind === "T") {
    box(c, x + 2, y + 2, 4, 4, 3);
    box(c, x + 3, y + 3, 2, 2, 0);
  } else if (kind === "S") box(c, x + 2, y + 2, 4, 4, 0);
  else if (kind === "Z") box(c, x + 2, y + 2, 4, 4, 3);
  else if (kind === "J") box(c, x + 3, y + 3, 2, 2, 3);
  else {
    box(c, x + 1, y + 1, 6, 1, 0);
    box(c, x + 1, y + 1, 1, 6, 0);
  }
}
function wall(c: C, x: number, y: number) {
  box(c, x, y, 8, 8, 1);
  box(c, x, y + 3, 8, 1, 3);
  box(c, x, y + 7, 8, 1, 3);
  box(c, x + 2, y, 1, 3, 3);
  box(c, x + 6, y + 4, 1, 3, 3);
}
function panel(c: C, y: number, h: number) {
  box(c, 97, y, 62, h, 3);
  box(c, 98, y + 1, 60, h - 2, 0);
  box(c, 98, y + h - 2, 60, 1, 2);
}
const LEFT = 8;
export function field(
  c: C,
  g: Classic,
  // Filas tapadas con ladrillo al perder.
  { hidden, bricks }: { hidden: boolean; bricks: number },
) {
  box(c, 0, 0, WIDTH, HEIGHT, 1);
  box(c, LEFT, 0, W * 8, HEIGHT, 0);
  for (let y = 0; y < H; y++) {
    wall(c, LEFT - 8, y * 8);
    wall(c, LEFT + W * 8, y * 8);
  }
  if (!hidden) {
    // Las filas completas parpadean antes de desaparecer.
    const blink = g.wait > 14 ? Math.floor(g.wait / 13) % 2 === 1 : false;
    g.rows.forEach((row, y) => {
      if (g.clearing.includes(y) && blink)
        return box(c, LEFT, y * 8, W * 8, 8, 1);
      if (g.clearing.length && g.wait <= 14 && g.clearing.includes(y)) return;
      row.forEach((k, x) => k && brick(c, LEFT + x * 8, y * 8, k));
    });
    if (g.piece)
      for (const [x, y] of cells(g.piece))
        brick(c, LEFT + x * 8, y * 8, g.piece.kind);
  }
  for (let y = H - bricks; y < H; y++)
    for (let x = 0; x < W; x++) wall(c, LEFT + x * 8, y * 8);
  panel(c, 4, 29);
  text(c, "PUNTOS", 155, 9, "right");
  text(c, String(g.score), 155, 20, "right");
  panel(c, 38, 26);
  text(c, "NIVEL", 155, 43, "right");
  text(c, String(g.level), 155, 53, "right");
  panel(c, 69, 26);
  text(c, "LINEAS", 155, 74, "right");
  text(c, String(g.lines), 155, 84, "right");
  panel(c, 100, 40);
  text(c, "SIGUE", 129, 105, "center");
  if (!hidden) {
    const p: Piece = { kind: g.next, turn: 0, x: 0, y: 0 },
      list = cells(p),
      xs = list.map(([x]) => x),
      ys = list.map(([, y]) => y),
      w = Math.max(...xs) - Math.min(...xs) + 1,
      h = Math.max(...ys) - Math.min(...ys) + 1;
    for (const [x, y] of list)
      brick(
        c,
        129 - w * 4 + (x - Math.min(...xs)) * 8,
        126 - h * 4 + (y - Math.min(...ys)) * 8,
        g.next,
      );
  }
}

// Los modos modernos tienen dos filas más, pieza guardada y cinco siguientes: ladrillos de 7 y de 4.
const U = 7,
  X = 3,
  Y = 2;
function small(c: C, x: number, y: number, kind: Kind, u = U) {
  const fill = { I: 2, O: 0, T: 1, S: 2, Z: 0, J: 1, L: 2 }[kind];
  box(c, x, y, u, u, 3);
  if (u < 6) return box(c, x + 1, y + 1, u - 2, u - 2, fill);
  box(c, x + 1, y + 1, 5, 5, fill);
  if (kind === "T") box(c, x + 2, y + 2, 3, 3, 3);
  else if (kind === "I") {
    box(c, x + 2, y + 2, 1, 1, 0);
    box(c, x + 4, y + 4, 1, 1, 0);
  } else if (kind === "S") box(c, x + 2, y + 2, 3, 3, 0);
  else if (kind === "L") {
    box(c, x + 1, y + 1, 5, 1, 0);
    box(c, x + 1, y + 1, 1, 5, 0);
  } else box(c, x + 3, y + 3, 1, 1, 3);
  if (kind === "Z") box(c, x + 2, y + 2, 3, 3, 3);
}
function mini(
  c: C,
  kind: Kind,
  x: number,
  y: number,
  u: number,
  faint = false,
) {
  const list = shape(kind),
    xs = list.map(([a]) => a),
    ys = list.map(([, b]) => b),
    w = (Math.max(...xs) - Math.min(...xs) + 1) * u,
    h = (Math.max(...ys) - Math.min(...ys) + 1) * u;
  for (const [a, b] of list) {
    const px = Math.round(x - w / 2) + (a - Math.min(...xs)) * u,
      py = Math.round(y - h / 2) + (b - Math.min(...ys)) * u;
    if (faint) {
      box(c, px, py, u, u, 2);
      box(c, px + 1, py + 1, u - 2, u - 2, 0);
    } else small(c, px, py, kind, u);
  }
}
export type Trail = { x: number; y: number; to: number; life: number };
export function modern(
  c: C,
  t: Tetris,
  o: {
    hidden: boolean;
    bricks: number;
    flash?: { rows: { y: number; row: (Kind | "")[] }[]; left: number };
    trails: Trail[];
    cheer: string;
    shown: boolean;
    figures: [string, string][];
  },
): Spot[] {
  box(c, 0, 0, WIDTH, HEIGHT, 1);
  box(c, X - 5, 0, 5, HEIGHT, 3);
  box(c, X - 4, 0, 2, HEIGHT, 2);
  box(c, X + W * U, 0, 5, HEIGHT, 3);
  box(c, X + W * U + 2, 0, 2, HEIGHT, 2);
  box(c, X, 0, W * U, HEIGHT, 0);
  box(c, X, Y + ROWS * U, W * U, HEIGHT, 3);
  if (!o.hidden) {
    let rows = t.rows;
    if (o.flash) {
      rows = t.rows.slice(o.flash.rows.length);
      for (const { y, row } of o.flash.rows) rows.splice(y, 0, row);
    }
    for (const s of o.trails)
      for (let y = s.y * U; y < s.to * U; y++)
        if ((y / (s.to * U) + s.life > 0.9 || s.life > 0.7) && y % 2)
          for (let i = (y >> 1) % 2; i < U; i += 2)
            box(c, X + s.x * U + i, Y + y, 1, 1, 1);
    rows.forEach((row, y) =>
      row.forEach(
        (k, x) => k && y >= TOP && small(c, X + x * U, Y + (y - TOP) * U, k),
      ),
    );
    if (o.flash) {
      const wide = Math.round((1 - o.flash.left) * (W / 2)) * U;
      for (const { y } of o.flash.rows)
        box(
          c,
          X + (W * U) / 2 - wide,
          Y + (y - TOP) * U,
          wide * 2,
          U,
          o.flash.left > 0.75 ? 1 : 0,
        );
    } else if (o.shown) {
      // Dónde caería: solo el contorno.
      const low = ghost(t);
      if (low.y !== t.piece.y)
        for (const [x, y] of spots(low))
          if (y >= TOP) {
            box(c, X + x * U, Y + (y - TOP) * U, U, U, 2);
            box(c, X + x * U + 1, Y + (y - TOP) * U + 1, U - 2, U - 2, 0);
          }
      for (const [x, y] of spots(t.piece))
        if (y >= TOP) small(c, X + x * U, Y + (y - TOP) * U, t.piece.kind);
    }
  }
  for (let y = ROWS - o.bricks; y < ROWS; y++)
    for (let x = 0; x < W; x++) small(c, X + x * U, Y + y * U, "J");
  const well = (x: number, y: number, w: number, h: number) => {
    box(c, x, y, w, h, 3);
    box(c, x + 1, y + 1, w - 2, h - 2, 0);
    box(c, x + 1, y + h - 2, w - 2, 1, 2);
  };
  well(79, 3, 54, 35);
  text(c, "GUARDA", 131, 7, "right");
  if (t.hold && !o.hidden) mini(c, t.hold, 106, 26, 6, t.held);
  well(134, 3, 24, 138);
  if (!o.hidden)
    t.next.slice(0, 5).forEach((k, i) => mini(c, k, 146, 18 + i * 27, 5));
  o.figures.forEach(([label, value], i) => {
    const y = 41 + i * 34;
    well(79, y, 54, 32);
    text(c, label, 131, y + 5, "right");
    text(c, value, 131, y + 18, "right");
  });
  if (o.cheer) {
    const w = o.cheer.length * 8 + 8;
    box(c, X + 35 - w / 2, 50, w, 14, 3);
    text(c, o.cheer, X + 35, 53, "center", 0);
  }
  return [{ id: "hold", box: [79, 3, 54, 35] }];
}
export { plate };
// Despegue: cuenta atrás de humo, subida y estrellas.
export function launch(c: C, size: number, frame: number, score: number) {
  box(c, 0, 0, WIDTH, HEIGHT, 0);
  const up = Math.max(0, frame - 110),
    lift = (up * up) / 90,
    shake = frame > 40 && up < 40 ? (frame >> 1) % 2 : 0,
    tall = [0, 26, 40, 58][size],
    wide = [0, 8, 12, 16][size],
    base = 122 - lift,
    x = 80 - wide / 2 + shake;
  for (let i = 0; i < 14; i++)
    box(c, (i * 47 + 13) % 160, (i * 29 + 7) % 84, 1 + (i % 2), 1 + (i % 2), 1);
  box(c, 0, 128, WIDTH, 16, 2);
  box(c, 0, 128, WIDTH, 1, 3);
  // Torre de lanzamiento.
  for (let y = 122; y > 118 - tall; y -= 6) {
    box(c, 104, y - 5, 1, 6, 3);
    box(c, 110, y - 5, 1, 6, 3);
    box(c, 104, y, 7, 1, 3);
  }
  box(c, 66, 125, 48, 3, 3);
  if (base > -20) {
    for (let i = 0; i < wide / 2; i++)
      box(c, x + i, base - tall - i * 2 + 1, wide - i * 2, 2, i % 3 ? 2 : 3);
    box(c, x, base - tall, wide, tall, 3);
    box(c, x + 1, base - tall + 1, wide - 2, tall - 2, 0);
    box(c, x + wide - 3, base - tall + 1, 2, tall - 2, 1);
    box(c, x, base - tall / 2, wide, 2, 3);
    box(c, x + wide / 2 - 2, base - tall + 5, 4, 4, 3);
    for (const side of [-1, 1])
      for (let i = 0; i < size + 2; i++)
        box(
          c,
          side < 0 ? x - i - 1 : x + wide + i,
          base - 8 + i * 2,
          1,
          9 - i,
          3,
        );
    if (frame > 40) {
      const long = 5 + size * 3 + (frame % 6);
      box(c, x + 1, base, wide - 2, long, 2);
      box(c, x + 3, base, wide - 6, long + 5, frame % 4 < 2 ? 0 : 1);
    }
  }
  // Humo que se abre por el suelo.
  if (frame > 40)
    for (let i = 0; i < 16; i++) {
      const age = (frame * 1.3 + i * 11) % 70;
      if (up > 70 && age < 40) continue;
      const r = 2 + age / 9;
      box(
        c,
        80 + (i % 2 ? 1 : -1) * age - r / 2,
        127 - r - (i % 3),
        r,
        r,
        i % 3 ? 1 : 2,
      );
    }
  if (frame > 175) {
    text(c, "¡DESPEGUE!", 80, 22, "center");
    text(c, score + " PUNTOS", 80, 36, "center");
  }
}

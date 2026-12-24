// Reglas de Buscaminas y un resolutor para procurar tableros sin adivinar.
export const levels = {
  easy: { name: "Fácil", w: 9, h: 9, mines: 10 },
  medium: { name: "Medio", w: 16, h: 16, mines: 40 },
  hard: { name: "Difícil", w: 30, h: 16, mines: 99 },
};
export type Level = keyof typeof levels;
export type Field = {
  w: number;
  h: number;
  mines: number;
  // Vacío hasta la primera casilla, que siempre abre una zona.
  mine: boolean[];
  near: number[];
  open: boolean[];
  flag: boolean[];
  over: "" | "lost" | "won";
  hit: number;
};
export function field(w: number, h: number, mines: number): Field {
  const blank = () => Array<boolean>(w * h).fill(false);
  return {
    w,
    h,
    mines,
    mine: [],
    near: [],
    open: blank(),
    flag: blank(),
    over: "",
    hit: -1,
  };
}
export function around({ w, h }: { w: number; h: number }, i: number) {
  const x = i % w,
    y = Math.floor(i / w),
    list: number[] = [];
  for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++)
    for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++)
      if (a !== x || b !== y) list.push(b * w + a);
  return list;
}
function lay(f: Field, first: number, random: () => number) {
  const safe = new Set([first, ...around(f, first)]),
    spots = f.open.map((_, i) => i).filter((i) => !safe.has(i));
  const mine = Array<boolean>(f.w * f.h).fill(false);
  for (let n = 0; n < f.mines; n++) {
    const j = n + Math.floor(random() * (spots.length - n));
    [spots[n], spots[j]] = [spots[j], spots[n]];
    mine[spots[n]] = true;
  }
  const near = mine.map((_, i) => around(f, i).filter((j) => mine[j]).length);
  return { mine, near };
}
// Resuelve como lo haría una persona atenta: cada número y cada pareja de números vecinos.
export function solvable(
  f: Pick<Field, "w" | "h" | "mines">,
  mine: boolean[],
  near: number[],
  first: number,
) {
  const size = f.w * f.h,
    state = new Int8Array(size); // 0 oculta, 1 abierta, 2 mina segura
  let left = size - f.mines;
  const reveal = (start: number) => {
    const line = [start];
    for (let i = line.pop(); i !== undefined; i = line.pop()) {
      if (state[i]) continue;
      state[i] = 1;
      left--;
      if (!near[i]) line.push(...around(f, i));
    }
  };
  reveal(first);
  for (let moved = true; moved && left;) {
    moved = false;
    const rules: { cells: number[]; n: number }[] = [],
      at = new Map<number, number[]>();
    const settle = (cells: number[], isMine: boolean) => {
      for (const c of cells)
        if (!state[c]) {
          if (mine[c] !== isMine) throw Error("Deducción incorrecta");
          if (isMine) state[c] = 2;
          else reveal(c);
          moved = true;
        }
    };
    for (let i = 0; i < size; i++) {
      if (state[i] !== 1 || !near[i]) continue;
      const cells: number[] = [];
      let n = near[i];
      for (const j of around(f, i))
        if (state[j] === 2) n--;
        else if (!state[j]) cells.push(j);
      if (!cells.length) continue;
      if (n === 0) settle(cells, false);
      else if (n === cells.length) settle(cells, true);
      else {
        for (const c of cells) at.set(c, [...(at.get(c) || []), rules.length]);
        rules.push({ cells, n });
      }
    }
    if (moved) continue;
    for (let a = 0; a < rules.length && !moved; a++) {
      const A = rules[a];
      for (const b of new Set(A.cells.flatMap((c) => at.get(c)!))) {
        if (a === b) continue;
        const B = rules[b],
          extra = B.cells.filter((c) => !A.cells.includes(c));
        if (!extra.length) continue;
        // Todo lo que B tiene de más sobre A son minas.
        if (B.n - A.n === extra.length) {
          settle(extra, true);
          settle(
            A.cells.filter((c) => !B.cells.includes(c)),
            false,
          );
        } else if (B.n === A.n && A.cells.every((c) => B.cells.includes(c)))
          settle(extra, false);
        if (moved) break;
      }
    }
    if (!moved) {
      // Al final también se cuentan las minas que quedan.
      const hidden = [...state.keys()].filter((i) => !state[i]),
        placed = state.filter((x) => x === 2).length;
      if (placed === f.mines) settle(hidden, false);
      else return false;
    }
  }
  return !left;
}
export function plant(
  f: Field,
  first: number,
  random: () => number = Math.random,
  // Tiempo máximo buscando un tablero que no obligue a adivinar.
  budget = 350,
) {
  const until = performance.now() + budget;
  let made = lay(f, first, random),
    fair = solvable(f, made.mine, made.near, first);
  while (!fair && performance.now() < until) {
    made = lay(f, first, random);
    fair = solvable(f, made.mine, made.near, first);
  }
  f.mine = made.mine;
  f.near = made.near;
  return fair;
}
function finish(f: Field) {
  if (f.over || f.open.some((o, i) => !o && !f.mine[i])) return;
  f.over = "won";
  f.flag = [...f.mine];
}
// Devuelve las casillas abiertas, por orden de cercanía a la pulsada.
export function reveal(f: Field, i: number, random?: () => number): number[] {
  if (f.over || f.open[i] || f.flag[i]) return [];
  if (!f.mine.length) plant(f, i, random);
  if (f.mine[i]) {
    f.over = "lost";
    f.hit = i;
    f.open[i] = true;
    return [i];
  }
  const opened: number[] = [],
    line = [i];
  for (let n = 0; n < line.length; n++) {
    const c = line[n];
    if (f.open[c] || f.flag[c]) continue;
    f.open[c] = true;
    opened.push(c);
    if (!f.near[c]) line.push(...around(f, c));
  }
  finish(f);
  return opened;
}
export function mark(f: Field, i: number) {
  if (f.over || f.open[i]) return;
  f.flag[i] = !f.flag[i];
}
// Con las banderas de un número puestas, abre el resto de sus vecinas.
export function chord(f: Field, i: number): number[] {
  if (f.over || !f.open[i] || !f.near[i]) return [];
  const beside = around(f, i);
  if (beside.filter((j) => f.flag[j]).length !== f.near[i]) return [];
  const opened: number[] = [];
  for (const j of beside) {
    opened.push(...reveal(f, j));
    if ((f.over as string) === "lost") break;
  }
  return opened;
}

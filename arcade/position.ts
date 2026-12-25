// Tablero de ajedrez sin reglas: solo sabe colocar y mover piezas.
export type Man = { id: number; color: "w" | "b"; type: string; at: string };
const home = "RNBQKBNR";
export const setup = (): Man[] =>
  [..."abcdefgh"].flatMap((file, i) => [
    { id: i, color: "w" as const, type: home[i], at: file + 1 },
    { id: i + 8, color: "w" as const, type: "P", at: file + 2 },
    { id: i + 16, color: "b" as const, type: "P", at: file + 7 },
    { id: i + 24, color: "b" as const, type: home[i], at: file + 8 },
  ]);
// Cada pieza conserva su identidad, y así se desliza de una casilla a otra.
export function trace(moves: string[], men = setup()) {
  for (const m of moves) {
    const from = m.slice(0, 2),
      to = m.slice(2, 4),
      man = men.find((x) => x.at === from);
    if (!man) break;
    const crossed = man.type === "P" && from[0] !== to[0],
      full = men.some((x) => x.at === to),
      taken = crossed && !full ? to[0] + from[1] : to;
    men = men.filter((x) => x.at !== taken || x === man);
    const castle =
      man.type === "K" &&
      Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2 &&
      (to[0] === "g" ? ["h", "f"] : ["a", "d"]);
    men = men.map((x) =>
      x === man
        ? { ...x, at: to, type: m[4] ? m[4].toUpperCase() : x.type }
        : castle && x.at === castle[0] + from[1]
          ? { ...x, at: castle[1] + from[1] }
          : x,
    );
  }
  return men;
}
// Columna y fila en pantalla, contando desde arriba a la izquierda.
export function place(square: string, flipped = false) {
  const x = square.charCodeAt(0) - 97,
    y = 8 - Number(square[1]);
  return flipped ? [7 - x, 7 - y] : [x, y];
}
// La última jugada, como en la pantalla del Megu Mate. Sin reglas no se sabe si dio jaque.
export function note(moves: string[]) {
  const m = moves.at(-1)!,
    before = trace(moves.slice(0, -1)),
    man = before.find((x) => x.at === m.slice(0, 2)),
    to = m.slice(2, 4),
    took = before.length !== trace(moves).length;
  if (!man) return "--";
  if (man.type === "K" && Math.abs(m.charCodeAt(0) - m.charCodeAt(2)) === 2)
    return m[2] === "g" ? "O-O" : "O-O-O";
  const names: Record<string, string> = {
    K: "R",
    Q: "D",
    R: "T",
    B: "A",
    N: "C",
  };
  return (
    (names[man.type] || (took ? m[0] : "")) +
    (took ? "x" : "") +
    to +
    (m[4] ? "=" + names[m[4].toUpperCase()] : "")
  );
}

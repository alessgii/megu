import { Chess, type Move } from "chess.js";
import type { ChessGame } from "../shared/model";
import { custom, levels, type Limit } from "./engine";

export type Setup = Omit<ChessGame, "moves" | "at">;
const pad = (n: number) => String(n).padStart(2, "0");
export function pgn(
  moves: string[],
  g: Setup,
  player: string,
  end?: { winner: string; why: string },
) {
  const c = replay(moves),
    day = new Date(g.began || Date.now()),
    bot =
      g.level === custom
        ? "Stockfish (a medida)"
        : `Stockfish (${levels[g.level - 1].name})`,
    elo = g.level === custom ? g.elo : levels[g.level - 1].elo,
    friend = g.rival === "friend";
  c.setHeader("Event", friend ? "Dos personas" : "Contra Stockfish");
  c.setHeader("Site", "Megu Arcade");
  c.setHeader(
    "Date",
    [day.getFullYear(), pad(day.getMonth() + 1), pad(day.getDate())].join("."),
  );
  c.setHeader("White", friend ? "Blancas" : g.side === "w" ? player : bot);
  c.setHeader("Black", friend ? "Negras" : g.side === "b" ? player : bot);
  c.setHeader(
    "Result",
    !end
      ? "*"
      : end.winner === "w"
        ? "1-0"
        : end.winner === "b"
          ? "0-1"
          : "1/2-1/2",
  );
  if (!friend && elo)
    c.setHeader(g.side === "w" ? "BlackElo" : "WhiteElo", String(elo));
  if (end) c.setHeader("Termination", end.why);
  return c.pgn();
}
export const names: Record<string, string> = {
  p: "peón",
  n: "caballo",
  b: "alfil",
  r: "torre",
  q: "dama",
  k: "rey",
};
export const worth: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};
export const files = [..."abcdefgh"];
// Iniciales en español: rey, dama, torre, alfil y caballo.
export const spanish = (san: string) =>
  san.replace(/[KQRBN]/g, (c) => "RDTAC"["KQRBN".indexOf(c)]);
export const lan = (m: Move) => m.from + m.to + (m.promotion || "");
export const step = (c: Chess, m: string) =>
  c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
export function replay(moves: string[]) {
  const c = new Chess();
  for (const m of moves) step(c, m);
  return c;
}
export function ending(c: Chess, resigned: "" | "w" | "b") {
  if (resigned)
    return { winner: resigned === "w" ? "b" : "w", why: "por abandono" };
  if (c.isCheckmate())
    return { winner: c.turn() === "w" ? "b" : "w", why: "por jaque mate" };
  if (c.isStalemate()) return { winner: "", why: "por ahogado" };
  if (c.isInsufficientMaterial())
    return { winner: "", why: "por falta de piezas" };
  if (c.isThreefoldRepetition()) return { winner: "", why: "por repetición" };
  if (c.isDrawByFiftyMoves())
    return { winner: "", why: "por cincuenta jugadas sin avance" };
}
export const strength = (g: Setup): Limit =>
  g.level === custom ? { elo: g.elo, think: g.think } : levels[g.level - 1];
export const rivalName = (g: Setup) =>
  g.level === custom ? "A medida · " + g.elo : levels[g.level - 1].name;

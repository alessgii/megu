// Stockfish Lite en su propio hilo. Atiende las búsquedas de una en una.
// Con qué frecuencia falla y cuánto puede costarle, en centésimas de peón.
export type Slip = { odds: number; from: number; to: number };
export type Level = {
  name: string;
  note: string;
  elo?: number;
  depth?: number;
  think: number;
  // Stockfish solo no sabe jugar tan mal: a veces elige a propósito una jugada floja.
  // Valores ajustados con partidas entre niveles: cada uno vence al anterior.
  slip?: Slip;
};
export const levels: Level[] = [
  {
    name: "Aprendiz",
    note: "Se despista mucho",
    depth: 1,
    think: 200,
    slip: { odds: 0.6, from: 120, to: 600 },
  },
  {
    name: "Novato",
    note: "Ve lo evidente",
    depth: 1,
    think: 200,
    slip: { odds: 0.5, from: 100, to: 500 },
  },
  { name: "Casual", note: "Unos 1350 de Elo", elo: 1350, think: 300 },
  { name: "De club", note: "Unos 1600 de Elo", elo: 1600, think: 400 },
  { name: "Fuerte", note: "Unos 1900 de Elo", elo: 1900, think: 500 },
  { name: "Experto", note: "Unos 2200 de Elo", elo: 2200, think: 700 },
  { name: "Maestro", note: "Unos 2600 de Elo", elo: 2600, think: 900 },
  { name: "Máximo", note: "Stockfish sin freno", think: 1500 },
];
// El noveno se ajusta a mano.
export const custom = 9;
export type Score = { cp?: number; mate?: number; depth: number };
export type Limit = {
  elo?: number;
  depth?: number;
  think: number;
  // Cuántas jugadas distintas valorar.
  lines?: number;
};
export type Line = { move: string; value: number };
export type Found = { move: string; score?: Score; lines: Line[] };
type Job = {
  position: string;
  limit: Limit;
  signal?: AbortSignal;
  progress?: (s: Score, line: string) => void;
  done: (f: Found | undefined) => void;
  fail: (e: Error) => void;
};
export function parse(
  line: string,
): { score: Score; pv: string; rank: number } | undefined {
  // Las cotas provisionales no sirven como valoración.
  if (/ (upper|lower)bound /.test(line)) return;
  const depth = line.match(/ depth (\d+)/),
    score = line.match(/ score (cp|mate) (-?\d+)/),
    pv = line.match(/ pv (.+)/);
  if (!depth || !score || !pv) return;
  return {
    score: { [score[1]]: Number(score[2]), depth: Number(depth[1]) },
    pv: pv[1],
    rank: Number(line.match(/ multipv (\d+)/)?.[1] || 1),
  };
}
// Un fallo creíble: entre las jugadas algo peores que la mejor, una que alguien haría.
// No deja de recuperar una pieza ni saca al rey de paseo, que es lo que delata al azar.
export function blunder(
  lines: Line[],
  { from, to }: Slip,
  hints: { recapture?: string; king?: string; early?: boolean } = {},
  random: () => number = Math.random,
) {
  const [best] = lines;
  if (!best) return;
  if (hints.recapture && best.move.slice(2, 4) === hints.recapture)
    return best.move;
  const weak = lines.filter(({ move, value }) => {
    const lost = best.value - value,
      castles = /^e[18][gc][18]/.test(move);
    return (
      lost >= from &&
      lost <= to &&
      !(hints.early && move.slice(0, 2) === hints.king && !castles)
    );
  });
  // Las menos malas salen más a menudo.
  const weight = (l: Line) => 1 / (best.value - l.value),
    total = weak.reduce((n, l) => n + weight(l), 0);
  let at = random() * total;
  return (weak.find((l) => (at -= weight(l)) <= 0) || best).move;
}
export class Engine {
  private worker: Worker;
  private jobs: Job[] = [];
  private job?: Job;
  private last?: Score;
  private lines: Line[] = [];
  private ready = false;
  private broken?: Error;
  constructor() {
    this.worker = new Worker("/stockfish/stockfish-19-lite-single.js");
    this.worker.onmessage = (e) => this.hear(String(e.data));
    this.worker.onerror = () => this.fall();
    setTimeout(() => this.ready || this.fall(), 20000);
    this.say("uci");
    this.say("setoption name Hash value 32");
    this.say("isready");
  }
  private say(text: string) {
    this.worker.postMessage(text);
  }
  private fall() {
    this.broken = Error("Stockfish no ha arrancado.");
    for (const j of [this.job, ...this.jobs]) j?.fail(this.broken);
    this.job = undefined;
    this.jobs = [];
    this.worker.terminate();
  }
  private hear(line: string) {
    if (line === "readyok") {
      this.ready = true;
      this.next();
    } else if (line.startsWith("info ") && this.job) {
      const found = parse(line);
      if (!found) return;
      const { cp, mate } = found.score;
      this.lines[found.rank - 1] = {
        move: found.pv.split(" ")[0],
        value: cp ?? (mate! > 0 ? 10000 : -10000) - mate! * 10,
      };
      if (found.rank > 1) return;
      this.last = found.score;
      if (!this.job.signal?.aborted) this.job.progress?.(found.score, found.pv);
    } else if (line.startsWith("bestmove") && this.job) {
      const { done, signal } = this.job,
        move = line.split(" ")[1];
      this.job = undefined;
      done(
        signal?.aborted || !move || move === "(none)"
          ? undefined
          : { move, score: this.last, lines: this.lines },
      );
      this.next();
    }
  }
  private next(): void {
    if (!this.ready || this.job) return;
    const job = this.jobs.shift();
    if (!job) return;
    if (job.signal?.aborted) {
      job.done(undefined);
      return this.next();
    }
    this.job = job;
    this.last = undefined;
    this.lines = [];
    const { elo, depth, think, lines = 1 } = job.limit;
    this.say("setoption name MultiPV value " + lines);
    this.say("setoption name UCI_LimitStrength value " + !!elo);
    if (elo) this.say("setoption name UCI_Elo value " + elo);
    this.say(job.position);
    this.say("go" + (depth ? " depth " + depth : " movetime " + think));
  }
  search(
    position: string,
    limit: Limit,
    signal?: AbortSignal,
    progress?: Job["progress"],
  ) {
    return new Promise<Found | undefined>((done, fail) => {
      if (this.broken) return fail(this.broken);
      const job = { position, limit, signal, progress, done, fail };
      signal?.addEventListener("abort", () => {
        if (this.job === job) this.say("stop");
      });
      this.jobs.push(job);
      this.next();
    });
  }
  close() {
    this.ready = true;
    this.worker.terminate();
  }
}
// De −1 (gana negras) a 1 (gana blancas), con la curva habitual de probabilidad.
export const chance = (s: Score) =>
  s.mate !== undefined
    ? s.mate > 0
      ? 1
      : -1
    : 2 / (1 + Math.exp(-0.00368 * (s.cp || 0))) - 1;
export const label = (s: Score) =>
  s.mate !== undefined
    ? "M" + Math.abs(s.mate)
    : (s.cp! > 0 ? "+" : s.cp! < 0 ? "−" : "") +
      Math.abs(s.cp! / 100)
        .toFixed(1)
        .replace(".", ",");

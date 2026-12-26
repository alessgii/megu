// La página usa este archivo: las validaciones del servidor están en merge-list.ts.
export type Entry = {
  mal: number;
  title: string;
  favorite: boolean;
  status: "" | "Pendiente" | "En emisión" | "Terminado" | "Abandonado";
  episodes: number;
  rating: number;
};
const states: Record<string, Entry["status"]> = {
  completed: "Terminado",
  watching: "En emisión",
  "on-hold": "Pendiente",
  "plan to watch": "Pendiente",
  dropped: "Abandonado",
  // Legion Anime guarda aquí el nombre real de su lista.
  favoritos: "",
  siguiendo: "En emisión",
  terminados: "Terminado",
  descartados: "Abandonado",
  "ver luego": "Pendiente",
};
// Si un anime está en varias listas gana la primera de estas.
const rank = ["Terminado", "En emisión", "Abandonado", "Pendiente", ""];

export function parseList(rows: Record<string, string>[]) {
  const found = new Map<number, Entry>(),
    unknown: string[] = [];
  for (const r of rows) {
    const mal = Number(r.series_animedb_id),
      title = r.series_title || "";
    if (!Number.isInteger(mal) || mal < 1) {
      unknown.push(title);
      continue;
    }
    const kind = (r.legion_status || r.my_status || "").trim().toLowerCase();
    const next: Entry = {
      mal,
      title,
      favorite: kind === "favoritos",
      status: states[kind] ?? "",
      episodes: Math.min(5000, Math.floor(Number(r.my_watched_episodes) || 0)),
      rating: Math.min(10, Math.floor(Number(r.my_score) || 0)),
    };
    const old = found.get(mal);
    if (old) {
      old.favorite ||= next.favorite;
      old.episodes = Math.max(old.episodes, next.episodes);
      old.rating ||= next.rating;
      if (rank.indexOf(next.status) < rank.indexOf(old.status))
        old.status = next.status;
    } else found.set(mal, next);
  }
  return { entries: [...found.values()], unknown };
}

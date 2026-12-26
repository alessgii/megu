// Los juegos que abre un programa aparte: los de PS1 y los de Nintendo 64. La página solo dice cuál.
import { hurry, played } from "./session";

export const isNative = (system: string) =>
  system === "ps1" || system === "n64";
// Devuelve por qué no se pudo, si no se pudo.
export async function launch(id: string, fresh = false) {
  hurry("");
  try {
    const r = await fetch("/nativos/abrir", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, nueva: fresh }),
    });
    if (!r.ok) return String((await r.json()).error || "No se pudo abrir");
    played(id);
  } catch {
    return "No se pudo abrir";
  }
}

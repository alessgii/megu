// Título, temporada y episodio a partir del nombre del archivo.
export function identify(path: string) {
  const parts = path
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\.[^.]+$/, "")
    .split("/");
  const file = parts.pop()!.trim(),
    parent = parts.pop() || "";
  const m =
    file.match(/Episode\s+(\d{1,5})$/i) ||
    file.match(/S(\d{1,4})[ ._-]*E(\d{1,5})(?!\d)/i) ||
    file.match(/(?:^|[ ._-])(?:E(?:p(?:isodio)?)?[ ._-]*|)(\d{1,5})$/i);
  const s = parent.match(/^(?:season|temporada|s)\s*(\d+)$/i);
  const title = (
    file
      .slice(0, m?.index ?? file.length)
      .trim()
      .replace(/[ ._-]+$/, "") ||
    (s ? parts.pop() : parent) ||
    file
  )
    .replace(/[._]/g, " ")
    .trim();
  return {
    title,
    season: Number((m?.[2] ? m[1] : undefined) || s?.[1] || 1),
    episode: Number(m?.[2] || m?.[1] || 1),
  };
}

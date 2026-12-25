import { useEffect, useState } from "react";
// Rutas en el hash: funcionan al recargar sin que el servidor tenga que conocerlas.
const pages: Record<string, string> = {
  "": "Inicio",
  biblioteca: "Biblioteca",
  lista: "Mi lista",
  descargas: "Descargas",
  buscar: "Buscar",
  explorar: "Explorar",
  arcade: "Arcade",
  calendario: "Calendario",
  resumen: "Resumen",
  configuracion: "Configuración",
  perfil: "Perfil",
};
export type Place = {
  page?: string;
  id?: number;
  query?: string;
  filter?: string;
  // Juego de Megu Arcade: #/arcade/snake
  game?: string;
  // El juego puesto en esa consola: #/arcade/neo/kof98.zip
  rom?: string;
};
function address({ page = "Inicio", id, query, filter, game, rom }: Place) {
  if (id) return "#/anime/" + id;
  const slug = Object.keys(pages).find((k) => pages[k] === page) || "";
  const params = new URLSearchParams({
    ...(query && { q: query }),
    ...(filter && filter !== "Todos" && { estado: filter }),
  });
  return (
    "#/" +
    slug +
    (game ? "/" + game : "") +
    (rom ? "/" + encodeURIComponent(rom) : "") +
    (params.size ? "?" + params : "")
  );
}
const readable = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return "";
  }
};
const key = () => String(history.state?.key ?? "inicio");
const saved = (k: string) => Number(sessionStorage.getItem("scroll:" + k)) || 0;
function read() {
  const [path, params = ""] = location.hash.replace(/^#\/?/, "").split("?"),
    [slug, value, more] = path.split("/"),
    search = new URLSearchParams(params),
    k = key();
  return {
    page: pages[slug] || "Inicio",
    id: slug === "anime" ? Number(value) || 0 : 0,
    game: slug === "arcade" ? value || "" : "",
    rom: slug === "arcade" && more ? readable(more) : "",
    query: search.get("q") || "",
    filter: search.get("estado") || "Todos",
    k,
  };
}
let publish = () => {};
export function navigate(place: Place, replace = false) {
  const url = address(place);
  if (replace) history.replaceState(history.state, "", url);
  else if (url === (location.hash || "#/")) {
    scrollTo(0, 0);
    return;
  } else
    history.pushState(
      { key: crypto.randomUUID(), depth: (history.state?.depth || 0) + 1 },
      "",
      url,
    );
  publish();
}
export function back() {
  if (history.state?.depth) history.back();
  else navigate({});
}
export function useRoute() {
  const [route, set] = useState(read);
  // Cambia solo con la entrada del historial, no al escribir en el buscador.
  const [entry, enter] = useState(() => position(route.k));
  useEffect(() => {
    history.scrollRestoration = "manual";
    publish = () => {
      const next = read();
      set(next);
      enter((old) => (old.key === next.k ? old : position(next.k)));
    };
    const changed = () => publish();
    window.addEventListener("popstate", changed);
    // La dirección pudo cambiar entre el primer dibujo y este momento.
    changed();
    return () => window.removeEventListener("popstate", changed);
  }, []);
  useEffect(() => {
    const record = () => {
      // Al cambiar de página el navegador recorta el scroll antes de restaurarlo.
      if (key() === entry.key && entry.restored)
        sessionStorage.setItem("scroll:" + entry.key, String(scrollY));
    };
    window.addEventListener("scroll", record, { passive: true });
    return () => window.removeEventListener("scroll", record);
  }, [entry]);
  return { ...route, entry };
}
function position(k: string) {
  return {
    key: k,
    restored: false,
    restore() {
      scrollTo({ top: saved(k), behavior: "instant" });
      this.restored = true;
    },
  };
}

import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Anime, Season } from "./catalog";
import { Cover } from "./cover";
import type { Job } from "./download";
import type { Profile } from "./model";

export type State = {
  revision: number;
  season?: Season;
  items: Record<number, Anime>;
  p: Profile;
  files: string[];
  durations: Record<string, number>;
  config: { root: string; limit: number };
  profiles: string[];
  active: number;
  owner: number;
  jobs: Job[];
  report: string;
  scanning: boolean;
};
export type Props = {
  post: (s: string, b: unknown) => Promise<boolean>;
  msg: (s: string) => void;
};
export type Choice = { server: string; quality: number; kind: string };
export type Intent = {
  key: string;
  provider: string;
  mode: "download" | "stream";
  season?: boolean;
};
export type Online = {
  path: string;
  hls: boolean;
  local?: boolean;
  provider: string;
};
export const time = (n: number) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
export const genres: Record<string, string> = {
  Action: "Acción",
  Adventure: "Aventura",
  Supernatural: "Sobrenatural",
  Fantasy: "Fantasía",
  Comedy: "Comedia",
  Mystery: "Misterio",
  Psychological: "Psicológico",
  Music: "Música",
  Horror: "Terror",
  Sports: "Deportes",
  "Sci-Fi": "Ciencia ficción",
  "Slice of Life": "Vida cotidiana",
};
export const relations: Record<string, string> = {
  SEQUEL: "Secuela",
  PREQUEL: "Precuela",
  PARENT: "Historia principal",
  SIDE_STORY: "Historia paralela",
  SPIN_OFF: "Derivada",
  ALTERNATIVE: "Versión alternativa",
  SUMMARY: "Resumen",
  COMPILATION: "Recopilación",
  CHARACTER: "Comparte personajes",
};
export const airing: Record<string, string> = {
  FINISHED: "Finalizado",
  RELEASING: "En emisión",
  NOT_YET_RELEASED: "Próximamente",
  CANCELLED: "Cancelado",
  HIATUS: "En pausa",
};
export const plain = (html = "") =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/\s*\((?:Source|Fuente):[^)]*\)/gi, "")
    .replace(/\s*\bNotes?:[\s\S]*$/i, "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&rsquo;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
export const title = (a: Anime) =>
  a.title.romaji || a.title.english || a.title.native;
export const picture = (a: Anime, wide = false) =>
  "/art/" + a.id + (wide && a.bannerImage ? "wide" : "cover") + ".jpg";
export const descriptions: Record<number, string> = {
  113415:
    "Yuji Itadori se adentra en el mundo de las maldiciones tras tragarse un dedo maldito para salvar a sus amigos. Ahora comparte su cuerpo con el temible Sukuna.",
  154587:
    "Después de derrotar al rey demonio, la elfa Frieren emprende un viaje para comprender a los humanos con quienes compartió su aventura.",
  16498:
    "Cuando los titanes atraviesan la muralla que protege su ciudad, Eren promete acabar con las criaturas que amenazan a la humanidad.",
  101922:
    "Tanjiro se convierte en cazador de demonios para encontrar una cura para su hermana Nezuko y vengar a su familia.",
  20605:
    "Un encuentro inesperado transforma a Ken Kaneki en un ser atrapado entre dos mundos, el de los humanos y el de los ghouls.",
};
export async function api(url: string, body?: unknown) {
  const r = await fetch(
    "/" + url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const v = await r.json();
  if (!r.ok) throw Error(v.error || r.statusText);
  return v;
}
export function Rail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [scrolls, set] = useState(false);
  const check = () => {
    const box = ref.current!;
    set(box.scrollWidth > box.clientWidth + 1);
  };
  useEffect(check);
  useEffect(() => {
    const observer = new ResizeObserver(check);
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <section>
      <h2 className={scrolls ? "" : "fits"}>
        {label}
        <span />
        <button
          aria-label="Anterior"
          onClick={() =>
            ref.current!.scrollBy({ left: -ref.current!.clientWidth * 0.8 })
          }
        >
          <ChevronLeft />
        </button>
        <button
          aria-label="Siguiente"
          onClick={() =>
            ref.current!.scrollBy({ left: ref.current!.clientWidth * 0.8 })
          }
        >
          <ChevronRight />
        </button>
      </h2>
      <div className="rail" ref={ref}>
        {children}
      </div>
    </section>
  );
}
export const empty = {
  favorite: false,
  list: false,
  status: "",
  rating: 0,
  at: 0,
};
export const statuses = [
  "Pendiente",
  "En emisión",
  "Próximamente",
  "Terminado",
  "Abandonado",
];

export function Posters({
  list,
  open,
  notes,
}: {
  list: Anime[];
  open: (id: number) => void;
  notes?: Record<number, string>;
}) {
  return list.map((x) => (
    <button key={x.id} className="poster" onClick={() => open(x.id)}>
      <Cover id={x.id} />
      <strong>{title(x)}</strong>
      <small>
        {notes?.[x.id] ||
          x.startDate.year +
            " · " +
            x.format +
            (x.episodes ? " · " + x.episodes + " ep." : "")}
      </small>
    </button>
  ));
}

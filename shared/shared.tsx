import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "./app";
import type { Anime, Season } from "./catalog";
import { Cover } from "./cover";
import type { Job } from "../server/download";
import type { Profile } from "./model";

export type State = {
  season?: Season;
  items: Record<number, Anime>;
  p: Profile;
  files: string[];
  durations: Record<string, number>;
  config: {
    root: string;
    limit: number;
    follow?: "off" | "night" | "always";
  };
  profiles: string[];
  active: number;
  owner: number;
  jobs: Job[];
  report: string;
  scanning: boolean;
  online: boolean;
  // Megu es la consola de la TV: de verdad o en modo de prueba.
  kiosk?: "real" | "test";
  // Megu Shell dibuja la guía por encima de todo.
  shell?: boolean;
  queue: { keys: string[]; marathon: boolean };
  sleep: { at?: number; episode?: boolean } | null;
};
export type Flag = {
  favorite: boolean;
  list: boolean;
  status: string;
  rating: number;
  at: number;
};
export type Props = {
  post: (s: string, b: unknown) => Promise<boolean>;
  msg: (s: string) => void;
};
export type Choice = {
  external?: boolean;
  server: string;
  quality: number;
  kind: string;
};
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
  server?: string;
  // Solo MPV puede abrirlo.
  external?: boolean;
  // Elegido a mano: si falla no se cambia por otro.
  chosen?: boolean;
};
export const time = (n: number) => {
  const two = (x: number) => String(Math.floor(x)).padStart(2, "0");
  return n >= 3600
    ? Math.floor(n / 3600) + ":" + two((n % 3600) / 60) + ":" + two(n % 60)
    : Math.floor(n / 60) + ":" + two(n % 60);
};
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
  Drama: "Drama",
  Romance: "Romance",
  Mecha: "Mecha",
  Thriller: "Suspenso",
  Ecchi: "Ecchi",
  "Mahou Shoujo": "Chicas mágicas",
};
export const formats: Record<string, string> = {
  TV: "Serie",
  TV_SHORT: "Corto",
  MOVIE: "Película",
  SPECIAL: "Especial",
  OVA: "OVA",
  ONA: "ONA",
  MUSIC: "Música",
};
export const clock = (at: number) =>
  new Date(at).toLocaleTimeString("es", { hour: "numeric", minute: "2-digit" });
// Minutos por capítulo: AniList los publica casi siempre.
export const minutes = (a?: Anime) =>
  a?.duration || (a?.format === "MOVIE" ? 100 : 24);
export const span = (seconds: number) => {
  const m = Math.round(seconds / 60);
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60);
  return h < 48
    ? h + " h" + (m % 60 ? " " + (m % 60) + " min" : "")
    : Math.floor(h / 24) + " días" + (h % 24 ? " y " + (h % 24) + " h" : "");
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
export const shuffle = <T,>(list: T[]) =>
  list
    .map((x) => [Math.random(), x] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, x]) => x);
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
export class Down extends Error {}
export async function api(url: string, body?: unknown, keepalive = false) {
  let r: Response;
  try {
    r = await fetch(
      "/" + url,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            keepalive,
          }
        : {},
    );
  } catch {
    throw new Down("MEGU no responde");
  }
  const v = await r.json();
  if (!r.ok) throw Error(v.error || r.statusText);
  return v;
}
export function Rail({
  label,
  more,
  children,
}: {
  label: string;
  more?: { label: string; run: () => void };
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [scrolls, set] = useState(false);
  const check = () => {
    const box = ref.current;
    if (box) set(box.scrollWidth > box.clientWidth + 1);
  };
  useEffect(check, [React.Children.toArray(children).length]);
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
        {more && (
          <button className="all" onClick={more.run}>
            {more.label}
          </button>
        )}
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
export const empty: Flag = {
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

export function Poster({ a, note }: { a: Anime; note?: string }) {
  const { open, done, d } = useApp();
  const seen = done.get(a.id) || 0,
    total = a.episodes || 0,
    status = d.p.flags[a.id]?.status;
  return (
    <button className="poster" onClick={() => open(a.id)}>
      <span className="art">
        <Cover id={a.id} />
        {status === "Terminado" || (total > 0 && seen >= total) ? (
          <b className="badge">
            <Check /> Visto
          </b>
        ) : (
          seen > 0 &&
          total > 0 && (
            <i className="bar" style={{ width: (seen / total) * 100 + "%" }} />
          )
        )}
      </span>
      <strong title={title(a)}>{title(a)}</strong>
      <small>
        {note ||
          [
            a.startDate.year,
            formats[a.format] || a.format,
            a.episodes > 1 ? a.episodes + " ep." : "",
          ]
            .filter(Boolean)
            .join(" · ")}
      </small>
    </button>
  );
}
export function Posters({
  list,
  notes,
}: {
  list: Anime[];
  notes?: Record<number, string>;
}) {
  return list.map((a) => <Poster key={a.id} a={a} note={notes?.[a.id]} />);
}
export function Blank({
  icon,
  title,
  text,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="blank">
      {icon}
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
    </div>
  );
}

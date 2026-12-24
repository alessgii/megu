import { createContext, useContext } from "react";
import type { Anime } from "./catalog";
import type { Flag, Online, State } from "./shared";

// Lo que comparten todas las páginas.
export type App = {
  d: State;
  items: Record<number, Anime>;
  online: boolean;
  local: (key: string) => boolean;
  finished: (key: string) => boolean;
  started: (key: string) => boolean;
  // Capítulos vistos por ficha, para el avance de las portadas.
  done: Map<number, number>;
  go: (page: string) => void;
  open: (id: number) => void;
  play: (key: string, provider?: string, source?: Online) => Promise<void>;
  marathon: (id: number) => void;
  post: (op: string, body: unknown) => Promise<boolean>;
  flag: (id: number, change: Partial<Flag>) => Promise<boolean>;
  msg: (text: string) => void;
  // Fichas de AniList que aún no están en el catálogo.
  meet: (media: Anime[]) => void;
};
export const Context = createContext<App>(null!);
export const useApp = () => useContext(Context);

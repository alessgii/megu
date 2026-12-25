type Game = {
  id: string;
  record?: number;
  move?: number;
  name?: string;
  info?: string;
  action?: string;
  colors?: [string, string];
  w?: number;
  h?: number;
  size?: number;
  screen?: [number, number, number, number];
  glass?: Element;
  // Ajedrez: piezas en columna y fila, casillas de la última jugada (primero el destino) y a quién le toca.
  men?: { x: number; y: number; src: string }[];
  last?: number[][];
  turn?: string;
  flipped?: boolean;
  // Lo que dice su pantalla: última jugada y rival.
  played?: string;
  foe?: string;
  skin?: string;
  device?: string | Element | ((game: Game) => string | Element);
};
export type Shelf = {
  el: HTMLElement;
  logo: HTMLElement;
  mark: SVGElement;
  show: () => void;
  hide: () => void;
  exit: () => Promise<void>;
  screen: () => { el: HTMLElement; box: DOMRect; rect: DOMRect };
  place: (id: string) => void;
  settle: () => void;
  update: (id: string, data: Partial<Game>) => void;
  destroy: () => void;
};
export function mountArcade(options: {
  games?: Game[];
  start?: string;
  parent?: Element;
  sound?: boolean | (() => boolean);
  readonly audioContext?: AudioContext;
  onPlay?: (id: string) => void;
  onExit?: () => void;
}): Shelf;
export type { Game };

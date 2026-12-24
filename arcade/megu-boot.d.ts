export function bootMegu(options: {
  logo?: string | Element;
  mark?: string | Element | number;
  memory?: number[];
  short?: boolean;
  sound?: boolean;
  volume?: number;
  audioContext?: AudioContext;
  font?: string;
  onReveal?: () => void;
  onDone?: () => void;
}): { done: Promise<void>; skip: () => void };

import type { Scene } from "./stand";

export const devices: Record<
  string,
  {
    name: string;
    device: (scene: Partial<Scene>) => string;
    w: number;
    h: number;
    screen: [number, number, number, number];
    size: number;
  }
>;
export const logo: string;
export const esc: (s: unknown) => string;

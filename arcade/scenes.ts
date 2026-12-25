// Los arranques dibujados.
import { canal } from "./canal.ts";
import { cartucho } from "./cartucho.ts";
import type { Scene } from "./intro.ts";

export const drawn: Record<string, Scene> = { canal, cartucho };

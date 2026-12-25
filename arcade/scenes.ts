// Los arranques dibujados.
import { autoprueba } from "./autoprueba.ts";
import { canal } from "./canal.ts";
import { cartucho } from "./cartucho.ts";
import type { Scene } from "./intro.ts";

export const drawn: Record<string, Scene> = { canal, cartucho, autoprueba };

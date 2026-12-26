// El volumen del equipo. El navegador no puede cambiarlo: lo hace el servidor con wpctl o pactl.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { announce } from "../kiosko/kiosko-shell.ts";

const exec = promisify(execFile);
// Sin terminal de por medio: programa y argumentos sueltos, y respuestas siempre en inglés.
const ask = async (program: string, ...args: string[]) =>
  (
    await exec(program, args, {
      timeout: 2000,
      env: { ...process.env, LC_ALL: "C" },
    })
  ).stdout;
type Sound = { level: number; muted: boolean };
type Tool = {
  read: () => Promise<Sound>;
  level: (n: number) => Promise<unknown>;
  mute: (on: boolean) => Promise<unknown>;
};
const whole = (n: number) => {
  if (!Number.isFinite(n)) throw new Error("Respuesta ilegible");
  // Algunos equipos suben por encima del 100 %.
  return Math.min(100, Math.max(0, Math.round(n)));
};
const tools: Tool[] = [
  {
    async read() {
      const s = await ask("wpctl", "get-volume", "@DEFAULT_AUDIO_SINK@");
      return {
        level: whole(Number(/Volume:\s*([\d.]+)/.exec(s)?.[1]) * 100),
        muted: s.includes("[MUTED]"),
      };
    },
    level: (n) =>
      ask("wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", (n / 100).toFixed(2)),
    mute: (on) =>
      ask("wpctl", "set-mute", "@DEFAULT_AUDIO_SINK@", on ? "1" : "0"),
  },
  {
    async read() {
      return {
        level: whole(
          Number(
            /(\d+)%/.exec(
              await ask("pactl", "get-sink-volume", "@DEFAULT_SINK@"),
            )?.[1],
          ),
        ),
        muted: /yes/.test(
          await ask("pactl", "get-sink-mute", "@DEFAULT_SINK@"),
        ),
      };
    },
    level: (n) => ask("pactl", "set-sink-volume", "@DEFAULT_SINK@", n + "%"),
    mute: (on) =>
      ask("pactl", "set-sink-mute", "@DEFAULT_SINK@", on ? "1" : "0"),
  },
];
// Se mira cada vez: el sonido puede arrancar después que Megu.
async function find() {
  for (const tool of tools)
    try {
      return { tool, now: await tool.read() };
    } catch {}
}
const wish = z
  .strictObject({
    level: z.int().min(0).max(100).optional(),
    muted: z.boolean().optional(),
  })
  .refine((w) => w.level !== undefined || w.muted !== undefined);

// Quién puede pedirlo ya lo mira el servidor antes: solo la página de Megu, en 127.0.0.1.
export function volume(app: FastifyInstance) {
  app.get("/volumen", async (_, res) => {
    res.header("cache-control", "no-store");
    return (await find())?.now ?? { level: null };
  });
  app.post("/volumen", async (req) => {
    const { level, muted } = wish.parse(req.body),
      found = await find();
    if (!found) return { level: null };
    if (level !== undefined) await found.tool.level(level);
    if (muted !== undefined) await found.tool.mute(muted);
    const now = await found.tool.read();
    announce({ sound: now });
    return now;
  });
}

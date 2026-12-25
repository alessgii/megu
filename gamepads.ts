// Los mandos enchufados, según el sistema. El navegador los esconde hasta que se pulsa un botón:
// así Megu avisa en cuanto se conecta uno.
import fs from "node:fs";
import type { FastifyInstance } from "fastify";

// En la lista del kernel, los botones de mando empiezan en 0x130 y los de palanca en 0x120.
export function plugged(list: string) {
  return list.split("\n\n").filter((device) => {
    if (!/^H: Handlers=.*\bjs\d+/m.test(device)) return false;
    const words =
      /^B: KEY=(.*)$/m.exec(device)?.[1].trim().split(" ").reverse() || [];
    const has = (bit: number) =>
      (BigInt("0x" + (words[bit >> 6] || "0")) >> BigInt(bit & 63)) & 1n;
    return !!has(0x130) || !!has(0x120);
  }).length;
}
// Las pruebas no miran los mandos de verdad.
const source =
  process.env.MEGU_MANDOS ||
  (process.env.MEGU_TEST ? "" : "/proc/bus/input/devices");
export function gamepads(app: FastifyInstance) {
  app.get("/mandos", async (_, res) => {
    res.header("cache-control", "no-store");
    try {
      return { plugged: plugged(fs.readFileSync(source, "utf8")) };
    } catch {
      return { plugged: 0 };
    }
  });
}

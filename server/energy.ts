// Apagar y reiniciar el equipo, solo cuando Megu es la consola de la TV.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

// «1» en el mini PC; «prueba» en la laptop, donde solo se simula. Sin ella no existe.
const mode = process.env.MEGU_KIOSKO;
export const kiosk =
  mode === "1" ? "real" : mode === "prueba" ? "test" : undefined;
const order = z.strictObject({ action: z.enum(["reboot", "poweroff"]) });
export function energy(app: FastifyInstance) {
  app.post("/energia", async (req, res) => {
    const { action } = order.parse(req.body);
    if (!kiosk)
      return res
        .code(403)
        .send({ error: "Este equipo no se apaga desde Megu" });
    if (kiosk === "test") return { simulated: true };
    // systemd pide permiso a polkit; si no lo hay, falla en vez de preguntar.
    await promisify(execFile)("systemctl", ["--no-ask-password", action], {
      timeout: 15000,
    });
    return { simulated: false };
  });
}

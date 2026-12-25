// El canal entre la página de Megu y Megu Shell, que dibuja la guía por encima de todo.
// Solo existe si el equipo es la consola: sin MEGU_SHELL, Megu funciona como siempre.
import net from "node:net";
import type { ServerResponse } from "node:http";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const socket = process.env.MEGU_SHELL;
const who = z.enum(["pagina", "encima"]);
type Who = z.infer<typeof who>;
const message = z.looseObject({ type: z.string().max(40) });

const ears: Record<Who, Set<ServerResponse>> = {
  pagina: new Set(),
  encima: new Set(),
};
let up = false;
const send = (to: Who, what: object) => {
  for (const r of ears[to]) r.write("data: " + JSON.stringify(what) + "\n\n");
  return ears[to].size > 0;
};
// Un aviso corto encima de lo que haya; sin Shell no se pierde nada.
export const announce = (what: object) =>
  up && send("encima", { type: "aviso", ...what });

// Mientras el socket siga abierto, Shell está vivo. Si se cae, la página recupera su propia guía.
function follow(path: string) {
  const s = net.connect(path);
  const set = (on: boolean) => {
    if (up === on) return;
    up = on;
    send("pagina", { type: "shell", on });
  };
  s.on("connect", () => set(true));
  s.on("data", () => {});
  s.on("error", () => {});
  s.on("close", () => {
    set(false);
    setTimeout(follow, 1000, path).unref();
  });
}

export function shell(app: FastifyInstance) {
  if (!socket) return;
  follow(socket);
  app.get("/shell/:who", (req, res) => {
    const me = who.parse((req.params as any).who),
      r = res.raw;
    res.hijack();
    r.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
    });
    ears[me].add(r);
    r.write("data: " + JSON.stringify({ type: "shell", on: up }) + "\n\n");
    // Una línea vacía de vez en cuando descubre las conexiones muertas.
    const beat = setInterval(() => r.write(":\n\n"), 15000);
    r.on("close", () => {
      clearInterval(beat);
      ears[me].delete(r);
    });
  });
  // Lo que dice uno le llega al otro.
  app.post("/shell/:who", async (req) => {
    const me = who.parse((req.params as any).who),
      what = message.parse(req.body);
    return { heard: send(me === "pagina" ? "encima" : "pagina", what) };
  });
  app.addHook("preClose", async () => {
    for (const all of Object.values(ears)) for (const r of all) r.end();
  });
}

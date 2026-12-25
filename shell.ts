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
const picture = z
  .string()
  .max(600)
  .regex(/^\/(art|caratulas)\/[^\s"'\\]+$/);
const seconds = z.number().min(0).max(864e3);
// Lo que se puede pedir ahora mismo. La guía devuelve solo el «id».
const action = z.object({
  id: z.string().regex(/^[\w:.-]{1,80}$/),
  texto: z.string().trim().min(1).max(200),
  detalle: z.string().trim().min(1).max(60).optional(),
});
// Qué hay en una pantalla. Lo cuenta su página; un juego nativo no lo puede contar ella.
const context = z.object({
  app: z.enum(["anime", "arcade"]),
  titulo: z.string().trim().min(1).max(200),
  // «T2 E1»: qué episodio se está viendo.
  detalle: z.string().trim().min(1).max(60).optional(),
  // Solo imágenes que sirve Megu.
  imagen: picture.optional(),
  // Por dónde va el episodio.
  posicion: seconds.optional(),
  duracion: seconds.optional(),
  acciones: z.array(action).max(6).optional(),
  recientes: z
    .array(
      action.extend({
        imagen: picture.optional(),
        posicion: seconds.optional(),
        duracion: seconds.optional(),
      }),
    )
    .max(3)
    .optional(),
});
export type Context = z.infer<typeof context>;

// Una sesión por página abierta. La guía de Shell es de la pantalla en la que corre: solo ve esa.
type Session = { ear: ServerResponse; tv: boolean; context?: Context };
const sessions = new Map<string, Session>(),
  over = new Set<ServerResponse>();
// Si el navegador de la consola se ha abierto otra vez, cuenta el último.
const front = () => [...sessions.values()].filter((s) => s.tv).at(-1);
const write = (r: ServerResponse, what: object) =>
  r.write("data: " + JSON.stringify(what) + "\n\n");
let up = false;
const send = (to: Who, what: object) => {
  if (to === "encima") for (const r of over) write(r, what);
  else {
    const s = front();
    if (s) write(s.ear, what);
    return !!s;
  }
  return over.size > 0;
};
const seen = () => ({
  type: "contexto",
  open: !!front(),
  context: front()?.context ?? null,
});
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

const page = z.object({
  sesion: z.uuid(),
  pantalla: z.literal("consola").optional(),
});
export function shell(app: FastifyInstance) {
  if (!socket) return;
  follow(socket);
  app.get("/shell/:who", (req, res) => {
    const me = who.parse((req.params as any).who),
      r = res.raw,
      { sesion, pantalla } = me === "pagina" ? page.parse(req.query) : {};
    res.hijack();
    r.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
    });
    if (sesion) {
      const tv = pantalla === "consola";
      sessions.get(sesion)?.ear.end();
      sessions.delete(sesion);
      sessions.set(sesion, { ear: r, tv });
      // Fuera de la pantalla de Shell, la guía sigue siendo la de la propia página.
      write(r, { type: "shell", on: tv && up });
    } else {
      over.add(r);
      write(r, seen());
    }
    // Una línea vacía de vez en cuando descubre las conexiones muertas.
    const beat = setInterval(() => r.write(":\n\n"), 15000);
    r.on("close", () => {
      clearInterval(beat);
      over.delete(r);
      // Se va la página, se va lo que contó. Las demás no se enteran.
      if (!sesion || sessions.get(sesion)?.ear !== r) return;
      const mine = front() === sessions.get(sesion);
      sessions.delete(sesion);
      if (mine) send("encima", seen());
    });
  });
  // Lo que dice uno le llega al otro.
  app.post("/shell/:who", async (req, res) => {
    const me = who.parse((req.params as any).who),
      what = message.parse(req.body);
    if (me === "encima") {
      // La página no contesta: lo último que contó ya no vale.
      if (what.type === "callada") {
        const s = front();
        if (s) s.context = undefined;
        send("encima", seen());
        return { heard: !!s };
      }
      // Solo lo que esa pantalla ofrece en este momento, y nada más que su nombre.
      if (what.type === "accion") {
        const { id, n } = z
            .object({ id: action.shape.id, n: z.int() })
            .parse(what),
          c = front()?.context;
        if (
          ![...(c?.acciones || []), ...(c?.recientes || [])].some(
            (x) => x.id === id,
          )
        )
          return res.code(409).send({ error: "Eso ya no está disponible" });
        return { heard: send("pagina", { type: "accion", id, n }) };
      }
      return { heard: send("pagina", what) };
    }
    const s = sessions.get(page.parse(req.query).sesion);
    if (!s) return { heard: false };
    if (what.type === "contexto") {
      s.context = context.parse(what.context);
      if (s === front()) send("encima", seen());
      return { heard: true };
    }
    return { heard: s === front() && send("encima", what) };
  });
  app.addHook("preClose", async () => {
    for (const r of over) r.end();
    for (const s of sessions.values()) s.ear.end();
  });
}

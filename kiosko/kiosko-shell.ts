// El canal entre la página de Megu y Megu Shell, que dibuja la guía por encima de todo.
// Solo existe si el equipo es la consola: sin MEGU_SHELL, Megu funciona como siempre.
import net from "node:net";
import type { ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { natives, type Native } from "../arcade/nativos.ts";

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
// Un juego nativo delante. Solo lo pone Shell, por su socket: una página no puede.
export type Playing = {
  app: "nativo";
  id: string;
  titulo: string;
  imagen?: string;
};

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
// Con un juego nativo delante manda el suyo; al cerrarse vuelve el de la página.
let native: Playing | undefined;
const seen = () => ({
  type: "contexto",
  open: !!front(),
  context: native ?? front()?.context ?? null,
});
// Un aviso corto encima de lo que haya; sin Shell no se pierde nada.
export const announce = (what: object) =>
  up && send("encima", { type: "aviso", ...what });

// Mientras el socket siga abierto, Shell está vivo. Si se cae, la página recupera su propia guía.
let link: net.Socket | undefined;
const asked = new Map<number, (error?: string) => void>(),
  patient = new Map<number, () => void>();
let turn = 0;
// Shell contesta cuando el juego está abierto, o dice por qué no pudo.
const order = (what: object) =>
  new Promise<string | undefined>((done) => {
    if (!up || !link) return done("Megu Shell no está en marcha");
    const n = ++turn,
      end = (error?: string) => {
        clearTimeout(late);
        asked.delete(n);
        patient.delete(n);
        done(error);
      },
      wait = (ms: number) =>
        setTimeout(() => end("El juego tarda demasiado en abrirse"), ms);
    let late = wait(20000);
    asked.set(n, end);
    // La primera vez hay juegos que se preparan antes de abrirse.
    patient.set(n, () => {
      clearTimeout(late);
      late = wait(9e5);
      send("pagina", { type: "preparando", n });
    });
    link.write(JSON.stringify({ ...what, n }) + "\n");
  });
const told = z.discriminatedUnion("type", [
  // Qué juego hay delante, por su nombre; ninguno al cerrarse.
  z.object({ type: z.literal("nativo"), id: z.string().max(200).nullable() }),
  z.object({ type: z.literal("espera"), n: z.int() }),
  z.object({
    type: z.literal("hecho"),
    n: z.int(),
    error: z.string().max(200).optional(),
  }),
]);
function follow(path: string, find: (id: string) => Native | undefined) {
  const s = net.connect(path);
  const put = (id: string | null) => {
    const g = id ? find(id) : undefined;
    if (!g && !native) return;
    native = g && {
      app: "nativo",
      id: g.id,
      titulo: g.title,
      ...(g.cover && { imagen: face(g) }),
    };
    send("encima", seen());
    // La página de debajo deja de atender al mando mientras tanto.
    send("pagina", { type: "nativo", on: !!native });
  };
  const set = (on: boolean) => {
    if (up === on) return;
    up = on;
    send("pagina", { type: "shell", on });
  };
  s.on("connect", () => {
    link = s;
    set(true);
  });
  let rest = "";
  s.setEncoding("utf8");
  s.on("data", (part: string) => {
    const all = (rest + part).split("\n");
    rest = all.pop()!.slice(0, 4096);
    for (const line of all)
      try {
        const what = told.parse(JSON.parse(line));
        if (what.type === "nativo") put(what.id);
        else if (what.type === "espera") patient.get(what.n)?.();
        else asked.get(what.n)?.(what.error);
      } catch {}
  });
  s.on("error", () => {});
  s.on("close", () => {
    if (link === s) link = undefined;
    // Sin Shell tampoco hay juego: era suyo.
    put(null);
    for (const end of [...asked.values()]) end("Megu Shell se ha cerrado");
    set(false);
    setTimeout(follow, 1000, path, find).unref();
  });
}

const page = z.object({
  sesion: z.uuid(),
  pantalla: z.literal("consola").optional(),
});
const face = (g: Native) =>
  "/caratulas/" +
  g.id.split("/").map(encodeURIComponent).join("/") +
  "?v=" +
  g.cover!.v;
export function shell(app: FastifyInstance, data: string) {
  const games = natives(data);
  app.get("/nativos", async () =>
    games.list().map((g) => ({
      id: g.id,
      titulo: g.title,
      ...(g.cover && { imagen: face(g) }),
    })),
  );
  // El navegador solo dice cuál. Qué disco es y dónde está lo sabe el servidor.
  app.post("/nativos/abrir", async (req, res) => {
    const { id, nueva } = z
        .object({ id: z.string().max(200), nueva: z.boolean().optional() })
        .parse(req.body),
      g = games.find(id);
    if (!g) return res.code(404).send({ error: "Ese juego ya no está" });
    // En una computadora sin Shell se ven, pero no hay quien los abra.
    if (!socket)
      return res
        .code(409)
        .send({ error: "Este juego se abre en la consola de la tele" });
    const error = await order({
      type: "abrir",
      id: g.id,
      disco: g.disc,
      ...(g.port && { programa: g.port }),
      titulo: g.title,
      nueva: !!nueva,
    });
    if (error) return res.code(409).send({ error });
    return { ok: true };
  });
  for (const system of ["ps1", "n64"])
    app.get(`/caratulas/${system}/:file`, async (req, res) => {
      const { file } = req.params as { file: string },
        cover = games.find(system + "/" + file)?.cover;
      if (!cover)
        return res.code(404).send({ error: "Ese juego no tiene portada" });
      // La dirección lleva la versión: si cambia la imagen, se pide otra.
      return res
        .type(cover.type)
        .header("cache-control", "private, max-age=31536000, immutable")
        .send(createReadStream(cover.file));
    });
  if (!socket) return;
  follow(socket, games.find);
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
      if (tv && native) write(r, { type: "nativo", on: true });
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

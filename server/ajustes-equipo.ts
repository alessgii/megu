// Los ajustes del equipo cuando Megu es la consola de la TV: red, mandos, pantalla, USB y versión.
// En modo de prueba todo es de mentira: probar la consola en la laptop no toca su Wi-Fi.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import os from "node:os";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { kiosk } from "./energy.ts";

const exec = promisify(execFile);
// Sin terminal de por medio, y respuestas siempre en inglés.
const ask = async (program: string, args: string[], timeout = 15000) =>
  (
    await exec(program, args, {
      timeout,
      maxBuffer: 4e6,
      env: { ...process.env, LC_ALL: "C.UTF-8", LANGUAGE: "C" },
    })
  ).stdout;
class Problem extends Error {}

export type Net = {
  ssid: string;
  signal: number;
  locked: boolean;
  on: boolean;
  // Las de empresa piden usuario: aquí no se pueden poner.
  hard: boolean;
};
export function networks(text: string): Net[] {
  const best = new Map<string, Net>();
  for (const line of text.split("\n")) {
    const [on, signal, security, ...rest] = line
        .split(/(?<!\\):/)
        .map((s) => s.replace(/\\(.)/g, "$1")),
      ssid = rest.join(":");
    if (!ssid) continue;
    const net = {
        ssid,
        signal: Number(signal) || 0,
        locked: !!security && security !== "--",
        on: on === "*",
        hard: /802\.1X/.test(security),
      },
      old = best.get(ssid);
    if (!old || net.on || (!old.on && net.signal > old.signal))
      best.set(ssid, net);
  }
  return [...best.values()].sort(
    (a, b) => +b.on - +a.on || b.signal - a.signal,
  );
}
const wifi = {
  list: async (look: boolean) =>
    networks(
      await ask(
        "nmcli",
        [
          ..."-t -f IN-USE,SIGNAL,SECURITY,SSID device wifi list --rescan".split(
            " ",
          ),
          look ? "yes" : "auto",
        ],
        25000,
      ),
    ),
  async join(ssid: string, password: string) {
    const known = async () =>
        (await ask("nmcli", ["-t", "-f", "NAME", "connection", "show"]))
          .split("\n")
          .includes(ssid.replace(/([\\:])/g, "\\$1")),
      before = await known();
    try {
      await ask(
        "nmcli",
        [
          ..."--wait 30 device wifi connect".split(" "),
          ssid,
          ...(password ? ["password", password] : []),
        ],
        40000,
      );
    } catch (e: any) {
      // Una red a medias, con la clave mala, estorbaría en el siguiente intento.
      if (!before && (await known().catch(() => false)))
        await ask("nmcli", ["connection", "delete", "id", ssid]).catch(
          () => {},
        );
      throw new Problem(
        /secrets|password|802-11-wireless-security/i.test(e.stderr || "")
          ? "La clave no es correcta."
          : "No se pudo conectar. Acerca el equipo al router o prueba otra vez.",
      );
    }
  },
};

export type Pad = { mac: string; name: string; paired: boolean; on: boolean };
const devices = (text: string) =>
  new Map(
    [...text.matchAll(/^Device ((?:[0-9A-F]{2}:){5}[0-9A-F]{2}) (.+)$/gm)].map(
      (m) => [m[1], m[2].trim()] as const,
    ),
  );
export function nearby(all: string, paired: string, on: string): Pad[] {
  const mine = devices(paired),
    live = devices(on);
  return (
    [...new Map([...devices(all), ...mine])]
      // Sin nombre solo se ve su dirección: suele ser el teléfono de alguien.
      .filter(([mac, name]) => name.replaceAll("-", ":") !== mac)
      .map(([mac, name]) => ({
        mac,
        name,
        paired: mine.has(mac),
        on: live.has(mac),
      }))
      .sort(
        (a, b) =>
          +b.on - +a.on ||
          +b.paired - +a.paired ||
          a.name.localeCompare(b.name, "es"),
      )
  );
}
let searching = 0;
const bluetooth = {
  async list() {
    const [all, paired, on] = await Promise.all(
      [["devices"], ["devices", "Paired"], ["devices", "Connected"]].map((a) =>
        ask("bluetoothctl", a, 5000),
      ),
    );
    return nearby(all, paired, on);
  },
  // Sigue buscando mientras se elige: al dejar de buscar, lo encontrado se olvida enseguida.
  search() {
    if (Date.now() < searching) return;
    searching = Date.now() + 60000;
    void ask("bluetoothctl", ["power", "on"], 5000)
      .then(() => ask("bluetoothctl", ["--timeout", "60", "scan", "on"], 65000))
      .catch(() => (searching = 0));
  },
  async join(mac: string) {
    const step = (...args: string[]) =>
      ask(
        "bluetoothctl",
        ["--agent", "NoInputNoOutput", "--timeout", "25", ...args, mac],
        30000,
      );
    const mine = (await bluetooth.list()).find((p) => p.mac === mac);
    try {
      if (!mine?.paired) await step("pair");
      await step("trust");
      await step("connect");
    } catch {}
    // bluetoothctl no siempre falla cuando falla: se mira si ha quedado.
    if (!(await bluetooth.list()).some((p) => p.mac === mac && p.on))
      throw new Problem(
        "No contestó. Ponlo en modo de vincular (la luz parpadea deprisa) y repite.",
      );
  },
  forget: (mac: string) => ask("bluetoothctl", ["remove", mac], 8000),
};

// La memoria USB se monta solo mientras se usa, y se suelta escrita del todo.
type Block = {
  path: string;
  label: string | null;
  size: string;
  fstype: string | null;
  type: string;
  tran: string | null;
  mountpoint: string | null;
  children?: Block[];
};
export type Stick = { id: string; name: string; mounted?: string };
export function sticks(json: string): Stick[] {
  const found: Stick[] = [];
  const walk = (list: Block[], usb: boolean) => {
    for (const b of list) {
      const mine = usb || b.tran === "usb";
      if (mine && b.fstype && !b.children?.length && b.fstype !== "swap")
        found.push({
          id: b.path,
          name: (b.label || "Memoria USB") + " · " + b.size,
          mounted: b.mountpoint || undefined,
        });
      walk(b.children || [], mine);
    }
  };
  walk((JSON.parse(json) as { blockdevices: Block[] }).blockdevices, false);
  return found;
}
const stickList = async () =>
  sticks(
    await ask("lsblk", [
      "-J",
      "--tree",
      "-o",
      "PATH,LABEL,SIZE,FSTYPE,TYPE,TRAN,MOUNTPOINT",
    ]),
  );
async function plugged<T>(id: string, run: (dir: string) => Promise<T>) {
  const s = (await stickList()).find((x) => x.id === id);
  if (!s) throw new Problem("Esa memoria ya no está.");
  let dir = s.mounted;
  if (!dir) {
    await ask("udisksctl", ["mount", "--no-user-interaction", "-b", id]).catch(
      () => {
        throw new Problem("No se pudo leer la memoria USB.");
      },
    );
    dir = (await stickList()).find((x) => x.id === id)?.mounted;
    if (!dir) throw new Problem("No se pudo leer la memoria USB.");
  }
  try {
    return await run(dir);
  } finally {
    if (!s.mounted)
      // Al soltarla se escribe lo que falte: puede tardar en memorias lentas.
      await ask(
        "udisksctl",
        ["unmount", "--no-user-interaction", "-b", id],
        120000,
      ).catch(() => {});
  }
}

const screen = z.object({
  scale: z.union([z.literal(100), z.literal(125), z.literal(150)]),
  mode: z.enum(["1080", "tele"]),
});
export type Screen = z.infer<typeof screen>;
export const usual: Screen = { scale: 125, mode: "1080" };
// Líneas sueltas: lo lee kiosko/sesion/navegador antes de abrir la pantalla.
export const written = (s: Screen) => `escala=${s.scale}\nmodo=${s.mode}\n`;
export function screenOf(text: string): Screen {
  const s = screen.safeParse({
    scale: Number(/^escala=(\d+)$/m.exec(text)?.[1]),
    mode: /^modo=(\w+)$/m.exec(text)?.[1],
  });
  return s.success ? s.data : usual;
}

function heat() {
  const root = "/sys/class/hwmon";
  try {
    for (const d of fs.readdirSync(root)) {
      const read = (f: string) =>
        fs.readFileSync(path.join(root, d, f), "utf8").trim();
      if (/^(coretemp|k10temp|cpu_thermal)$/.test(read("name")))
        return Math.round(Number(read("temp1_input")) / 1000);
    }
  } catch {}
}
export function version() {
  try {
    return z
      .object({ commit: z.string(), date: z.string() })
      .parse(JSON.parse(fs.readFileSync("version.json", "utf8")));
  } catch {}
}

// Lo que se enseña en modo de prueba.
const demo = {
  nets: [
    { ssid: "Casa", signal: 82, locked: true, on: true, hard: false },
    { ssid: "Casa 5G", signal: 64, locked: true, on: false, hard: false },
    { ssid: "Vecinos", signal: 31, locked: true, on: false, hard: false },
  ] as Net[],
  pads: [
    {
      mac: "00:11:22:33:44:55",
      name: "Mando de prueba",
      paired: true,
      on: true,
    },
    { mac: "00:11:22:33:44:66", name: "Otro mando", paired: false, on: false },
  ] as Pad[],
};
export type Copies = {
  // Guarda perfiles y partidas en esa carpeta y dice qué ha llevado.
  save: (dir: string) => Promise<string>;
  list: (dir: string) => string[];
  restore: (dir: string, name: string) => Promise<string>;
  games: (dir: string) => Promise<number>;
};
export function consola(app: FastifyInstance, data: string, copies: Copies) {
  if (!kiosk) return;
  const file = path.join(data, "pantalla"),
    real = kiosk === "real";
  const saved = () => {
    try {
      return screenOf(fs.readFileSync(file, "utf8"));
    } catch {
      return usual;
    }
  };
  // Un fallo con nombre se enseña tal cual; lo demás, sin detalles.
  const handle =
    (run: (body: unknown) => unknown) =>
    async (req: { body?: unknown }, res: any) => {
      try {
        return ((await run(req.body)) as object) ?? { ok: true };
      } catch (e: any) {
        if (e instanceof z.ZodError) throw e;
        if (!(e instanceof Problem)) console.error("Consola ·", e.message);
        return res.code(409).send({
          error:
            e instanceof Problem
              ? e.message
              : e.code === "ENOENT"
                ? "A este equipo le falta un programa para hacerlo."
                : "No se pudo hacer. Prueba otra vez.",
        });
      }
    };
  let busy = false;
  // De una en una: son lentas y se estorbarían.
  const alone = async <T>(run: () => Promise<T>) => {
    if (busy) throw new Problem("Espera a que termine lo anterior.");
    busy = true;
    try {
      return await run();
    } finally {
      busy = false;
    }
  };
  const note = path.join(data, "actualizacion.json");
  app.get("/consola", async () => ({
    screen: saved(),
    heat: heat(),
    memory: { free: os.freemem(), size: os.totalmem() },
    version: version(),
    updated: (() => {
      try {
        return JSON.parse(fs.readFileSync(note, "utf8"));
      } catch {}
    })(),
  }));
  app.post(
    "/consola/pantalla",
    handle(async (body) => {
      const wanted = screen.parse(body);
      fs.writeFileSync(file + ".tmp", written(wanted));
      fs.renameSync(file + ".tmp", file);
      if (!real) return { simulated: true };
      // Se contesta antes de que la página desaparezca un momento.
      setTimeout(
        () =>
          void ask("systemctl", [
            "--user",
            "--no-block",
            "restart",
            "megu-navegador.service",
          ]).catch((e) => console.error("Consola ·", e.message)),
        400,
      );
      return { ok: true };
    }),
  );
  app.get(
    "/consola/wifi",
    handle(() => (real ? wifi.list(false) : demo.nets)),
  );
  app.post(
    "/consola/wifi",
    handle((body) => {
      const { ssid, password, look } = z
        .object({
          ssid: z.string().min(1).max(32).optional(),
          password: z.string().max(63).default(""),
          look: z.boolean().optional(),
        })
        .parse(body);
      return alone(async () => {
        if (look) return real ? wifi.list(true) : demo.nets;
        if (!ssid) throw new Problem("Elige una red.");
        // Una clave de Wi-Fi tiene ocho letras o más: no hace falta esperar para saberlo.
        if (password && password.length < 8)
          throw new Problem("La clave tiene al menos ocho letras.");
        if (real) await wifi.join(ssid, password);
        else for (const n of demo.nets) n.on = n.ssid === ssid;
        return real ? wifi.list(false) : demo.nets;
      });
    }),
  );
  app.get(
    "/consola/mandos",
    handle(() => (real ? bluetooth.list() : demo.pads)),
  );
  app.post(
    "/consola/mandos",
    handle((body) => {
      const { action, mac } = z
        .object({
          action: z.enum(["buscar", "unir", "quitar"]),
          mac: z
            .string()
            .regex(/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/)
            .default("00:00:00:00:00:00"),
        })
        .parse(body);
      if (action === "buscar") {
        if (real) bluetooth.search();
        return { ok: true };
      }
      return alone(async () => {
        if (!real) {
          for (const p of demo.pads)
            if (p.mac === mac) p.paired = p.on = action === "unir";
          return demo.pads;
        }
        await (action === "unir" ? bluetooth.join(mac) : bluetooth.forget(mac));
        return bluetooth.list();
      });
    }),
  );
  // En prueba, una carpeta de los datos hace de memoria USB.
  const fake = path.join(data, "usb-de-prueba"),
    inside = <T>(id: string, run: (dir: string) => Promise<T>) => {
      if (real) return plugged(id, run);
      fs.mkdirSync(fake, { recursive: true });
      return run(fake);
    };
  app.get(
    "/consola/usb",
    handle(() =>
      real ? stickList() : [{ id: "/dev/prueba", name: "USB de prueba" }],
    ),
  );
  app.post(
    "/consola/usb",
    handle((body) => {
      const { id, action, copy } = z
        .object({
          id: z.string().startsWith("/dev/").max(80),
          action: z.enum(["mirar", "guardar", "recuperar", "actualizar"]),
          copy: z.string().max(80).optional(),
        })
        .parse(body);
      return alone(() =>
        inside(id, async (dir) => {
          const pack = path.join(dir, "megu-consola");
          if (action === "mirar") {
            let next: unknown;
            try {
              next = JSON.parse(
                fs.readFileSync(path.join(pack, "version.json"), "utf8"),
              );
            } catch {}
            return {
              copies: copies.list(path.join(dir, "Megu")),
              update: next,
            };
          }
          if (action === "guardar")
            return { text: await copies.save(path.join(dir, "Megu")) };
          if (action === "recuperar") {
            if (!copy || !copies.list(path.join(dir, "Megu")).includes(copy))
              throw new Problem("Esa copia ya no está.");
            return {
              text: await copies.restore(path.join(dir, "Megu"), copy),
            };
          }
          const parts = ["megu.tar.gz", "dist.tar.gz"].map((n) =>
            path.join(pack, "programa", n),
          );
          if (!parts.every((f) => fs.existsSync(f)))
            throw new Problem("En esa memoria no hay ninguna versión de Megu.");
          const games = await copies.games(pack);
          if (!real) return { simulated: true, games };
          const to = path.join(os.homedir(), ".actualizacion");
          fs.rmSync(to, { recursive: true, force: true });
          fs.mkdirSync(to, { mode: 0o700 });
          for (const f of parts)
            await fs.promises.copyFile(f, path.join(to, path.basename(f)));
          fs.rmSync(note, { force: true });
          // Lo cambia el sistema: Megu no puede escribir en su propio programa.
          setTimeout(
            () =>
              void ask("systemctl", [
                "--no-ask-password",
                "--no-block",
                "start",
                "megu-actualizar.service",
              ]).catch((e) => {
                console.error("Consola ·", e.message);
                fs.writeFileSync(
                  note,
                  JSON.stringify({
                    ok: false,
                    text: "No se pudo empezar la actualización.",
                  }),
                );
              }),
            800,
          );
          return { started: true, games };
        }),
      );
    }),
  );
}

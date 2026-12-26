// Juegos de consola para Megu Arcade: archivos que pone cada uno, sus partidas y los motores.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { inflateRawSync } from "node:zlib";
import type { FastifyInstance } from "fastify";
import { boxart } from "./boxart.ts";
import { natives } from "./nativos.ts";

export type System = "super" | "advance" | "neo";
const kinds: Record<string, System> = {
  ".sfc": "super",
  ".smc": "super",
  ".fig": "super",
  ".gb": "advance",
  ".gbc": "advance",
  ".gba": "advance",
  ".zip": "neo",
};
export const systemOf = (file: string) =>
  kinds[path.extname(file).toLowerCase()];
// Un nombre de archivo y nada más: ni carpetas ni ocultos.
export const proper = (name: string) =>
  name.length <= 160 &&
  /^[\p{L}\p{N}_(\[][^\/\\:*?"<>|\u0000-\u001f]*$/u.test(name) &&
  !!systemOf(name);

// Una carpeta por consola dentro de roms/.
export const folders: Record<System, string> = {
  super: "snes",
  advance: "gba",
  neo: "neogeo",
};
const all = Object.keys(folders) as System[];

class Bad extends Error {
  statusCode = 400;
}
// Lo justo de ZIP para sacar un cartucho: índice al final y entradas sin cifrar.
export function entries(zip: Buffer) {
  let end = zip.length - 22;
  const least = Math.max(0, end - 65535);
  while (end >= least && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < least) throw new Bad("El ZIP está dañado o incompleto");
  let at = zip.readUInt32LE(end + 16);
  const list: { name: string; size: number; read: () => Buffer }[] = [];
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50)
      throw new Bad("El ZIP está dañado o incompleto");
    const method = zip.readUInt16LE(at + 10),
      packed = zip.readUInt32LE(at + 20),
      size = zip.readUInt32LE(at + 24),
      long = zip.readUInt16LE(at + 28),
      head = zip.readUInt32LE(at + 42);
    list.push({
      name: zip.toString("utf8", at + 46, at + 46 + long),
      size,
      read() {
        const from =
            head +
            30 +
            zip.readUInt16LE(head + 26) +
            zip.readUInt16LE(head + 28),
          raw = zip.subarray(from, from + packed);
        if (method === 0) return Buffer.from(raw);
        if (method !== 8)
          throw new Bad("El ZIP usa una compresión no admitida");
        return inflateRawSync(raw, { maxOutputLength: size || 1 });
      },
    });
    at += 46 + long + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return list;
}

// Los motores son de libretro y no van en el repositorio: se bajan una vez, con la huella comprobada.
const release = "1.22.2-1",
  sources = [
    `https://cdn.jsdelivr.net/gh/arianrhodsandlot/retroarch-emscripten-build@${release}/retroarch/`,
    `https://raw.githubusercontent.com/arianrhodsandlot/retroarch-emscripten-build/v${release}/retroarch/`,
  ];
export const cores: Record<string, string> = {
  snes9x: "ba5038fdf4cdc30cd4db137271f2b36d00c62ce5f7aa584c8ecb3877f4ef9eb6",
  mgba: "e2fc20e2a01f3d1473a57bbb6f288a6a1f6a21708f6c083ff4afb59bc8c51898",
  fbneo: "46eb59f0de32932168d3d193fb917e05941e40fef0dcf6c15689433133f79735",
};

const limits = { rom: 256e6, save: 16e6, cover: 12e6 };
export async function consoles(app: FastifyInstance, data: string) {
  const roms = path.resolve(data, "roms"),
    saves = path.resolve(data, "roms/partidas"),
    motors = path.resolve(data, "cores"),
    art = boxart(data);
  // A la vista desde el principio, para quien prefiera copiar los archivos.
  for (const s of all)
    fs.mkdirSync(path.join(roms, folders[s]), { recursive: true });
  const loading = new Map<string, { done: number; job: Promise<void> }>();
  const ready = (core: string) =>
    fs.existsSync(path.join(motors, release, core + "_libretro.wasm"));
  async function fetchCore(core: string, state: { done: number }) {
    let zip: Buffer | undefined, fault: unknown;
    for (const from of sources)
      try {
        const r = await fetch(from + core + "_libretro.zip");
        if (!r.ok || !r.body) throw new Error("HTTP " + r.status);
        const total = Number(r.headers.get("content-length")) || 0,
          parts: Uint8Array[] = [];
        let got = 0;
        const reader = r.body.getReader();
        for (;;) {
          // Si se queda parado medio minuto se prueba con la otra dirección.
          let timer: NodeJS.Timeout;
          const { done, value } = await Promise.race([
            reader.read(),
            new Promise<never>((_, no) => {
              timer = setTimeout(() => no(new Error("Sin respuesta")), 30000);
            }),
          ]).finally(() => clearTimeout(timer));
          if (done) break;
          parts.push(value);
          got += value.length;
          if (total) state.done = got / total;
          if (got > 60e6) throw new Error("Demasiado grande");
        }
        const all = Buffer.concat(parts);
        if (createHash("sha256").update(all).digest("hex") !== cores[core])
          throw new Error("La huella no coincide");
        zip = all;
        break;
      } catch (e) {
        fault = e;
      }
    if (!zip) {
      console.error("Motor", core, "·", fault);
      throw Object.assign(
        new Error("No se pudo descargar el motor. Revisa la conexión."),
        { statusCode: 502 },
      );
    }
    const dir = path.join(motors, release);
    fs.mkdirSync(dir, { recursive: true });
    // El .wasm al final: su presencia indica que está completo.
    for (const kind of ["js", "wasm"]) {
      const file = core + "_libretro." + kind,
        entry = entries(zip).find((e) => e.name === file);
      if (!entry) throw new Error("Falta " + file);
      fs.writeFileSync(path.join(dir, file + ".tmp"), entry.read());
      fs.renameSync(path.join(dir, file + ".tmp"), path.join(dir, file));
    }
  }
  const ensure = (core: string) => {
    if (ready(core)) return Promise.resolve();
    let now = loading.get(core);
    if (!now) {
      const state = { done: 0, job: Promise.resolve() };
      state.job = fetchCore(core, state).finally(() => loading.delete(core));
      loading.set(core, state);
      now = state;
    }
    return now.job;
  };

  // El marco del emulador es la única página que Megu mete dentro de otra.
  app.addHook("onRequest", async (req, res) => {
    if (req.url.split("?")[0] === "/emu.html")
      res.header(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'",
      );
  });
  app.addContentTypeParser(
    "application/octet-stream",
    (_req: unknown, body: Readable, done: (e: null, b: Readable) => void) =>
      done(null, body),
  );
  const store = async (body: Readable, to: string, most: number) => {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const tmp = to + "." + process.hrtime.bigint() + ".tmp";
    let size = 0;
    try {
      await pipeline(
        body,
        async function* (from) {
          for await (const part of from) {
            size += part.length;
            if (size > most) throw new Bad("El archivo es demasiado grande");
            yield part;
          }
        },
        // Con `flush` está en el disco antes de sustituir lo anterior: un apagón no la vacía.
        fs.createWriteStream(tmp, { flush: true }),
      );
      if (!size) throw new Bad("El archivo está vacío");
      return tmp;
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      throw e;
    }
  };
  const cartridge = (zip: Buffer) => {
    const rom = entries(zip).find((e) => {
      const kind = !e.name.endsWith("/") && systemOf(e.name);
      return kind && kind !== "neo";
    });
    if (rom && (!proper(path.basename(rom.name)) || rom.size > 64e6))
      throw new Bad("Ese archivo no es un juego compatible");
    return rom;
  };
  const place = (p: unknown) => {
    const { system } = p as { system: System };
    if (!all.includes(system)) throw new Bad("Consola desconocida");
    return folders[system];
  };
  const at = (p: unknown) => path.join(roms, place(p), named(p));
  const named = (p: unknown) => {
    const { file } = p as { file: string };
    if (!proper(file)) throw new Bad("Ese archivo no es un juego compatible");
    return file;
  };
  const files = (dir: string) =>
    (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [])
      .filter((f) => f.isFile() && proper(f.name))
      .map((f) => ({
        name: f.name,
        stat: fs.statSync(path.join(dir, f.name)),
      }));
  // Lo que se deje suelto en roms/ se lleva a la carpeta de su consola.
  function tidy() {
    for (const { name, stat } of files(roms)) {
      // Puede que aún se esté copiando.
      if (Date.now() - stat.mtimeMs < 3000) continue;
      try {
        const from = path.join(roms, name);
        let system = systemOf(name);
        if (system === "neo") {
          const rom = cartridge(fs.readFileSync(from));
          if (rom) system = systemOf(rom.name);
        }
        const to = path.join(roms, folders[system], name);
        if (!fs.existsSync(to)) fs.renameSync(from, to);
      } catch {}
    }
  }
  // Con qué nombre lo recibe el motor. Dentro de un ZIP de cartucho, el del juego que lleva.
  const opened = new Map<string, string>();
  function plays(system: System, name: string, stamp: string) {
    if (system === "neo")
      return systemOf(name) === "neo" ? name.toLowerCase() : "";
    const kind = systemOf(name);
    if (kind !== "neo") return kind === system ? name : "";
    const file = path.join(roms, folders[system], name),
      id = file + stamp;
    if (!opened.has(id)) {
      let inside = "";
      try {
        const rom = cartridge(fs.readFileSync(file));
        if (rom && systemOf(rom.name) === system)
          inside = path.basename(rom.name);
      } catch {}
      opened.set(id, inside);
    }
    return opened.get(id)!;
  }
  const { roms: discs } = natives(data);
  const list = () => {
    tidy();
    const carts = all.flatMap((system) =>
      files(path.join(roms, folders[system])).flatMap(({ name, stat }) => {
        const as = plays(system, name, ":" + stat.size + ":" + stat.mtimeMs),
          left = path.join(saves, folders[system], name + ".state");
        return as
          ? [
              {
                file: name,
                as,
                system,
                size: stat.size,
                // Cuándo se dejó a medias, si se dejó.
                left: fs.existsSync(left) ? fs.statSync(left).mtimeMs : 0,
                ...(as !== "neogeo.zip" &&
                  art.of({ system, file: name, as, where: folders[system] })),
              },
            ]
          : [];
      }),
    );
    return [...carts, ...discs()].sort((a, b) =>
      a.file.localeCompare(b.file, "es", { numeric: true }),
    );
  };
  app.get("/roms", async () => list());
  app.get("/roms/:system/:file", async (req, res) => {
    const file = at(req.params),
      { system } = req.params as { system: System };
    if (!fs.existsSync(file))
      return res.code(404).send({ error: "Ese juego ya no está" });
    if (system !== "neo" && systemOf(file) === "neo") {
      const rom = cartridge(fs.readFileSync(file));
      if (!rom) throw new Bad("Ese ZIP no lleva ningún juego dentro");
      return res.type("application/octet-stream").send(rom.read());
    }
    return res
      .type("application/octet-stream")
      .header("content-length", fs.statSync(file).size)
      .send(fs.createReadStream(file));
  });
  app.put(
    "/roms/:file",
    { bodyLimit: limits.rom },
    async (req): Promise<object> => {
      let file = named(req.params);
      const tmp = await store(
        req.body as Readable,
        path.join(roms, file),
        limits.rom,
      );
      try {
        // Un cartucho comprimido se guarda suelto; los ZIP de Neo Geo se usan tal cual.
        if (systemOf(file) === "neo") {
          const rom = cartridge(fs.readFileSync(tmp));
          if (rom) {
            file = path.basename(rom.name);
            fs.writeFileSync(tmp, rom.read());
          } else file = file.toLowerCase();
        }
        fs.renameSync(tmp, path.join(roms, folders[systemOf(file)], file));
      } finally {
        fs.rmSync(tmp, { force: true });
      }
      return { file, system: systemOf(file) };
    },
  );
  // Quita el juego; sus partidas se quedan por si vuelve.
  app.delete("/roms/:system/:file", async (req) => {
    fs.rmSync(at(req.params), { force: true });
    return { ok: true };
  });
  const kept = (p: unknown) => {
    const { kind } = p as { kind: string };
    if (!["srm", "state"].includes(kind)) throw new Bad("Partida no válida");
    return path.join(saves, place(p), named(p) + "." + kind);
  };
  app.get("/partidas/:system/:file/:kind", async (req, res) => {
    const file = kept(req.params);
    if (!fs.existsSync(file)) return res.code(204).send();
    return res.type("application/octet-stream").send(fs.readFileSync(file));
  });
  app.put(
    "/partidas/:system/:file/:kind",
    { bodyLimit: limits.save },
    async (req) => {
      const file = kept(req.params);
      fs.renameSync(await store(req.body as Readable, file, limits.save), file);
      return { ok: true };
    },
  );
  app.delete("/partidas/:system/:file/state", async (req) => {
    fs.rmSync(kept({ ...(req.params as object), kind: "state" }), {
      force: true,
    });
    return { ok: true };
  });
  // La portada de un juego: la encontrada o la que se haya puesto a mano.
  const face = (p: unknown) => place(p) + "/" + named(p);
  app.get("/caratulas/:system/:file", async (req, res) => {
    const p = art.read(face(req.params));
    if (!p) return res.code(404).send({ error: "Ese juego no tiene portada" });
    // La dirección lleva la versión: al cambiarla se pide otra.
    return res
      .type(p.type)
      .header("cache-control", "private, max-age=31536000, immutable")
      .send(fs.createReadStream(p.file));
  });
  app.put(
    "/caratulas/:system/:file",
    { bodyLimit: limits.cover },
    async (req) => {
      const key = face(req.params),
        tmp = await store(
          req.body as Readable,
          path.join(data, "caratulas", "nueva"),
          limits.cover,
        );
      try {
        if (!fs.existsSync(at(req.params)))
          throw new Bad("Ese juego ya no está");
        if (!art.put(key, fs.readFileSync(tmp)))
          throw new Bad("La portada debe ser una imagen PNG, JPG o WebP");
      } finally {
        fs.rmSync(tmp, { force: true });
      }
      return { ok: true };
    },
  );
  app.delete("/caratulas/:system/:file", async (req) => {
    art.drop(face(req.params));
    return { ok: true };
  });
  const known = (p: unknown) => {
    const { core } = p as { core: string };
    if (!cores[core]) throw new Bad("Motor desconocido");
    return core;
  };
  app.get("/motor/:core", async (req) => {
    const core = known(req.params);
    return {
      release,
      ready: ready(core),
      done: loading.get(core)?.done ?? 0,
      busy: loading.has(core),
    };
  });
  app.get("/motor/:core/" + release + "/:file", async (req, res) => {
    const core = known(req.params),
      { file } = req.params as { file: string },
      kind = file.split(".").at(-1)!;
    if (file !== core + "_libretro." + kind || !["js", "wasm"].includes(kind))
      throw new Bad("Motor desconocido");
    await ensure(core);
    return (
      res
        .type(kind === "js" ? "text/javascript" : "application/wasm")
        // La dirección lleva la versión: no hace falta volver a pedirlo.
        .header("cache-control", "public, max-age=31536000, immutable")
        .send(fs.createReadStream(path.join(motors, release, file)))
    );
  });
}

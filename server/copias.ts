// Perfiles y partidas en una memoria USB, y de vuelta. Nada se pierde al recuperar: lo que había
// se guarda antes en data/copias.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { saves } from "../arcade/saves.ts";

const safe = (name: string) =>
  name.replace(/[^\p{L}\d]+/gu, "-").slice(0, 40) || "perfil";
const two = (n: number) => String(n).padStart(2, "0");
const stamp = (d = new Date()) =>
  `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`;
const shape = /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}$/;
const count = (n: number, one: string, many: string) =>
  n + " " + (n === 1 ? one : many);

export function copies(
  data: string,
  profiles: () => { name: string; body: object }[],
  // Mezcla un perfil leído con el del mismo nombre, o lo crea.
  accept: (input: unknown) => void,
) {
  const games = saves(data),
    root = path.resolve(data, "roms/partidas");
  // Con otro nombre hasta que está entera y en el disco.
  function write(dir: string, name: string) {
    const partial = path.join(dir, ".copiando");
    fs.rmSync(partial, { recursive: true, force: true });
    fs.mkdirSync(path.join(partial, "perfiles"), { recursive: true });
    const people = profiles(),
      list = games.list();
    people.forEach((p, i) =>
      fs.writeFileSync(
        path.join(partial, "perfiles", i + 1 + "-" + safe(p.name) + ".json"),
        JSON.stringify(p.body),
        { flush: true },
      ),
    );
    for (const s of list) {
      const to = path.join(partial, "partidas", s.name);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, fs.readFileSync(path.join(root, s.name)), {
        flush: true,
      });
    }
    fs.renameSync(partial, path.join(dir, name));
    return (
      count(people.length, "perfil", "perfiles") +
      " y " +
      count(list.length, "archivo de partidas", "archivos de partidas")
    );
  }
  const list = (dir: string) =>
    (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
      .filter((n) => shape.test(n))
      .sort()
      .reverse();
  return {
    list,
    save: async (dir: string) => "Guardado: " + write(dir, stamp()) + ".",
    async restore(dir: string, name: string) {
      const from = path.join(dir, name),
        people = path.join(from, "perfiles"),
        kept = path.join(from, "partidas");
      // Primero se lee todo: si la copia está dañada no se cambia nada.
      const read = (fs.existsSync(people) ? fs.readdirSync(people).sort() : [])
        .filter((f) => f.endsWith(".json") && !f.startsWith("."))
        .map((f) => JSON.parse(fs.readFileSync(path.join(people, f), "utf8")));
      const files = saves(data).list(kept);
      if (!read.length && !files.length) throw Error("La copia está vacía");
      const before = path.join(data, "copias", "antes-usb");
      fs.mkdirSync(before, { recursive: true, mode: 0o700 });
      write(before, stamp());
      for (const old of list(before).slice(5))
        fs.rmSync(path.join(before, old), { recursive: true });
      for (const p of read) accept(p);
      for (const s of files) {
        const to = path.join(root, s.name),
          tmp = to + ".tmp";
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(tmp, fs.readFileSync(path.join(kept, s.name)), {
          flush: true,
        });
        fs.renameSync(tmp, to);
      }
      return (
        "Recuperado: " +
        count(read.length, "perfil", "perfiles") +
        " y " +
        count(files.length, "archivo de partidas", "archivos de partidas") +
        "."
      );
    },
    // Los juegos nuevos que vengan con una versión. Los que ya están no se tocan, ni las partidas.
    async games(pack: string) {
      const file = path.join(pack, "datos.tar.gz");
      if (!fs.existsSync(file)) return 0;
      const all = () =>
          fs
            .readdirSync(path.join(data, "roms"), {
              recursive: true,
              withFileTypes: true,
            })
            .filter((f) => f.isFile()).length,
        before = all();
      await promisify(execFile)(
        "tar",
        [
          "-xzf",
          file,
          "-C",
          data,
          "--strip-components=1",
          "--skip-old-files",
          "--no-same-owner",
          "--exclude=datos/roms/partidas",
          "datos/roms",
        ],
        { timeout: 18e5 },
      );
      return all() - before;
    },
  };
}

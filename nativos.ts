// Los juegos que no abre el navegador sino un programa aparte: por ahora, los de PS1.
// Aquí se sabe qué juegos hay; abrirlos es cosa de Megu Shell.
import fs from "node:fs";
import path from "node:path";
import { shape } from "./boxart.ts";

export type Native = {
  // «ps1/Metal Slug X»: su consola y el nombre de su carpeta.
  id: string;
  title: string;
  // El disco, desde la carpeta de datos.
  disc: string;
  cover?: string;
};
const systems = ["ps1"];
// Un nombre y nada más: ni carpetas ni ocultos.
const plain = (name: string) =>
  name.length <= 160 &&
  /^[\p{L}\p{N}_(\[][^\/\\:*?"<>|\u0000-\u001f]*$/u.test(name);
const read = (dir: string) =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).filter((f) => plain(f.name))
    : [];
// Un .cue vale si están las pistas que nombra, y todas a su lado.
function whole(cue: string) {
  if (fs.statSync(cue).size > 64e3) return false;
  const tracks = [
    ...fs
      .readFileSync(cue, "utf8")
      .matchAll(/^\s*FILE\s+"?(.+?)"?\s+\w+\s*$/gm),
  ];
  return (
    !!tracks.length &&
    tracks.every(
      ([, f]) => plain(f) && fs.existsSync(path.join(path.dirname(cue), f)),
    )
  );
}
// Mejor el que se llama como su carpeta; si no, el primero.
function pick(dir: string, name: string) {
  const files = read(dir)
    .filter((f) => f.isFile())
    .map((f) => f.name)
    .sort((a, b) => a.length - b.length || a.localeCompare(b, "es"));
  for (const kind of [".m3u", ".chd", ".pbp", ".cue"]) {
    const all = files.filter(
        (f) =>
          path.extname(f).toLowerCase() === kind &&
          (kind !== ".cue" || whole(path.join(dir, f))),
      ),
      disc = all.find((f) => path.parse(f).name === name) || all[0];
    if (disc) return disc;
  }
}
// La portada es la imagen más cuadrada de la carpeta; las apaisadas son capturas.
function face(dir: string) {
  let best: { file: string; off: number } | undefined;
  for (const f of read(dir)) {
    if (!f.isFile() || !/\.(png|jpe?g|webp)$/i.test(f.name)) continue;
    const file = path.join(dir, f.name),
      s = fs.statSync(file).size < 12e6 && shape(fs.readFileSync(file));
    if (!s) continue;
    const off = Math.abs(Math.log(s.w / s.h));
    if (off < 0.25 && (!best || off < best.off)) best = { file, off };
  }
  return best?.file;
}
export function natives(data: string) {
  const root = path.resolve(data, "roms");
  const list = (): Native[] =>
    systems.flatMap((system) =>
      read(path.join(root, system)).flatMap((f) => {
        const dir = path.join(root, system, f.name),
          disc = f.isDirectory() && pick(dir, f.name);
        return disc
          ? [
              {
                id: system + "/" + f.name,
                // «Crash Bandicoot (Europe)» es Crash Bandicoot.
                title:
                  f.name.replace(/\s*[(\[][^)\]]*[)\]]/g, "").trim() || f.name,
                disc: path.join("roms", system, f.name, disc),
                cover: face(dir),
              },
            ]
          : [];
      }),
    );
  return { list, find: (id: string) => list().find((g) => g.id === id) };
}

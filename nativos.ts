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
  cover?: Face;
  // Cuándo se guardó la última vez, si se guardó.
  left: number;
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
type Face = { file: string; type: string; v: number; w: number; h: number };
// Cada imagen se mira una vez; si cambia, otra.
const looked = new Map<string, Face | undefined>();
function look(file: string) {
  const { size, mtimeMs } = fs.statSync(file),
    key = file + ":" + size + ":" + mtimeMs;
  if (!looked.has(key)) {
    const s = size < 12e6 ? shape(fs.readFileSync(file)) : undefined;
    looked.set(
      key,
      s && {
        file,
        ...s,
        type: "image/" + (s.type === "jpg" ? "jpeg" : s.type),
        v: Math.floor(mtimeMs),
      },
    );
  }
  return looked.get(key);
}
// La portada es la imagen más cuadrada de la carpeta; las apaisadas son capturas.
function face(dir: string) {
  let best: Face | undefined;
  const off = (f: Face) => Math.abs(Math.log(f.w / f.h));
  for (const f of read(dir)) {
    if (!f.isFile() || !/\.(png|jpe?g|webp)$/i.test(f.name)) continue;
    const it = look(path.join(dir, f.name));
    if (it && off(it) < 0.25 && (!best || off(it) < off(best))) best = it;
  }
  return best;
}
export function natives(data: string) {
  const root = path.resolve(data, "roms");
  const list = (): Native[] =>
    systems.flatMap((system) =>
      read(path.join(root, system)).flatMap((f) => {
        const dir = path.join(root, system, f.name),
          disc = f.isDirectory() && pick(dir, f.name);
        if (!disc) return [];
        const left = path.join(
          root,
          "partidas",
          system,
          f.name,
          path.parse(disc).name + ".state",
        );
        return [
          {
            id: system + "/" + f.name,
            // «Crash Bandicoot (Europe)» es Crash Bandicoot.
            title: f.name.replace(/\s*[(\[][^)\]]*[)\]]/g, "").trim() || f.name,
            disc: path.join("roms", system, f.name, disc),
            cover: face(dir),
            left: fs.existsSync(left) ? fs.statSync(left).mtimeMs : 0,
          },
        ];
      }),
    );
  return {
    list,
    find: (id: string) => list().find((g) => g.id === id),
    // Como los del resto de consolas, para el estante.
    roms: () =>
      list().map(({ id, cover, left }) => {
        const [system, file] = id.split("/");
        return {
          file,
          as: file,
          system,
          size: 0,
          left,
          cover: cover
            ? { v: cover.v, w: cover.w, h: cover.h, own: false }
            : null,
        };
      }),
  };
}

// Los juegos que no abre el navegador sino un programa aparte: los de PS1 y los de Nintendo 64.
// Aquí se sabe qué juegos hay; abrirlos es cosa de Megu Shell.
import fs from "node:fs";
import path from "node:path";
import { boxart, plain as bare, shape } from "./boxart.ts";

export type Native = {
  // «ps1/Metal Slug X»: su consola y el nombre de su carpeta, o de su archivo en Nintendo 64.
  id: string;
  title: string;
  // El disco o el cartucho, desde la carpeta de datos.
  disc: string;
  // El programa que lo abre, si cada juego tiene el suyo.
  port?: string;
  // Nula si no tiene; nada mientras se busca.
  cover?: Face | null;
  year?: number;
  // Cuándo se guardó la última vez, si se guardó.
  left: number;
};
// De Nintendo 64 solo se abren los que alguien ha recompilado para PC: cada uno es su propio programa.
// Se reconocen por el código del cartucho, no por el nombre del archivo.
const ports: Record<string, string> = {
  CZLE: "soh",
  NZSE: "2ship",
  NALE: "battleship",
  NSME: "ghostship",
};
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
// El código va en la cabecera. Solo el orden de bytes de un .z64, que es el que leen esos programas.
const codes = new Map<string, string>();
function code(file: string) {
  const { size, mtimeMs } = fs.statSync(file),
    key = file + ":" + size + ":" + mtimeMs;
  if (!codes.has(key)) {
    const head = Buffer.alloc(64),
      open = fs.openSync(file, "r");
    try {
      fs.readSync(open, head, 0, 64, 0);
    } finally {
      fs.closeSync(open);
    }
    codes.set(
      key,
      head.readUInt32BE(0) === 0x80371240
        ? head.toString("latin1", 59, 63)
        : "",
    );
  }
  return codes.get(key)!;
}
// «Crash Bandicoot (Europe)» es Crash Bandicoot; «Legend of Zelda, The - …», The Legend of Zelda.
const titled = (name: string) =>
  name
    .replace(/\s*[(\[][^)\]]*[)\]]/g, "")
    .replace(/^(.*?), (The|An?)\b/, "$2 $1")
    .trim() || name;
export function natives(data: string) {
  const root = path.resolve(data, "roms"),
    art = boxart(data);
  // Una imagen al lado del cartucho cuyo nombre esté en el suyo: «majoras-mask.png».
  function beside(dir: string, files: fs.Dirent[], name: string) {
    for (const f of files) {
      const own = bare(f.name);
      if (
        /\.(png|jpe?g|webp)$/i.test(f.name) &&
        own.length > 3 &&
        bare(name).includes(own)
      )
        return look(path.join(dir, f.name));
    }
  }
  function carts(): Native[] {
    const dir = path.join(root, "n64"),
      files = read(dir).filter((f) => f.isFile());
    return files.flatMap(({ name: file }) => {
      const port = /\.z64$/i.test(file) && ports[code(path.join(dir, file))];
      if (!port) return [];
      const mine = beside(dir, files, file),
        { cover, year } = art.of({ file, as: file, where: "n64" }),
        found = !mine && cover && art.read("n64/" + file);
      return [
        {
          id: "n64/" + file,
          title: titled(file.replace(/\.[^.]+$/, "")),
          disc: path.join("roms", "n64", file),
          port,
          cover: mine || (found ? { ...cover, ...found } : cover && null),
          year,
          // Guardan dentro del juego: no hay una partida a medias que seguir.
          left: 0,
        },
      ];
    });
  }
  const discs = (): Native[] =>
    ["ps1"].flatMap((system) =>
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
            title: titled(f.name),
            disc: path.join("roms", system, f.name, disc),
            cover: face(dir) || null,
            left: fs.existsSync(left) ? fs.statSync(left).mtimeMs : 0,
          },
        ];
      }),
    );
  const list = () => [...discs(), ...carts()];
  return {
    list,
    find: (id: string) => list().find((g) => g.id === id),
    // Como los del resto de consolas, para el estante.
    roms: () =>
      list().map(({ id, cover, year, left }) => {
        const [system, file] = id.split("/");
        return {
          file,
          as: file,
          system,
          size: 0,
          left,
          year,
          cover: cover && { v: cover.v, w: cover.w, h: cover.h, own: false },
        };
      }),
  };
}

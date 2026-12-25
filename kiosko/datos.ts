// Copia los datos de Megu sin tocar los originales. La base se copia entera aunque Megu esté abierto.
//   node datos.ts copiar DESDE HASTA                 una copia fiel de data/
//   node datos.ts aislar CARPETA ANIME               para probar: sin descargas pendientes
//   node datos.ts mudar  CARPETA ANIME-NUEVO         para el mini PC: cambia dónde está el anime
import fs from "node:fs";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";

const skip =
  /^(megu\.sqlite|server\.log$|audio$|copias$|antes-|pre-|remote-host$)/;
export async function copy(from: string, to: string) {
  if (fs.existsSync(path.join(to, "megu.sqlite")))
    throw new Error("Ya hay datos en " + to + ": no se tocan");
  fs.mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const name of fs.readdirSync(from))
    if (!skip.test(name))
      fs.cpSync(path.join(from, name), path.join(to, name), {
        recursive: true,
        preserveTimestamps: true,
        mode: fs.constants.COPYFILE_FICLONE,
        // Lo que quedó a medio escribir.
        filter: (f) => !/\.(tmp|part)$/.test(f),
      });
  const source = path.join(from, "megu.sqlite");
  if (!fs.existsSync(source)) return;
  const db = new DatabaseSync(source, { readOnly: true }),
    // Con otro nombre hasta que esté completa: su presencia dice que hay datos.
    partial = path.join(to, "copiando.sqlite");
  fs.rmSync(partial, { force: true });
  await backup(db, partial);
  db.close();
  const made = new DatabaseSync(partial),
    ok = made.prepare("PRAGMA integrity_check").get() as object;
  made.close();
  if (Object.values(ok)[0] !== "ok") throw new Error("La copia salió dañada");
  fs.renameSync(partial, path.join(to, "megu.sqlite"));
}

type Job = { state: string; path: string; partial: string };
function edit(
  dir: string,
  change: (
    get: <T>(k: string, or: T) => T,
    set: (k: string, v: unknown) => void,
  ) => void,
) {
  const file = path.join(dir, "megu.sqlite");
  if (!fs.existsSync(file)) return;
  const db = new DatabaseSync(file);
  db.exec("BEGIN");
  change(
    (k, or) => {
      const row = db.prepare("SELECT v FROM kv WHERE k=?").get(k);
      return row ? JSON.parse(String(row.v)) : or;
    },
    (k, v) =>
      db
        .prepare("INSERT OR REPLACE INTO kv VALUES(?,?)")
        .run(k, JSON.stringify(v)),
  );
  db.exec("COMMIT");
  db.close();
}
// Las descargas nuevas van a otra carpeta y las pendientes no se reanudan.
export const isolate = (dir: string, anime: string) =>
  edit(dir, (get, set) => {
    fs.mkdirSync(anime, { recursive: true });
    set("config", { ...get("config", { limit: 2 }), root: anime });
    set(
      "jobs",
      get<Job[]>("jobs", []).filter((j) => j.state === "Completa"),
    );
  });
// `old` es la carpeta de anime del equipo de origen.
export const move = (dir: string, anime: string, old: string) =>
  edit(dir, (get, set) => {
    const to = (p: string) =>
      p?.startsWith(old + "/") ? anime + p.slice(old.length) : p;
    set("config", { ...get("config", { limit: 2 }), root: anime });
    set(
      "files",
      Object.fromEntries(
        Object.entries(get<Record<string, string>>("files", {})).map(
          ([k, p]) => [k, to(p)],
        ),
      ),
    );
    set(
      "jobs",
      get<Job[]>("jobs", []).map((j) => ({
        ...j,
        path: to(j.path),
        partial: to(j.partial),
      })),
    );
  });
// Sin ajuste propio, el servidor usa Vídeos/Megu de la carpeta personal.
export function animeOf(dir: string, home: string) {
  let root = path.join(home, "Vídeos", "Megu");
  edit(dir, (get) => (root = get("config", { root }).root));
  return root;
}
if (import.meta.main) {
  const [what, a, b, c] = process.argv.slice(2);
  if (what === "copiar") await copy(a, b);
  else if (what === "aislar") isolate(a, b);
  else if (what === "mudar") move(a, b, c);
  else if (what === "anime") console.log(animeOf(a, b));
  else throw new Error("Orden desconocida");
}

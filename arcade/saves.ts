// Una copia aparte de las partidas de todas las consolas, por si un archivo se daña o se pisa.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// Lo que los juegos de Nintendo 64 vuelven a hacer solos: los datos del cartucho, registros y mods.
const made = /\.(o2r|otr|log|tmp|part)$|^(logs|mods)$/i;
export type Save = { name: string; size: number; time: number };
export function saves(data: string) {
  const root = path.resolve(data, "roms/partidas"),
    copies = path.resolve(data, "copias/partidas");
  const list = (from = root, at = ""): Save[] =>
    (fs.existsSync(path.join(from, at))
      ? fs.readdirSync(path.join(from, at), { withFileTypes: true })
      : []
    )
      .filter((f) => !f.name.startsWith(".") && !made.test(f.name))
      .flatMap((f) => {
        const name = path.join(at, f.name);
        if (f.isDirectory()) return list(from, name);
        if (!f.isFile()) return [];
        const { size, mtimeMs } = fs.statSync(path.join(from, name));
        return [{ name, size, time: Math.floor(mtimeMs / 1000) }];
      })
      .sort((a, b) => (a.name < b.name ? -1 : 1));
  const days = () =>
    (fs.existsSync(copies) ? fs.readdirSync(copies) : [])
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
  return {
    list: (from = root) => list(from),
    // Una al día como mucho, y solo si algo cambió: así las siete que quedan son siete momentos distintos.
    copy(day: string) {
      const now = list(),
        old = days(),
        last = old.at(-1);
      if (!now.length || last === day) return false;
      if (
        last &&
        JSON.stringify(list(path.join(copies, last))) === JSON.stringify(now)
      )
        return false;
      // Con otro nombre hasta que esté completa.
      const partial = path.join(copies, "copiando");
      fs.rmSync(partial, { recursive: true, force: true });
      for (const { name } of now) {
        const to = path.join(partial, name);
        fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
        fs.cpSync(path.join(root, name), to, { preserveTimestamps: true });
      }
      fs.renameSync(partial, path.join(copies, day));
      for (const d of [...old, day].slice(0, -7))
        fs.rmSync(path.join(copies, d), { recursive: true });
      return true;
    },
    // Todas en un .tar.gz, para guardarlo en otro sitio.
    pack() {
      const tar = spawn("tar", ["-cz", "-C", root, "--null", "-T", "-"], {
        stdio: ["pipe", "pipe", "ignore"],
      });
      tar.on("error", (e) => tar.stdout.destroy(e));
      tar.on("close", (code) => code && tar.stdout.destroy(Error("tar")));
      tar.stdin.on("error", () => {});
      tar.stdin.end(
        list()
          .map(({ name }) => "./" + name + "\0")
          .join(""),
      );
      return tar.stdout;
    },
  };
}

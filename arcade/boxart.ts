// Portadas de los juegos de consola. Se buscan una vez en libretro-thumbnails y quedan en el equipo.
// Ante la duda, ninguna: la pantalla dibuja entonces la suya. Nunca la de otro juego.
import fs from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { arcade } from "./neogeo.ts";
import type { System } from "./biblioteca-roms.ts";
import { get, Offline } from "../server/net.ts";

const repos: Record<string, string[]> = {
  ".sfc": ["Nintendo_-_Super_Nintendo_Entertainment_System"],
  ".smc": ["Nintendo_-_Super_Nintendo_Entertainment_System"],
  ".fig": ["Nintendo_-_Super_Nintendo_Entertainment_System"],
  ".gba": ["Nintendo_-_Game_Boy_Advance"],
  ".gb": ["Nintendo_-_Game_Boy", "Nintendo_-_Game_Boy_Color"],
  ".gbc": ["Nintendo_-_Game_Boy_Color", "Nintendo_-_Game_Boy"],
  ".z64": ["Nintendo_-_Nintendo_64"],
  ".zip": ["SNK_-_Neo_Geo"],
};
// De más a menos parecido a una portada.
const kinds = ["Named_Boxarts", "Named_Titles", "Named_Snaps"];

// ---------- Emparejar ----------
const roman: Record<string, string> = {
  ii: "2",
  iii: "3",
  iv: "4",
  v: "5",
  vi: "6",
  vii: "7",
  viii: "8",
  ix: "9",
};
const tags = (s: string) =>
  (s.match(/\([^)]*\)|\[[^\]]*\]/g) || []).join(" ").toLowerCase();
const bare = (s: string) =>
  s
    .replace(/\.([a-z]{2,4}|z64)$/i, "")
    .replace(/\s*(\([^)]*\)|\[[^\]]*\])/g, "")
    .replace(/_/g, " ")
    .trim();
// Dos nombres son del mismo juego si quedan iguales sin adornos, artículos ni números romanos.
export function plain(title: string) {
  return bare(title)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^(.*?), (the|an?)\b/, "$1")
    .replace(/['’.]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !/^(the|and|version|edicion)$/.test(w))
    .map((w) => roman[w] || w)
    .join("");
}
// Copias modificadas: su portada no es la del original.
const altered =
  /\b(hack|homebrew|bootleg|pirate|unl|aftermarket|proto(type)?|beta|demo|kiosk|promo|t[+-])/i;
const reissue = /virtual console|switch|classic mini|collection|gamecube/i;
const places: [RegExp, RegExp][] = [
  [/\((u|usa|ju|jue|ue)\)|usa|world/, /usa|world|\(us\)/],
  [/\((s|spain)\)|spain/, /spain/],
  [/\(e\)|europe/, /europe|world/],
  [/\((j|japan)\)|japan/, /japan|world/],
];
export function match(
  file: string,
  names: string[],
  system?: System,
): string | undefined {
  const mine = tags(file);
  if (altered.test(mine)) return;
  const known = system === "neo" ? arcade(file) : undefined;
  if (system === "neo" && !known) return;
  const want = plain(known?.title.replace("/", "_") || file);
  if (!want) return;
  const all = names
    .filter((n) => !altered.test(tags(n)))
    // Lo que va detrás de « _ » es el nombre que tuvo en otro país.
    .map((n) => ({ n, title: known ? n.split(" _ ")[0] : n }));
  let same = all.filter((x) => plain(x.title) === want);
  if (!same.length && !known && /\d$/.test(bare(file))) {
    // «Super Mario Advance 2» a secas es la entrega con ese número, si solo hay una.
    const longer = all.filter(
        ({ n }) =>
          bare(n).includes(" - ") && plain(bare(n).split(" - ")[0]) === want,
      ),
      west = longer.filter(({ n }) => !/japan/i.test(tags(n)));
    if (new Set(west.map(({ n }) => plain(n))).size === 1) same = west;
  }
  if (!same.length && !known) {
    // «Street Fighter II - The World Warrior»: si el título lleva número, el subtítulo sobra.
    const [main, more] = bare(file).split(" - ");
    if (more && /\d/.test(plain(main)))
      same = all.filter((x) => plain(x.title) === plain(main));
  }
  const home = places.find(([own]) => own.test(mine))?.[1] || /usa|world/;
  const rank = (n: string) => {
    const t = tags(n);
    return (
      (reissue.test(t) ? 100 : 0) +
      (known
        ? // La caja de la consola de casa antes que la del mueble.
          /ngh-|alh-|adh-/.test(t)
          ? 0
          : /korea|set [2-9]|alternate/.test(t)
            ? 20
            : 10
        : home.test(t)
          ? 0
          : /usa|world/.test(t)
            ? 10
            : /europe/.test(t)
              ? 20
              : 30) +
      n.length / 1000
    );
  };
  return same.map((x) => x.n).sort((a, b) => rank(a) - rank(b))[0];
}

// ---------- Imágenes ----------
export type Shape = { type: string; w: number; h: number };
// Tipo y medidas, solo si está entera: las descargas cortadas también llegan con un 200.
export function shape(b: Buffer): Shape | undefined {
  if (b.length > 45 && b.readUInt32BE(0) === 0x89504e47)
    return b.subarray(-12).includes("IEND") || b.subarray(-64).includes("IEND")
      ? { type: "png", w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
      : undefined;
  if (b.length > 100 && b.readUInt16BE(0) === 0xffd8) {
    if (b.lastIndexOf(Buffer.from([0xff, 0xd9])) < b.length - 64) return;
    for (let at = 2; at + 9 < b.length && b[at] === 0xff;) {
      const kind = b[at + 1];
      if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind))
        return {
          type: "jpg",
          w: b.readUInt16BE(at + 7),
          h: b.readUInt16BE(at + 5),
        };
      at += 2 + b.readUInt16BE(at + 2);
    }
    return;
  }
  if (
    b.length > 30 &&
    b.toString("latin1", 0, 4) === "RIFF" &&
    b.toString("latin1", 8, 12) === "WEBP" &&
    b.length >= b.readUInt32LE(4) + 8
  ) {
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8X")
      return {
        type: "webp",
        w: b.readUIntLE(24, 3) + 1,
        h: b.readUIntLE(27, 3) + 1,
      };
    if (kind === "VP8L") {
      const n = b.readUInt32LE(21);
      return { type: "webp", w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 };
    }
    return {
      type: "webp",
      w: b.readUInt16LE(26) & 0x3fff,
      h: b.readUInt16LE(28) & 0x3fff,
    };
  }
}
const types: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

// ---------- Guardar y buscar ----------
type Picture = Shape & { v: number };
type Note = {
  // La encontrada (null si no hay ninguna segura) y la puesta a mano, que siempre gana.
  found?: Picture | null;
  own?: Picture;
  // De dónde salió, para poder comprobarlo.
  from?: string;
  year?: number;
  at?: number;
};
export type Cover = { v: number; w: number; h: number; own: boolean };
export type Covered = { cover?: Cover | null; year?: number };
type Wanted = { system?: System; file: string; as: string; where: string };
const day = 864e5;

// Las notas se guardan enteras: quien las use en la misma carpeta comparte las mismas.
const shared = new Map<string, ReturnType<typeof make>>();
export function boxart(data: string) {
  const home = path.resolve(data);
  if (!shared.has(home)) shared.set(home, make(home));
  return shared.get(home)!;
}
function make(data: string) {
  const home = path.resolve(data, "caratulas"),
    book = path.join(home, "notas.json"),
    lists = path.join(home, "indices");
  fs.mkdirSync(lists, { recursive: true });
  let notes: Record<string, Note> = {};
  try {
    notes = JSON.parse(fs.readFileSync(book, "utf8"));
  } catch {}
  const write = (to: string, body: string | Buffer) => {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to + ".tmp", body);
    fs.renameSync(to + ".tmp", to);
  };
  const save = () => write(book, JSON.stringify(notes, null, 1));
  const id = (w: { where: string; file: string }) => w.where + "/" + w.file;
  const at = (key: string, p: Picture, own: boolean) =>
    path.join(home, key + (own ? ".mia." : ".") + p.type);

  // La red puede ir a trompicones: tres intentos, y nada a medias.
  async function pull(url: string, whole: (b: Buffer) => boolean) {
    let last: unknown;
    for (let n = 0; n < 3; n++) {
      if (n) await wait(700 * n);
      try {
        const r = await get(url, { signal: AbortSignal.timeout(45000) });
        if (r.status === 404) return;
        if (!r.ok) throw new Error("HTTP " + r.status);
        const b = Buffer.from(await r.arrayBuffer());
        if (b.length > 12e6) return;
        if (whole(b)) return b;
        last = new Error("Llegó incompleta");
      } catch (e) {
        if (e instanceof Offline) throw e;
        last = e;
      }
    }
    throw last;
  }
  const pending = new Map<string, Promise<unknown>>();
  // Un listado se pide una vez aunque lo esperen muchos juegos.
  function once<T>(name: string, job: () => Promise<T>) {
    let now = pending.get(name) as Promise<T> | undefined;
    if (!now) {
      now = job().finally(() => pending.delete(name));
      pending.set(name, now);
    }
    return now;
  }
  async function listing<T>(
    name: string,
    url: string,
    read: (text: string) => T,
  ): Promise<T> {
    const file = path.join(lists, name + ".json");
    const kept = () => JSON.parse(fs.readFileSync(file, "utf8")) as T;
    if (
      fs.existsSync(file) &&
      Date.now() - fs.statSync(file).mtimeMs < 60 * day
    )
      return kept();
    return once(name, async () => {
      try {
        let value: T | undefined;
        const b = await pull(url, (b) => {
          value = read(b.toString("utf8"));
          return true;
        });
        value ??= read("");
        if (b) write(file, JSON.stringify(value));
        return value;
      } catch (e) {
        if (fs.existsSync(file)) return kept();
        throw e;
      }
    });
  }
  const names = (repo: string, kind: string) =>
    listing(
      repo + "." + kind,
      `https://api.github.com/repos/libretro-thumbnails/${repo}/git/trees/master:${kind}`,
      (text) =>
        text
          ? (JSON.parse(text).tree as { path: string }[]).flatMap((e) =>
              e.path.endsWith(".png") ? e.path.slice(0, -4) : [],
            )
          : [],
    );
  const years = (repo: string) =>
    listing(
      repo + ".years",
      `https://raw.githubusercontent.com/libretro/libretro-database/master/metadat/releaseyear/${encodeURIComponent(repo.replaceAll("_", " "))}.dat`,
      (text) =>
        Object.fromEntries(
          [...text.matchAll(/comment "([^\n]*)"\s+releaseyear "(\d{4})"/g)].map(
            (m) => [m[1], Number(m[2])],
          ),
        ),
    );
  async function image(repo: string, kind: string, name: string) {
    let to = name + ".png";
    for (let n = 0; n < 3; n++) {
      let next = "";
      const b = await pull(
        `https://raw.githubusercontent.com/libretro-thumbnails/${repo}/master/${kind}/${encodeURIComponent(to)}`,
        (b) => {
          // Algunas son enlaces a otra: llega su nombre en vez de la imagen.
          if (b.length < 400 && /\.png\s*$/.test(b.toString("utf8")))
            next = path.posix.basename(b.toString("utf8").trim());
          return !!next || !!shape(b);
        },
      );
      if (!next) return b;
      to = next;
    }
  }
  async function find(w: Wanted) {
    const from = repos[path.extname(w.as).toLowerCase()] || [],
      note: Note = { ...notes[id(w)], found: null, at: Date.now() };
    const known = w.system === "neo" ? arcade(w.as) : undefined;
    note.year = known?.year;
    // El cartucho y el ZIP que lo lleva pueden llamarse distinto: vale cualquiera de los dos,
    // salvo que uno avise de que es una copia modificada.
    const both = altered.test(tags(w.as) + tags(w.file)) ? [] : [w.as, w.file],
      seek = (list: string[]) =>
        both.reduce<string | undefined>(
          (hit, name) => hit || match(name, list, w.system),
          undefined,
        );
    search: for (const kind of kinds)
      for (const repo of from) {
        const hit = seek(await names(repo, kind));
        const b = hit && (await image(repo, kind, hit)),
          s = b ? shape(b) : undefined;
        if (!hit || !b || !s) continue;
        note.found = { ...s, v: Date.now() };
        note.from = `${repo}/${kind}/${hit}`;
        write(at(id(w), note.found, false), b);
        break search;
      }
    if (!known)
      for (const repo of from) {
        // El año es un detalle: si no llega, la portada vale igual.
        const all = await years(repo).catch(
            () => ({}) as Record<string, number>,
          ),
          hit = seek(Object.keys(all));
        if (hit) {
          note.year = all[hit];
          break;
        }
      }
    // Mientras tanto se pudo poner una a mano.
    note.own = notes[id(w)]?.own;
    notes[id(w)] = note;
    save();
  }

  const queue = new Map<string, Wanted>();
  // Las que fallaron por la red, y hasta cuándo se dejan tranquilas.
  const later = new Map<string, number>();
  let working = 0,
    fails = 0,
    rest = 0;
  async function work() {
    if (working >= 3) return;
    working++;
    try {
      for (const [key, w] of queue) {
        if (Date.now() < rest) break;
        queue.delete(key);
        busy.add(key);
        try {
          await find(w);
          fails = 0;
        } catch (e) {
          // Sin red se deja para luego: no es que no exista. Un tropiezo suelto no frena al resto.
          later.set(key, Date.now() + 3e5);
          if (e instanceof Offline || ++fails >= 6) {
            fails = 0;
            rest = Date.now() + 3e4;
            for (const k of queue.keys()) later.set(k, rest);
            queue.clear();
          }
        } finally {
          busy.delete(key);
        }
      }
    } finally {
      working--;
    }
  }
  const busy = new Set<string>();
  return {
    // Lo que se sabe de cada juego. Sin «cover» es que aún se está buscando.
    of(w: Wanted): Covered {
      const key = id(w),
        n = notes[key],
        // Lo que no se encontró se vuelve a mirar al mes.
        done = n?.found || (n?.found === null && Date.now() - n.at! < 30 * day);
      if (
        !done &&
        !busy.has(key) &&
        !queue.has(key) &&
        Date.now() > (later.get(key) || 0) &&
        Date.now() > rest
      ) {
        queue.set(key, w);
        for (let i = 0; i < 3; i++) void work();
      }
      const p = n?.own || n?.found,
        looking = busy.has(key) || queue.has(key);
      return {
        ...(p
          ? { cover: { v: p.v, w: p.w, h: p.h, own: p === n.own } }
          : looking
            ? {}
            : { cover: null }),
        year: n?.year,
      };
    },
    read(key: string) {
      const n = notes[key],
        p = n?.own || n?.found;
      if (!p) return;
      const file = at(key, p, p === n.own);
      return fs.existsSync(file) ? { file, type: types[p.type] } : undefined;
    },
    put(key: string, b: Buffer) {
      const s = shape(b);
      if (!s?.w || !s.h) return false;
      const own = { ...s, v: Date.now() },
        old = notes[key]?.own;
      if (old) fs.rmSync(at(key, old, true), { force: true });
      write(at(key, own, true), b);
      notes[key] = { ...notes[key], own };
      save();
      return true;
    },
    // Vuelve a la que se encontró, o a la dibujada.
    drop(key: string) {
      const own = notes[key]?.own;
      if (!own) return;
      fs.rmSync(at(key, own, true), { force: true });
      delete notes[key].own;
      save();
    },
  };
}

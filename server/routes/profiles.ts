import f from "node:fs/promises";
import { z } from "zod";
import { lower } from "../../arcade/scores.ts";
import { backup, restored } from "../backup.ts";
import { catalog, art, type Anime } from "../../shared/catalog.ts";
import { addList, entry } from "../merge-list.ts";
import {
  key,
  flag,
  progress,
  prefs,
  chessGame,
  game,
  name,
  number,
  fresh,
  merge,
  today,
  type Profile,
} from "../../shared/model.ts";
import { legacy, aired } from "../../shared/series.ts";
import type { open } from "../store.ts";

export function profileOperations({
  data,
  profiles,
  owners,
  items,
  files,
  active: getActive,
  setActive,
  adopt,
  migrate,
  save,
  advance,
}: {
  data: string;
  profiles: Profile[];
  owners: number[];
  items: Record<number, Anime>;
  files: Record<string, string>;
  active: () => number;
  setActive: (index: number) => void;
  adopt: (id: number) => void;
  migrate: () => void;
  save: (key: string, value: unknown) => void;
  advance: ReturnType<typeof open>["advance"];
}) {
  let nextOwner = owners.length;
  // Mezcla unos datos importados con el perfil de esa posición.
  function absorb(
    at: number,
    input: unknown,
    mode: "latest" | "keep" | "replace",
  ) {
    const list = restored(input),
      { name } = profiles[at];
    profiles[at] = merge(profiles[at], input, mode);
    // Se restauran los datos, no el nombre: podría repetirse con otro perfil.
    profiles[at].name = name;
    for (const a of list) items[a.id] ??= a;
    migrate();
    save("items", items);
    save("profiles", profiles);
    void (async () => {
      for (const a of list) await art(a);
    })();
  }

  return {
    restore(input: unknown) {
      const { name } = z
        .object({ name: z.string().min(1).max(40) })
        .parse(input);
      // Se valida antes de crear un perfil nuevo.
      merge(fresh(name), input, "latest");
      let at = profiles.findIndex((p) => p.name === name);
      if (at < 0) {
        at = profiles.push(fresh(name)) - 1;
        owners.push(nextOwner++);
      }
      absorb(at, input, "latest");
    },
    async profile(b: Record<string, unknown>) {
      let active = getActive();
      const at =
        b.index === undefined
          ? -1
          : z
              .int()
              .min(0)
              .max(profiles.length - 1)
              .parse(b.index);
      const n = b.name === undefined ? "" : name.parse(b.name);
      if (b.remove === true) {
        // El nombre confirma que la lista no cambió desde que se mostró.
        if (at < 0 || profiles[at].name !== n)
          throw Error("Perfil no encontrado");
        if (profiles.length === 1)
          throw Error("No puedes borrar el único perfil");
        profiles.splice(at, 1);
        owners.splice(at, 1);
        if (active === at) active = 0;
        else if (active > at) active--;
      } else if (n) {
        if (profiles.some((x, i) => x.name === n && i !== at))
          throw Error("Ya hay un perfil con ese nombre");
        if (at >= 0) profiles[at].name = n;
        else {
          active = profiles.push(fresh(n)) - 1;
          owners.push(nextOwner++);
        }
      } else if (at >= 0) active = at;
      else throw Error("Escribe un nombre");
      save("profiles", profiles);
      setActive(active);
      save("active", active);
      return { ok: true };
    },
    async import(b: Record<string, unknown>) {
      absorb(
        getActive(),
        b.input,
        z.enum(["latest", "keep", "replace"]).parse(b.mode),
      );
      return { ok: true };
    },
    async list(b: Record<string, unknown>, p: Profile) {
      const entries = z.array(entry).min(1).max(5000).parse(b.entries),
        seen = z.boolean().parse(b.seen);
      const ids = [...new Set(entries.map((e) => e.mal))],
        groups = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) =>
          ids.slice(i * 50, (i + 1) * 50),
        ),
        media: Anime[] = [];
      // Primero se consulta todo: si algo falla, el perfil queda como estaba.
      await Promise.all(
        Array.from({ length: 3 }, async () => {
          for (let ids; (ids = groups.shift());)
            media.push(...(await catalog("", false, ids, true)));
        }),
      );
      if (!profiles.includes(p)) throw Error("Ese perfil ya no existe");
      await f.writeFile(
        data + "/antes-importar-" + Date.now() + ".json",
        JSON.stringify(backup(p, items, Object.keys(files))),
        { mode: 0o600 },
      );
      for (const a of media) items[a.id] = a;
      const result = addList(p, entries, media, seen);
      save("items", items);
      save("profiles", profiles);
      return result;
      return { ok: true };
    },
    async dismiss(b: Record<string, unknown>, p: Profile) {
      p.dismissed[number.parse(b.id)] = Date.now();
      save("profiles", profiles);
      return { ok: true };
    },
    async flags(b: Record<string, unknown>, p: Profile) {
      adopt(number.parse(b.id));
      p.flags[number.parse(b.id)] = flag.parse({
        ...(b.value as object),
        at: Date.now(),
      });
      save("profiles", profiles);
      return { ok: true };
    },
    async arcade(b: Record<string, unknown>, p: Profile) {
      if (b.chess !== undefined)
        p.arcade.chess = b.chess
          ? chessGame.parse({ ...(b.chess as object), at: Date.now() })
          : null;
      if (b.game) {
        const id = game.parse(b.game),
          old = p.arcade.best[id],
          stats = (p.arcade.stats[id] ??= { played: 0, won: 0 });
        stats.played++;
        if (b.won) stats.won++;
        if (b.value !== undefined) {
          const value = z.number().min(0).max(1e9).parse(b.value);
          if (old === undefined || (lower(id) ? value < old : value > old))
            p.arcade.best[id] = value;
        }
      }
      save("profiles", profiles);
      return { ok: true };
    },
    async prefs(b: Record<string, unknown>, p: Profile) {
      p.prefs = prefs.parse(b);
      save("profiles", profiles);
      return { ok: true };
    },
    async watch(b: Record<string, unknown>, p: Profile) {
      // El reproductor indica su perfil: puede cambiarse mientras el vídeo sigue abierto.
      const owner =
        b.profile === undefined
          ? p
          : profiles[owners.indexOf(z.int().parse(b.profile))];
      if (!owner) throw Error("Ese perfil ya no existe");
      const keys = z
        .array(key)
        .min(1)
        .max(5000)
        .parse(b.keys)
        .map((k) => legacy(items, k));
      for (const k of keys) {
        const [id, s, ep] = k.split(":").map(Number);
        if (
          !items[id] ||
          !ep ||
          s !== 1 ||
          (!files[k] && aired(items[id], ep) === false)
        )
          throw Error("Episodio no emitido o inválido");
      }
      const value = progress.parse({ ...(b.value as object), at: Date.now() });
      // El reproductor acumula el tiempo si un guardado se retrasa o falla.
      value.seconds = Math.min(900, value.seconds);
      const before = owner.watch[keys[0]];
      if (value.seconds || (keys.length === 1 && before?.seconds)) {
        const day = (owner.days[today()] ??= { seconds: 0, episodes: 0 });
        day.seconds += value.seconds;
        if (value.seen && !before?.seen) day.episodes++;
      }
      for (const k of keys)
        owner.watch[k] = {
          ...value,
          seconds: (owner.watch[k]?.seconds || 0) + value.seconds,
        };
      advance(profiles.indexOf(owner), owner, keys, today());
      return { ok: true };
    },
  };
}

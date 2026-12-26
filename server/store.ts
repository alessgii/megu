// La base de MEGU. Lo grande se guarda entero de vez en cuando; lo que cambia a menudo, en filas:
// al ver un vídeo se escriben unos bytes cada cuatro segundos, no el perfil completo.
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { Anime } from "../shared/catalog.ts";
import type { Profile } from "../shared/model.ts";

type Items = Record<number, Anime>;
export function open(file: string) {
  const db = new DatabaseSync(file);
  // Las versiones anteriores solo leen `kv`, que sigue siendo válida por sí sola.
  db.exec(
    `PRAGMA journal_mode=WAL;
     CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT);
     CREATE TABLE IF NOT EXISTS fichas(id INTEGER PRIMARY KEY,v TEXT);
     CREATE TABLE IF NOT EXISTS avance(perfil INTEGER,k TEXT,v TEXT,PRIMARY KEY(perfil,k));`,
  );
  const read = db.prepare("SELECT v FROM kv WHERE k=?"),
    write = db.prepare("INSERT OR REPLACE INTO kv VALUES(?,?)"),
    card = db.prepare("INSERT OR REPLACE INTO fichas VALUES(?,?)"),
    step = db.prepare("INSERT OR REPLACE INTO avance VALUES(?,?,?)"),
    forget = db.prepare("DELETE FROM avance");
  // Vale dentro de otra transacción.
  const together = (run: () => void) => {
    db.exec("SAVEPOINT junto");
    try {
      run();
      db.exec("RELEASE junto");
    } catch (e) {
      db.exec("ROLLBACK TO junto");
      db.exec("RELEASE junto");
      throw e;
    }
  };
  const get = <T>(k: string, or: T): T => {
    const row = read.get(k);
    return row ? JSON.parse(String(row.v)) : or;
  };
  const save = (k: string, v: unknown) => void write.run(k, JSON.stringify(v));

  // Las fichas se sustituyen, nunca se modifican: basta mirar cuáles son otras.
  const written = new Map<number, Anime>();
  return {
    db,
    get,
    save,
    together,
    items(seed: Anime[]): Items {
      const all: Items = {
        ...Object.fromEntries(seed.map((a) => [a.id, a])),
        ...get<Items>("items", {}),
      };
      for (const row of db.prepare("SELECT id,v FROM fichas").all())
        all[Number(row.id)] = JSON.parse(String(row.v));
      for (const a of Object.values(all)) written.set(a.id, a);
      return all;
    },
    // Guarda las fichas nuevas o distintas y dice cuáles son.
    saveItems(items: Items): number[] {
      const changed: number[] = [];
      together(() => {
        for (const [k, a] of Object.entries(items)) {
          const id = Number(k),
            old = written.get(id);
          if (old === a) continue;
          const text = JSON.stringify(a);
          if (!old || JSON.stringify(old) !== text) {
            card.run(id, text);
            changed.push(id);
          }
        }
      });
      for (const [k, a] of Object.entries(items)) written.set(Number(k), a);
      return changed;
    },
    profiles(or: Profile[]): Profile[] {
      const list = get<Profile[]>("profiles", or);
      for (const row of db.prepare("SELECT perfil,k,v FROM avance").all()) {
        const p = list[Number(row.perfil)],
          k = String(row.k),
          v = JSON.parse(String(row.v));
        if (!p) continue;
        if (k.includes(":")) p.watch[k] = v;
        else (p.days ??= {})[k] = v;
      }
      return list;
    },
    // Con el perfil entero guardado, las filas sueltas sobran.
    saveProfiles(list: Profile[]) {
      together(() => {
        save("profiles", list);
        forget.run();
      });
    },
    // Lo que cambia al ver un episodio: su avance y la cuenta del día.
    advance(at: number, p: Profile, keys: string[], day: string) {
      together(() => {
        for (const k of keys) step.run(at, k, JSON.stringify(p.watch[k]));
        if (p.days[day]) step.run(at, day, JSON.stringify(p.days[day]));
      });
    },
  };
}

// Lo que la página ya tiene. Con su última señal solo se le manda lo que haya cambiado.
export function news(most = 20) {
  type Known = { parts: Record<string, string>; revision: number };
  const known = new Map<string, Known>(),
    dated = new Map<number, number>();
  let revision = 0;
  const digest = (v: unknown) =>
    createHash("sha1")
      .update(JSON.stringify(v) ?? "")
      .digest("base64");
  return {
    changed(ids: number[]) {
      if (!ids.length) return;
      revision++;
      for (const id of ids) dated.set(id, revision);
    },
    since(
      token: string | undefined,
      all: Record<string, unknown>,
      items: Items,
    ) {
      const old = token ? known.get(token) : undefined,
        parts = Object.fromEntries(
          Object.entries(all).map(([k, v]) => [k, digest(v)]),
        ),
        fresh = Object.keys(all).filter((k) => parts[k] !== old?.parts[k]);
      if (old && !fresh.length && old.revision === revision) return { token };
      const next = randomUUID();
      known.set(next, { parts, revision });
      for (const k of known.keys()) {
        if (known.size <= most) break;
        known.delete(k);
      }
      const body = Object.fromEntries(fresh.map((k) => [k, all[k]]));
      if (!old) return { ...body, items, token: next };
      const cards = [...dated].filter(([, at]) => at > old.revision);
      return {
        ...body,
        ...(cards.length && {
          cards: Object.fromEntries(cards.map(([id]) => [id, items[id]])),
        }),
        token: next,
      };
    },
  };
}

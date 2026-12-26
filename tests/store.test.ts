import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { fresh, today } from "../shared/model.ts";
import { news, open } from "../server/store.ts";
import { temporary } from "./temp.ts";

const card = (id: number, episodes = 12): any => ({ id, episodes });
const seen = (pos: number) => ({ pos, seen: false, at: 1, seconds: 4 });

test("base: el avance va en filas y vuelve entero al abrir", () => {
  const file = temporary("base") + "/megu.sqlite",
    // Una base de una versión anterior: solo tiene `kv`.
    before = new DatabaseSync(file),
    ana = fresh("Ana"),
    beto = fresh("Beto");
  ana.watch["20:1:1"] = seen(5);
  before.exec("CREATE TABLE kv(k TEXT PRIMARY KEY,v TEXT)");
  const put = before.prepare("INSERT INTO kv VALUES(?,?)");
  put.run("profiles", JSON.stringify([ana, beto]));
  put.run("items", JSON.stringify({ 20: card(20), 21: card(21) }));
  before.close();

  let b = open(file),
    list = b.profiles([]),
    items = b.items([card(1)]);
  assert.deepEqual(Object.keys(items), ["1", "20", "21"]);
  const size = () =>
    String(b.db.prepare("SELECT v FROM kv WHERE k='profiles'").get()!.v);
  const old = size();
  list[1].watch["21:1:3"] = seen(60);
  list[1].days[today()] = { seconds: 4, episodes: 0 };
  b.advance(1, list[1], ["21:1:3"], today());
  assert.equal(size(), old, "el perfil entero no se reescribe");
  // Como si se fuera la luz: se abre otra vez sin haber guardado nada más.
  b.db.close();
  b = open(file);
  list = b.profiles([]);
  assert.equal(list[0].watch["20:1:1"].pos, 5);
  assert.equal(list[1].watch["21:1:3"].pos, 60);
  assert.equal(list[1].days[today()].seconds, 4);
  assert.equal(list[0].watch["21:1:3"], undefined);
  // Al borrar un perfil cambian las posiciones: lo suelto ya está dentro.
  list.shift();
  b.saveProfiles(list);
  b.db.close();
  b = open(file);
  list = b.profiles([]);
  assert.equal(list.length, 1);
  assert.equal(list[0].watch["21:1:3"].pos, 60);
  // Las fichas: solo se escriben las que son otras.
  items = b.items([]);
  items[20] = card(20);
  items[21] = card(21, 13);
  items[22] = card(22);
  assert.deepEqual(b.saveItems(items), [21, 22]);
  assert.deepEqual(b.saveItems(items), []);
  b.db.close();
  b = open(file);
  items = b.items([]);
  assert.equal(items[21].episodes, 13);
  assert.equal(items[22].episodes, 12);
  // Si algo falla a mitad no queda nada a medias, tampoco dentro de otra transacción.
  b.db.exec("BEGIN");
  assert.throws(() =>
    b.together(() => {
      b.save("x", 1);
      throw Error("corte");
    }),
  );
  b.save("y", 2);
  b.db.exec("COMMIT");
  assert.equal(b.get("x", 0), 0);
  assert.equal(b.get("y", 0), 2);
  b.db.close();
});

test("novedades: solo lo que cambió, y todo si no se sabe qué tiene", () => {
  const n = news(2),
    items: any = { 1: card(1), 2: card(2) },
    all = { p: { a: 1 }, online: true, kiosk: undefined };
  const first: any = n.since(undefined, all, items);
  assert.equal(first.items, items);
  assert.deepEqual(n.since(first.token, all, items), { token: first.token });
  items[2] = card(2, 24);
  n.changed([2]);
  const second: any = n.since(first.token, { ...all, online: false }, items);
  assert.deepEqual(second, {
    online: false,
    cards: { 2: card(2, 24) },
    token: second.token,
  });
  // Otra ventana que se quedó atrás recibe también lo que le falta.
  assert.deepEqual((n.since(first.token, all, items) as any).cards, {
    2: card(2, 24),
  });
  assert.equal((n.since("otra", all, items) as any).items, items);
});

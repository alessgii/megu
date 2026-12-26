import { waitForMegu } from "./process.ts";
// Un MEGU aislado, con la red simulada, para las pruebas.
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { launch } from "./browser.ts";
import { temporary } from "./temp.ts";

export async function until(get: () => Promise<any>, ok: (v: any) => unknown) {
  let v = await get();
  for (let i = 0; i < 90 && !ok(v); i++) {
    await sleep(150);
    v = await get();
  }
  assert.ok(ok(v), JSON.stringify(v)?.slice(0, 600));
  return v;
}
export async function server(
  t: TestContext,
  port: number,
  env: object = {},
  // Deja cosas en la carpeta de datos antes de abrir.
  prepare: (tmp: string) => void = () => {},
) {
  const tmp = temporary("features"),
    root = tmp + "/library",
    base = "http://127.0.0.1:" + port + "/";
  mkdirSync(root);
  copyFileSync("tests/fixtures/catalog.json", tmp + "/discover.json");
  const first = root + "/Naruto S01E01.webm";
  execFileSync("ffmpeg", [
    ..."-nostdin -loglevel error -f lavfi -i testsrc2=size=160x90:rate=5 -t 100 -g 5 -c:v libvpx -deadline realtime".split(
      " ",
    ),
    first,
  ]);
  for (const n of [2, 3])
    copyFileSync(first, root + "/Naruto S01E0" + n + ".webm");
  prepare(tmp);
  const child = spawn(
    process.execPath,
    ["--import", "./tests/fixture.mjs", "server.ts"],
    {
      env: {
        ...process.env,
        MEGU_TEST: "1",
        MEGU_DATA: tmp,
        PORT: String(port),
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  t.after(() => {
    child.kill();
  });
  let log = "";
  child.stderr.on("data", (part) => {
    log += part;
    process.stderr.write(part);
  });
  await waitForMegu(child);
  const call = async (op: string, body?: object) => {
    const r = await fetch(
      base + op,
      body && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    const v = (await r.json()) as any;
    if (!r.ok) throw Error(v.error);
    return v;
  };
  await call("config", { root, limit: 1 });
  await call("scan", {});
  await until(
    () => call("state"),
    (s) => !s.scanning,
  );
  const b = await launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 1200, height: 700 } });
  p.setDefaultTimeout(9000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  return { tmp, base, call, b, p, errors, log: () => log };
}

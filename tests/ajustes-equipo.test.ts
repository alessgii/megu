// Los ajustes de la consola, las copias en USB, lo que se baja y se borra solo, y los subtítulos.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {
  networks,
  nearby,
  screenOf,
  sticks,
  usual,
  written,
} from "../server/ajustes-equipo.ts";
import { open } from "../server/store.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { server, until } from "./server.ts";
import { temporary } from "./temp.ts";

const photo = async (p: any, name: string) => {
  if (process.env.MEGU_FOTOS)
    await p.screenshot({ path: process.env.MEGU_FOTOS + "/" + name + ".png" });
};
const put = (file: string, text: string, mode = 0o644) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode });
};

test("consola: entiende lo que contestan los programas del sistema", () => {
  assert.deepEqual(
    networks(
      " :40:WPA2:Casa\n*:70:WPA2:Casa\n :90:--:Bar\\: Sol\n :50:WPA2 802.1X:Oficina\n :80:WPA2:\n",
    ).map((n) => [n.ssid, n.signal, n.on, n.locked, n.hard]),
    [
      ["Casa", 70, true, true, false],
      ["Bar: Sol", 90, false, false, false],
      ["Oficina", 50, false, true, true],
    ],
  );
  const pad = "Device AA:BB:CC:DD:EE:01 Mando",
    other = "Device AA:BB:CC:DD:EE:02 Otro",
    hidden = "Device AA:BB:CC:DD:EE:03 AA-BB-CC-DD-EE-03";
  assert.deepEqual(
    nearby([other, hidden, pad].join("\n"), pad, pad).map((p) => [
      p.name,
      p.paired,
      p.on,
    ]),
    [
      ["Mando", true, true],
      ["Otro", false, false],
    ],
  );
  const disk = (o: object) => ({
    label: null,
    size: "8G",
    fstype: null,
    type: "part",
    tran: null,
    mountpoint: null,
    ...o,
  });
  assert.deepEqual(
    sticks(
      JSON.stringify({
        blockdevices: [
          disk({
            path: "/dev/nvme0n1",
            tran: "nvme",
            children: [disk({ path: "/dev/nvme0n1p1", fstype: "xfs" })],
          }),
          disk({
            path: "/dev/sda",
            tran: "usb",
            children: [
              disk({ path: "/dev/sda1", fstype: "exfat", label: "FOTOS" }),
            ],
          }),
        ],
      }),
    ).map((s) => [s.id, s.name]),
    [["/dev/sda1", "FOTOS · 8G"]],
    "nunca el disco del equipo",
  );
  assert.deepEqual(screenOf(written({ scale: 150, mode: "tele" })), {
    scale: 150,
    mode: "tele",
  });
  assert.deepEqual(screenOf("escala=900\nmodo=x\n"), usual);
});

test("consola: solo puede lo suyo, y la pantalla sale como se eligió", (t) => {
  const box: any = {
    polkit: {
      Result: { YES: "sí", NOT_HANDLED: "no" },
      addRule: (f: any) => (box.rule = f),
    },
  };
  vm.runInNewContext(
    fs.readFileSync("kiosko/sistema/49-megu.rules", "utf8"),
    box,
  );
  const may = (id: string, more: Record<string, string> = {}, user = "megu") =>
    box.rule({ id, lookup: (k: string) => more[k] }, { user }) === "sí";
  const units = "org.freedesktop.systemd1.manage-units";
  assert.ok(may(units, { unit: "megu-actualizar.service", verb: "start" }));
  assert.ok(!may(units, { unit: "sshd.service", verb: "start" }));
  assert.ok(!may(units, { unit: "megu-actualizar.service", verb: "stop" }));
  assert.ok(may("org.freedesktop.NetworkManager.network-control"));
  assert.ok(may("org.freedesktop.udisks2.filesystem-mount"));
  assert.ok(!may("org.freedesktop.udisks2.modify-device"));
  assert.ok(!may("org.freedesktop.NetworkManager.network-control", {}, "ana"));

  const tmp = temporary("pantalla"),
    bin = tmp + "/bin",
    log = tmp + "/dicho";
  put(bin + "/curl", "#!/bin/bash\necho 100\n", 0o755);
  put(bin + "/pgrep", "#!/bin/bash\nexit 1\n", 0o755);
  put(
    bin + "/wlr-randr",
    `#!/bin/bash\n[[ $# == 0 ]] && echo 'HDMI-A-1 "TV"' || echo "randr $*" >> ${log}\n`,
    0o755,
  );
  put(bin + "/chromium-browser", `#!/bin/bash\necho "$1" >> ${log}\n`, 0o755);
  const open = () => {
    fs.rmSync(log, { force: true });
    spawnSync("bash", ["kiosko/sesion/navegador"], {
      env: {
        ...process.env,
        PATH: bin + ":" + process.env.PATH,
        MEGU_DATA: tmp,
        MEGU_PERFIL: tmp + "/perfil",
        MEGU_LATIDO: ".2",
      },
      timeout: 15000,
    });
    return fs.readFileSync(log, "utf8").trim().split("\n");
  };
  assert.deepEqual(open(), [
    "randr --output HDMI-A-1 --mode 1920x1080@60",
    "--force-device-scale-factor=1.25",
  ]);
  put(tmp + "/pantalla", written({ scale: 100, mode: "tele" }));
  assert.deepEqual(open(), [
    "randr --output HDMI-A-1 --preferred",
    "--force-device-scale-factor=1.00",
  ]);
});

test("actualizar: cambia el programa, y vuelve el de antes si el nuevo falla", () => {
  const tmp = temporary("actualizar"),
    opt = tmp + "/opt",
    home = tmp + "/casa",
    bin = tmp + "/bin";
  const program = (dir: string, version: string, extra = "") => {
    put(dir + "/server.ts", version);
    put(dir + "/node_modules/x/index.js", "");
    fs.cpSync("kiosko", dir + "/kiosko", { recursive: true });
    if (extra) fs.appendFileSync(dir + "/kiosko/" + extra, "\n# otro\n");
  };
  put(bin + "/systemctl", "#!/bin/bash\n", 0o755);
  // La página solo da señales con las versiones que funcionan.
  put(
    bin + "/curl",
    `#!/bin/bash\ngrep -q rota ${opt}/server.ts && echo 60000 || echo 50\n`,
    0o755,
  );
  fs.mkdirSync(home + "/datos", { recursive: true });
  const update = (version: string, extra = "") => {
    fs.rmSync(opt, { recursive: true, force: true });
    program(opt, "vieja");
    put(opt + "/.megu-kiosko", "");
    const next = tmp + "/nueva";
    fs.rmSync(next, { recursive: true, force: true });
    program(next, version, extra);
    put(next + "/dist/index.html", "");
    const from = home + "/.actualizacion";
    fs.mkdirSync(from, { recursive: true });
    execFileSync("tar", [
      "-czf",
      from + "/megu.tar.gz",
      "-C",
      next,
      "--exclude=./dist",
      ".",
    ]);
    execFileSync("tar", ["-czf", from + "/dist.tar.gz", "-C", next, "dist"]);
    if (extra === "corte") fs.truncateSync(from + "/megu.tar.gz", 500);
    const r = spawnSync("bash", ["kiosko/actualizar"], {
      env: {
        ...process.env,
        PATH: bin + ":" + process.env.PATH,
        MEGU_OPT: opt,
        MEGU_CASA: home,
        MEGU_ESPERA: "8",
        MEGU_FIRME: "2",
      },
      encoding: "utf8",
      timeout: 60000,
    });
    const said = JSON.parse(
      fs.readFileSync(home + "/datos/actualizacion.json", "utf8"),
    );
    assert.equal(said.ok, r.status === 0, r.stderr);
    for (const left of [".nuevo", ".viejo", ".malo"])
      assert.ok(!fs.existsSync(opt + left), left);
    return [said.ok, fs.readFileSync(opt + "/server.ts", "utf8")];
  };
  assert.deepEqual(update("nueva"), [true, "nueva"]);
  assert.deepEqual(update("rota"), [false, "vieja"]);
  assert.deepEqual(update("nueva", "corte"), [false, "vieja"]);
  for (const f of ["actualizar", "estado", "sistema/49-megu.rules"])
    assert.deepEqual(update("nueva", f), [false, "vieja"], f);
});

test("consola: ajustes desde la TV, copia en USB, limpiar y subtítulos", async (t) => {
  const { tmp, base, call, p, errors } = await server(t, 4413, {
    MEGU_KIOSKO: "prueba",
  });
  const save = tmp + "/roms/partidas/snes/Juego.sfc.state";
  put(save, "partida buena");
  await p.setViewportSize({ width: 1536, height: 864 });
  await p.goto(base + "#/configuracion");
  const panel = p.locator("section", {
    has: p.getByRole("heading", { name: "Esta consola" }),
  });
  await panel.waitFor();
  await panel.scrollIntoViewIfNeeded();
  await photo(p, "consola");

  // Wi-Fi: una clave corta se dice al momento.
  await panel.getByRole("button", { name: "Redes" }).click();
  const wifi = p.getByRole("dialog", { name: "Wi-Fi" });
  await wifi.getByRole("button", { name: /Casa 5G/ }).click();
  await wifi.getByLabel("Clave del Wi-Fi").fill("corta");
  await wifi.getByRole("button", { name: "Conectar" }).click();
  await wifi.getByText("al menos ocho letras").waitFor();
  await wifi.getByLabel("Clave del Wi-Fi").fill("una-clave-larga");
  await wifi.getByRole("button", { name: "Conectar" }).click();
  await wifi.locator("[aria-pressed=true]", { hasText: "Casa 5G" }).waitFor();
  await photo(p, "wifi");
  await wifi.getByRole("button", { name: "Cerrar" }).click();

  // Mandos.
  await panel.getByRole("button", { name: "Mandos" }).click();
  const pads = p.getByRole("dialog", { name: "Mandos Bluetooth" });
  await pads.getByRole("button", { name: /Otro mando/ }).click();
  await pads
    .locator("[aria-pressed=true]", { hasText: "Otro mando" })
    .waitFor();
  await pads.getByRole("button", { name: "Cerrar" }).click();

  // Tamaño.
  await panel.getByLabel(/Tamaño de todo/).selectOption("150");
  await until(
    async () =>
      fs.existsSync(tmp + "/pantalla") &&
      fs.readFileSync(tmp + "/pantalla", "utf8"),
    (s) => s === "escala=150\nmodo=1080\n",
  );

  // Guardar, estropear la partida y recuperarla.
  await panel.getByRole("button", { name: "Abrir" }).click();
  const usb = p.getByRole("dialog", { name: "Memoria USB" });
  await usb.getByRole("button", { name: /USB de prueba/ }).click();
  await usb.getByRole("button", { name: /Guardar una copia/ }).click();
  await usb.getByText("Guardado: 1 perfil y 1 archivo de partidas").waitFor();
  await photo(p, "usb");
  fs.writeFileSync(save, "partida mala");
  await usb.getByRole("button", { name: /Recuperar la copia/ }).click();
  await usb.getByRole("button", { name: "Recuperar", exact: true }).click();
  await usb.getByText("Recuperado: 1 perfil").waitFor();
  assert.equal(fs.readFileSync(save, "utf8"), "partida buena");
  const before = tmp + "/copias/antes-usb",
    [last] = fs.readdirSync(before);
  assert.equal(
    fs.readFileSync(
      before + "/" + last + "/partidas/snes/Juego.sfc.state",
      "utf8",
    ),
    "partida mala",
    "lo de antes queda guardado",
  );
  // Una copia dañada no cambia nada.
  const stick = tmp + "/usb-de-prueba/Megu",
    [copy] = fs.readdirSync(stick),
    people = stick + "/" + copy + "/perfiles";
  fs.writeFileSync(people + "/" + fs.readdirSync(people)[0], "{");
  fs.writeFileSync(save, "sigue");
  await assert.rejects(
    call("consola/usb", { id: "/dev/prueba", action: "recuperar", copy }),
  );
  assert.equal(fs.readFileSync(save, "utf8"), "sigue");
  await assert.rejects(
    call("consola/usb", {
      id: "/dev/prueba",
      action: "recuperar",
      copy: "../..",
    }),
  );
  await usb.getByRole("button", { name: "Cerrar" }).click();

  assert.deepEqual(errors, []);
});

test("limpiar: solo lo que vieron todos, ni de hoy ni fuera de la lista", async (t) => {
  const { tmp, base, call, p } = await server(t, 4414),
    { files } = await call("state"),
    [one, two] = [...files].sort(),
    kept = () => fs.readdirSync(tmp + "/library").length,
    // Lo que se vio otro día entra con una copia.
    saw = async (keys: string[], at: number) => {
      const { p: mine } = await call("state");
      await call("import", {
        mode: "replace",
        input: {
          ...mine,
          catalog: [],
          watch: Object.fromEntries(
            keys.map((k) => [k, { pos: 100, seen: true, at, seconds: 100 }]),
          ),
        },
      });
    };
  await saw([one], Date.now());
  assert.equal((await call("spent", {})).rows.length, 0, "hoy mismo no");
  await saw([one], Date.now() - 3 * 864e5);
  assert.deepEqual(
    (await call("spent", {})).rows.map((r: any) => r.key),
    [one],
  );
  assert.equal((await call("clean", { keys: [two] })).freed, 0);
  assert.equal(kept(), 3);
  // Otro perfil que va por la mitad lo conserva.
  await call("profile", { name: "Otra" });
  await call("flags", {
    id: +one.split(":")[0],
    value: {
      list: true,
      favorite: false,
      status: "Pendiente",
      rating: 0,
      at: 0,
    },
  });
  await call("watch", {
    keys: [two],
    value: { pos: 40, seen: false, seconds: 0 },
  });
  assert.equal(
    (await call("spent", {})).rows.length,
    0,
    "la otra lo está viendo",
  );
  await call("profile", { index: 1, name: "Otra", remove: true });

  await p.goto(base + "#/configuracion");
  await p.getByRole("button", { name: "Revisar" }).click();
  const ask = p.getByRole("dialog", { name: "Episodios ya vistos" });
  await photo(p, "limpiar");
  await ask.getByRole("button", { name: "Cancelar" }).click();
  assert.equal(kept(), 3);
  await p.getByRole("button", { name: "Revisar" }).click();
  await ask.getByRole("button", { name: /^Borrar 1/ }).click();
  await ask.waitFor({ state: "detached" });
  assert.equal(kept(), 2);
  const after = await call("state");
  assert.ok(!after.files.includes(one));
  assert.ok(after.p.watch[one].seen, "el progreso se queda");
});

test("seguir: baja solo lo nuevo de lo que se ve, y una sola vez", async (t) => {
  const [a, b] = JSON.parse(fs.readFileSync("tests/fixtures/catalog.json", "utf8")),
    // Emitido hace una hora: con su enlace ya conocido, sin buscar en internet.
    card = (x: any) => ({
      ...x,
      status: "RELEASING",
      airingSchedule: {
        nodes: [{ episode: 1, airingAt: Math.floor(Date.now() / 1000) - 3600 }],
      },
    });
  const { call } = await server(t, 4415, { MEGU_SPARE: "1000" }, (tmp) => {
    const base = open(tmp + "/megu.sqlite");
    base.saveItems({ [a.id]: card(a), [b.id]: card(b) });
    base.save("season", {
      at: Date.now(),
      name: "Prueba",
      ids: [],
      today: [],
      about: {},
      week: [a, b].map((x) => ({ id: x.id, ep: 1, at: Date.now() - 36e5 })),
    });
    base.save(
      "listings",
      Object.fromEntries(
        [a, b].map((x) => [
          x.id,
          {
            at: Date.now(),
            offers: {
              [x.id + ":1:1"]: {
                provider: "MEGA",
                episode: 1,
                url: "https://mega.nz/file/abcdefgh#" + "A".repeat(43),
                audio: "Japonés",
                quality: 1080,
                codec: "H.264",
                size: 5e7,
              },
            },
          },
        ]),
      ),
    );
    base.db.close();
  });
  const jobs = async () => (await call("state")).jobs.map((j: any) => j.key),
    { root, limit } = (await call("state")).config,
    ask = (follow: string) => call("config", { root, limit, follow });
  await call("flags", {
    id: a.id,
    value: {
      list: true,
      favorite: false,
      status: "En emisión",
      rating: 0,
      at: 0,
    },
  });
  await sleep(500);
  assert.deepEqual(await jobs(), [], "apagado no baja nada");
  await ask("always");
  await until(jobs, (l) => l.length === 1);
  assert.deepEqual(await jobs(), [a.id + ":1:1"], "la que no sigues, no");
  await call("task", { key: a.id + ":1:1", action: "Cancelada" });
  await call("clear", {}).catch(() => {});
  await ask("always");
  await sleep(500);
  assert.ok(
    (await call("state")).jobs.every((j: any) => j.state === "Cancelada"),
    "si la cancelas no vuelve",
  );
});

test("subtítulos: tamaño, fondo y retraso", async (t) => {
  const { base, call, p, errors } = await server(t, 4416, {}, (tmp) => {
    const file = tmp + "/library/Naruto S01E01.webm",
      plain = tmp + "/plain.webm";
    fs.renameSync(file, plain);
    put(tmp + "/s.srt", "1\n00:00:10,000 --> 00:01:30,000\nHola, Megumin\n");
    execFileSync("ffmpeg", [
      ..."-nostdin -loglevel error -i".split(" "),
      plain,
      "-i",
      tmp + "/s.srt",
      ..."-map 0 -map 1 -c:v copy -c:s webvtt -metadata:s:s:0 language=spa".split(
        " ",
      ),
      file,
    ]);
  });
  const { files, p: me } = await call("state"),
    k = [...files].sort()[0];
  await call("prefs", { ...me.prefs, subSize: 170, subBox: false });
  await call("watch", {
    keys: [k],
    value: { pos: 40, seen: false, seconds: 0 },
  });
  await p.goto(base + "#/anime/20");
  await p
    .getByRole("button", { name: /^(Ver|Continuar|Seguir)/ })
    .first()
    .click();
  const start = () =>
    p.evaluate(() => {
      const t = [...document.querySelector("video")!.textTracks].find(
        (x) => x.mode !== "disabled",
      );
      return t?.cues?.[0]?.startTime;
    });
  await p.locator(".player.bare").waitFor();
  await until(start, (v) => v === 10);
  await p.locator("video").evaluate((v: HTMLVideoElement) => v.pause());
  await photo(p, "subtitulos");
  const press = async (name: string) => {
    await p.mouse.move(300 + Math.random() * 50, 300);
    await p.getByRole("button", { name: "Opciones de reproducción" }).click();
    await p.getByRole("menuitem", { name }).click();
  };
  await press("Medio segundo después");
  await until(start, (v) => v === 10.5);
  await press("Medio segundo después");
  await until(start, (v) => v === 11);
  await press("En su sitio");
  await until(start, (v) => v === 10);
  assert.deepEqual(errors, []);
});

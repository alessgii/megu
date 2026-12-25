// Una consola en marcha: RetroArch en WebAssembly dentro de su propio marco. Al quitar el marco se
// libera todo. Megu la maneja desde fuera con window.consola; aquí no se atiende el teclado.
const home = "/home/web_user/retroarch/userdata",
  wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Cada botón de RetroPad tiene una tecla propia por jugador.
const buttons = "b y select start up down left right a x l r".split(" "),
  codes = [
    [
      "KeyA",
      "KeyB",
      "KeyC",
      "KeyD",
      "KeyE",
      "KeyF",
      "KeyG",
      "KeyH",
      "KeyI",
      "KeyJ",
      "KeyK",
      "KeyL",
    ],
    [
      "KeyM",
      "KeyN",
      "KeyO",
      "KeyP",
      "KeyQ",
      "KeyR",
      "KeyS",
      "KeyT",
      "KeyU",
      "KeyV",
      "KeyW",
      "KeyX",
    ],
  ];

// El teclado es de Megu: nada de aquí dentro se queda con el foco.
HTMLElement.prototype.focus = () => {};
window.focus = () => {};
// Un punto de la consola es un punto del lienzo, sea cual sea la densidad de la pantalla.
Object.defineProperty(window, "devicePixelRatio", { value: 1 });
const Watch = window.ResizeObserver;
window.ResizeObserver = class {
  constructor(f) {
    this.o = new Watch((all) =>
      f(all.map(({ target, contentRect }) => ({ target, contentRect }))),
    );
  }
  observe(e) {
    this.o.observe(e);
  }
  unobserve(e) {
    this.o.unobserve(e);
  }
  disconnect() {
    this.o.disconnect();
  }
};

// El sonido usa el permiso de la página de Megu, donde se pulsan las teclas.
const contexts = [],
  gains = [],
  Real = parent.AudioContext;
window.AudioContext = function (o) {
  const c = new Real(o);
  // Pausar uno que se está cerrando no es un fallo.
  for (const f of ["suspend", "resume"])
    c[f] = () => Real.prototype[f].call(c).catch(() => {});
  // Y pasa por el volumen de Megu antes de llegar a los altavoces.
  const out = c.createGain();
  out.gain.value = loud;
  out.connect(c.destination);
  Object.defineProperty(c, "destination", { value: out });
  gains.push(out);
  contexts.push(c);
  return c;
};
let loud = 1,
  shoot;
// A 60 cuadros aunque la pantalla vaya a 120 o 144.
const raf = window.requestAnimationFrame.bind(window),
  beat = 1000 / 60;
let due = 0,
  frozen = false,
  waiting = null,
  turns = 0,
  frames = 0,
  busy = 0;
window.requestAnimationFrame = (f) => {
  const turn = (t) => {
    turns++;
    if (frozen) return void (waiting = () => raf(turn));
    // Con margen: a 60 Hz el aviso baila unos milisegundos y no debe costar un cuadro.
    if (t < due - 6) return raf(turn);
    due = t - due > 100 ? t + beat : due + beat;
    frames++;
    const from = performance.now();
    try {
      f(t);
    } catch (e) {
      frozen = true;
      log.push("[ERROR] " + e.message);
      parent.postMessage("consola-rota", location.origin);
      return;
    }
    // La imagen solo está en el lienzo hasta que acaba el cuadro: se copia aquí mismo.
    const shot = shoot;
    shoot = undefined;
    shot?.();
    busy += performance.now() - from;
  };
  return raf(turn);
};

let module, name, sram, state;
const log = [];
const read = (path) => {
  try {
    return module.FS.readFile(path);
  } catch {}
};
// RetroArch escribe en segundo plano: se espera a que el archivo deje de crecer.
async function written(path, most = 6000) {
  let before = -1;
  for (const end = performance.now() + most; performance.now() < end;) {
    await wait(40);
    let size = 0;
    try {
      size = module.FS.stat(path).size;
    } catch {}
    if (size && size === before) return read(path);
    before = size;
  }
}
const drop = (path) => {
  try {
    module.FS.unlink(path);
  } catch {}
};

window.consola = {
  log,
  // Coste medio de cada cuadro, para medir.
  cost: () => ({ turns, frames, busy }),
  async start({ core, base, files, width, height, options, saved, left }) {
    const canvas = document.getElementById("canvas"),
      fit = () => {
        // El lienzo tiene el tamaño de la consola y lo amplía la tarjeta gráfica.
        const k = Math.min(innerWidth / width, innerHeight / height);
        canvas.style.width = width + "px";
        canvas.style.height = height + "px";
        canvas.style.transform = `scale(${k}) translate(-50%, -50%)`;
      };
    addEventListener("resize", fit);
    fit();
    const factory = (await import(`${base}${core}_libretro.js`)).default;
    const note = (...a) => {
      log.push(a.join(" "));
      if (log.length > 400) log.shift();
    };
    module = await factory({
      canvas,
      noInitialRun: true,
      noExitRuntime: false,
      preRun: [],
      locateFile: () => `${base}${core}_libretro.wasm`,
      print: note,
      printErr: note,
      monitorRunDependencies() {},
    });
    const { FS } = module,
      [main] = files,
      content = home + "/content/" + main.name;
    name = main.name.replace(/\.[^.]*$/, "");
    sram = `${home}/saves/${name}.srm`;
    state = `${home}/states/${name}.state`;
    for (const d of ["content", "saves", "states", "system", "config"])
      FS.mkdirTree(home + "/" + d);
    for (const f of files) FS.writeFile(home + "/content/" + f.name, f.data);
    if (saved) FS.writeFile(sram, saved);
    if (left) FS.writeFile(state + ".auto", left);
    const config = {
      menu_driver: "rgui",
      audio_driver: "rwebaudio",
      audio_latency: 96,
      // La imagen no espera al sonido: si el reloj de audio se atrasa, se congelaría el juego.
      audio_sync: false,
      input_driver: "rwebinput",
      input_joypad_driver: "null",
      input_autodetect_enable: false,
      video_font_enable: false,
      video_smooth: false,
      video_shader_enable: false,
      video_scale_integer: false,
      aspect_ratio_index: 24,
      video_aspect_ratio_auto: false,
      pause_nonactive: false,
      savestate_auto_load: true,
      savestate_auto_save: false,
      savestate_thumbnail_enable: false,
      savefile_directory: home + "/saves",
      savestate_directory: home + "/states",
      system_directory: home + "/system",
      sort_savefiles_enable: false,
      sort_savestates_enable: false,
      sort_savefiles_by_content_enable: false,
      sort_savestates_by_content_enable: false,
      core_options_path: home + "/retroarch-core-options.cfg",
      global_core_options: true,
      config_save_on_exit: false,
      suspend_screensaver_enable: false,
      rewind_enable: false,
      run_ahead_enabled: false,
      input_max_users: 2,
    };
    for (const k of "toggle_fast_forward hold_fast_forward toggle_slowmotion hold_slowmotion save_state load_state toggle_fullscreen exit_emulator state_slot_increase state_slot_decrease play_replay record_replay halt_replay pause_toggle frame_advance reset cheat_index_plus cheat_index_minus cheat_toggle screenshot audio_mute osk_toggle netplay_game_watch netplay_player_chat netplay_ping_toggle volume_up volume_down fps_toggle menu_toggle desktop_menu_toggle game_focus_toggle grab_mouse_toggle shader_next shader_prev shader_toggle rewind disk_eject_toggle disk_next disk_prev runahead_toggle recording_toggle streaming_toggle ai_service".split(
      " ",
    ))
      config["input_" + k] = "nul";
    codes.forEach((set, player) => {
      for (const axis of ["l_x", "l_y", "r_x", "r_y"])
        for (const way of ["plus", "minus"])
          config[`input_player${player + 1}_${axis}_${way}`] = "nul";
      for (const extra of ["l2", "r2", "l3", "r3", "turbo"])
        config[`input_player${player + 1}_${extra}`] = "nul";
      set.forEach((code, i) => {
        config[`input_player${player + 1}_${buttons[i]}`] = code
          .slice(3)
          .toLowerCase();
      });
    });
    const ini = (o) =>
      Object.entries(o)
        .map(([k, v]) => `${k} = "${v}"\n`)
        .join("");
    FS.writeFile(home + "/retroarch.cfg", ini(config));
    FS.writeFile(home + "/retroarch-core-options.cfg", ini(options));
    module.callMain([content, "-v", "-c", home + "/retroarch.cfg"]);
  },
  press(player, button, down) {
    const code = codes[player]?.[buttons.indexOf(button)];
    if (!code) return;
    for (const c of contexts)
      if (c.state === "suspended" && !frozen) void c.resume();
    const e = new KeyboardEvent(down ? "keydown" : "keyup", {
      code,
      key: code.slice(3).toLowerCase(),
      keyCode: code.charCodeAt(3),
      bubbles: true,
    });
    document.getElementById("canvas").dispatchEvent(e);
  },
  // Lo que el juego guarda por su cuenta (la pila del cartucho).
  async battery() {
    if (frozen) return read(sram);
    drop(sram);
    module._cmd_savefiles();
    return (await wait(60), read(sram));
  },
  // La partida tal y como está ahora mismo.
  async snapshot() {
    drop(state);
    module._cmd_save_state();
    return written(state);
  },
  // El cuadro que se está viendo, o nada si la consola no pinta.
  picture: () =>
    new Promise((done) => {
      const timer = setTimeout(done, 120);
      shoot = () => {
        clearTimeout(timer);
        const from = document.getElementById("canvas"),
          to = document.createElement("canvas");
        to.width = from.width;
        to.height = from.height;
        try {
          to.getContext("2d").drawImage(from, 0, 0);
          done(to.toDataURL("image/webp", 0.8));
        } catch {
          done();
        }
      };
    }),
  hold(on) {
    if (on) module._cmd_pause();
    else module._cmd_unpause();
  },
  reset() {
    module._cmd_reset();
  },
  volume(on) {
    for (const c of contexts) void (on && !frozen ? c.resume() : c.suspend());
  },
  loud(v) {
    loud = v;
    for (const g of gains) g.gain.value = v;
  },
  freeze(on, sound = true) {
    if (frozen === on) return;
    frozen = on;
    for (const c of contexts) void (on || !sound ? c.suspend() : c.resume());
    if (!on) {
      due = 0;
      const go = waiting;
      waiting = null;
      go?.();
    }
  },
  close() {
    frozen = true;
    for (const c of contexts) void c.close().catch(() => {});
  },
};
parent.postMessage("consola", location.origin);

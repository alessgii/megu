"""Los motores nativos. Todos se manejan igual: abrir, detener, seguir y cerrar; cada uno dice qué más sabe hacer.

Cada juego nativo es otro programa. Aquí se le habla por su entrada estándar, nunca por red:
el puerto de órdenes de RetroArch escucha en todas las direcciones.
"""

import json
import os
import queue
import re
import shlex
import shutil
import signal
import subprocess
import sys
import threading
import time
import zipfile

from evdev import ecodes as e
from gi.repository import GLib

RETROARCH = os.environ.get("MEGU_RETROARCH", "/usr/bin/retroarch")
CORES = os.environ.get("MEGU_NUCLEOS", "/usr/lib64/libretro")
# Qué núcleo abre cada consola.
SYSTEMS = {"ps1": "pcsx_rearmed_libretro.so"}
HATS = {e.ABS_HAT0X, e.ABS_HAT0Y}


class Failed(Exception):
    """Lo que se le puede enseñar a quien juega."""


def numbers(dev):
    """Cómo numera RetroArch los botones y los ejes de un mando (udev_joypad.c)."""
    caps = dev.capabilities()
    keys = set(caps.get(e.EV_KEY, []))
    order = [
        *range(e.KEY_UP, e.KEY_DOWN + 1),
        *range(e.BTN_MISC, e.KEY_MAX),
        *range(0, e.KEY_UP),
        *range(e.KEY_DOWN + 1, e.BTN_MISC),
    ]
    buttons = {code: n for n, code in enumerate(c for c in order if c in keys)}
    axes = [c for c, i in sorted(caps.get(e.EV_ABS, [])) if c < e.ABS_MISC and not e.ABS_HAT0X <= c <= e.ABS_HAT3Y and i.max > i.min]
    return buttons, {code: n for n, code in enumerate(axes)}


def binds(pad, player):
    """Los botones de un mando, escritos para RetroArch. No depende de que conozca el modelo."""
    buttons, axes = numbers(pad.dev)
    place = {n: code for code, n in pad.order.items()}
    out = {}
    # Del orden de los navegadores a los nombres de RetroArch, que son los de Super Nintendo.
    for n, name in {
        0: "b", 1: "a", 2: "y", 3: "x", 4: "l", 5: "r", 6: "l2", 7: "r2",
        8: "select", 9: "start", 10: "l3", 11: "r3",
    }.items():  # fmt: skip
        if place.get(n) in buttons:
            out[name + "_btn"] = buttons[place[n]]
    for code, n in pad.pulls.items():
        if code in axes:
            out[{6: "l2", 7: "r2"}[n] + "_axis"] = f"+{axes[code]}"
    if HATS <= set(pad.span):
        out |= {d + "_btn": "h0" + d for d in ("up", "down", "left", "right")}
    else:
        for d, code in (("up", e.BTN_DPAD_UP), ("down", e.BTN_DPAD_DOWN), ("left", e.BTN_DPAD_LEFT), ("right", e.BTN_DPAD_RIGHT)):
            if code in buttons:
                out[d + "_btn"] = buttons[code]
    right = (e.ABS_RX, e.ABS_RY) if e.ABS_RX in axes else (e.ABS_Z, e.ABS_RZ)
    for stick, (x, y) in (("l", (e.ABS_X, e.ABS_Y)), ("r", right)):
        for axis, code in (("x", x), ("y", y)):
            if code in axes:
                out[f"{stick}_{axis}_plus_axis"] = f"+{axes[code]}"
                out[f"{stick}_{axis}_minus_axis"] = f"-{axes[code]}"
    return {f"input_player{player}_{k}": v for k, v in out.items()}


def sdl(pad):
    """Los botones de un mando para un SDL antiguo, si es de los que lee mal; si no, nada.

    El de BattleShip (2.0.20) no conoce los gatillos ABS_GAS y ABS_BRAKE, y toma por gatillos el palito derecho:
    en reposo está a la mitad, y el escudo se queda puesto. Los SDL nuevos ya lo hacen así (SDL_sysjoystick.c).
    """
    abs_ = [c for c, _ in sorted(pad.dev.capabilities().get(e.EV_ABS, []))]
    if not {e.ABS_GAS, e.ABS_BRAKE} <= set(abs_) or e.ABS_RX in abs_:
        return ""
    keys = pad.dev.capabilities().get(e.EV_KEY, [])
    buttons = {c: n for n, c in enumerate(sorted(keys, key=lambda c: (c < e.BTN_JOYSTICK, c)))}
    axes = {c: n for n, c in enumerate(c for c in abs_ if not e.ABS_HAT0X <= c <= e.ABS_HAT3Y)}
    i = pad.dev.info
    out = ["".join(n.to_bytes(2, "little").hex() + "0000" for n in (i.bustype, i.vendor, i.product, i.version)), "Mando"]
    place = {n: code for code, n in pad.order.items() if code in buttons}
    for n, name in {
        0: "a", 1: "b", 2: "x", 3: "y", 4: "leftshoulder", 5: "rightshoulder",
        8: "back", 9: "start", 10: "leftstick", 11: "rightstick", 16: "guide",
    }.items():  # fmt: skip
        if n in place:
            out.append(f"{name}:b{buttons[place[n]]}")
    for name, code in (("leftx", e.ABS_X), ("lefty", e.ABS_Y), ("rightx", e.ABS_Z), ("righty", e.ABS_RZ), ("lefttrigger", e.ABS_BRAKE), ("righttrigger", e.ABS_GAS)):
        if code in axes:
            out.append(f"{name}:a{axes[code]}")
    if HATS <= set(abs_):
        out += ["dpup:h0.1", "dpright:h0.2", "dpdown:h0.4", "dpleft:h0.8"]
    return ",".join([*out, "platform:Linux"])


class Seats:
    """Qué mando ocupa cada puesto de RetroArch, y si sus botones son los que se le dijeron al abrir.

    udev_joypad.c: al empezar van por orden; quien se va deja su hueco y quien llega ocupa el primero libre.
    Los botones solo se leen al abrir: un mando que no encaja necesita que el juego se abra otra vez.
    """

    PLAYERS = 2

    def __init__(self, pads, order):
        """`pads`, por orden de jugador; `order`, los mismos según los numera udev."""
        self.slots = list(order)
        self.players = [(self.slots.index(p), binds(p, 0)) for p in pads[: self.PLAYERS]]
        # Al puesto que sobra se le dan los botones del primero: otro mando igual entra sin más.
        while self.players and len(self.players) < self.PLAYERS:
            used = {slot for slot, _ in self.players}
            self.players.append((next(n for n in range(self.PLAYERS) if n not in used), self.players[0][1]))

    def settings(self):
        out = {}
        for i, (slot, shape) in enumerate(self.players, 1):
            out |= {k.replace("player0", f"player{i}"): v for k, v in shape.items()} | {f"input_player{i}_joypad_index": slot}
        return out

    def add(self, pad):
        if None in self.slots:
            self.slots[self.slots.index(None)] = pad
        else:
            self.slots.append(pad)

    def drop(self, pad):
        if pad in self.slots:
            self.slots[self.slots.index(pad)] = None

    def fits(self, pad):
        return pad in self.slots and (self.slots.index(pad), binds(pad, 0)) in self.players

    def wants(self, pad):
        """No puede jugar y queda sitio para él."""
        return not self.fits(pad) and sum(p is not None and self.fits(p) for p in self.slots) < self.PLAYERS


class RetroArch:
    """Un juego abierto en RetroArch, sin sus menús. Las órdenes van de una en una, en otro hilo."""

    OFFERS = ("pausa", "guardar", "reiniciar")

    def __init__(self, system, disc, saves, run, pads, fresh, ended, again=0.0):
        self.saves, self.name = saves, os.path.splitext(os.path.basename(disc))[0]
        self.state = os.path.join(saves, self.name + ".state")
        self.ended = ended
        self.answers = queue.Queue()
        self.jobs = queue.Queue()
        core = os.path.join(CORES, SYSTEMS[system])
        for needed, what in ((RETROARCH, "RetroArch"), (core, "el motor de PS1")):
            if not os.path.exists(needed):
                raise Failed(f"Falta {what}")
        os.makedirs(saves, mode=0o700, exist_ok=True)
        os.makedirs(run, mode=0o700, exist_ok=True)
        # RetroArch carga al empezar lo que se llame «.auto»: así no se ve el arranque del juego.
        auto = self.state + ".auto"
        # Al abrirlo otra vez por un mando ya está ahí el punto exacto en el que iba.
        if not again:
            if os.path.exists(auto):
                os.unlink(auto)
            if os.path.exists(self.state) and not fresh:
                shutil.copyfile(self.state, auto)
        # Sin la ficha del núcleo, que Fedora no trae, preguntarle el estado a RetroArch 1.22.0 lo tumba.
        with open(os.path.join(run, SYSTEMS[system].replace(".so", ".info")), "w", encoding="utf-8") as f:
            f.write(f'display_name = "{system}"\nsystemid = "{system}"\nsupported_extensions = "cue|chd|pbp|m3u"\n')
        config = os.path.join(run, "retroarch.cfg")
        with open(config, "w", encoding="utf-8") as f:
            for k, v in (self.settings(run) | pads).items():
                f.write(f'{k} = "{v}"\n')
        self.log = open(os.path.join(run, "retroarch.log"), "w")  # noqa: SIM115
        self.app = subprocess.Popen(
            # Si Shell se cae, el juego se cierra por las buenas: sin él no habría forma de manejarlo.
            ["setpriv", "--pdeathsig", "TERM", RETROARCH, "--config", config, "-L", core, disc],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log,
        )  # fmt: skip
        # Lo jugado, sin contar las pausas.
        self.before, self.since = again, time.monotonic()
        threading.Thread(target=self.listen, daemon=True).start()
        threading.Thread(target=self.work, daemon=True).start()

    def settings(self, run):
        off = {
            "network_cmd_enable", "quit_press_twice", "config_save_on_exit", "pause_nonactive",
            "pause_on_disconnect", "input_autodetect_enable", "menu_enable_widgets", "video_font_enable",
            "savestate_auto_save", "savestate_auto_index", "savestate_thumbnail_enable",
            "sort_savefiles_enable", "sort_savestates_enable", "sort_savefiles_by_content_enable",
            "sort_savestates_by_content_enable", "history_list_enable", "content_runtime_log",
            "check_firmware_before_loading", "discord_allow", "cheevos_enable", "auto_overrides_enable",
            "auto_remaps_enable", "auto_shaders_enable", "suspend_screensaver_enable",
        }  # fmt: skip
        # Ninguna tecla abre sus menús ni lo cierra sin guardar: eso lo hace la guía.
        keys = {
            "menu_toggle", "exit_emulator", "close_content", "save_state", "load_state", "reset", "toggle_fullscreen",
            "toggle_fast_forward", "hold_fast_forward", "toggle_slowmotion", "hold_slowmotion", "rewind",
            "pause_toggle", "frame_advance", "state_slot_increase", "state_slot_decrease", "screenshot",
            "audio_mute", "volume_up", "volume_down", "cheat_toggle", "cheat_index_plus", "cheat_index_minus",
            "shader_toggle", "shader_next", "shader_prev", "disk_eject_toggle", "disk_next", "disk_prev",
            "game_focus_toggle", "grab_mouse_toggle", "desktop_menu_toggle", "fps_toggle", "netplay_game_watch",
            "netplay_player_chat", "netplay_ping_toggle", "movie_record_toggle", "osk_toggle", "ai_service",
        }  # fmt: skip
        return (
            {k: "false" for k in off}
            | {f"input_{k}": "nul" for k in keys}
            | {
                "stdin_cmd_enable": "true",
                "libretro_directory": CORES,
                "libretro_info_path": run,
                "savestate_auto_load": "true",
                "savefile_directory": self.saves,
                "savestate_directory": self.saves,
                "system_directory": self.saves,
                "core_options_path": os.path.join(run, "opciones.cfg"),
                "global_core_options": "true",
                "autosave_interval": "30",
                "menu_driver": "null",
                "input_menu_toggle_gamepad_combo": "0",
                "input_quit_gamepad_combo": "0",
                "input_joypad_driver": "null" if os.environ.get("MEGU_SOLO_MANDO") else "udev",
                "input_max_users": "2",
                "input_libretro_device_p1": "5",
                "input_libretro_device_p2": "5",
                "video_fullscreen": "true",
                "video_windowed_fullscreen": "true",
                "video_smooth": "false",
                "video_vsync": "true",
                "video_driver": os.environ.get("MEGU_VIDEO", "gl"),
            }
        )

    # ---------- En otro hilo ----------
    def listen(self):
        for line in self.app.stdout:
            text = line.decode("utf-8", "replace").strip()
            if text.startswith(("GET_STATUS", "OK", "NO")):
                self.answers.put(text)
        code = self.app.wait()
        self.log.close()
        self.answers.put("")
        GLib.idle_add(self.ended, code)

    def work(self):
        while True:
            job, done = self.jobs.get()
            try:
                job()
                error = ""
            except Failed as why:
                error = str(why)
            except (OSError, ValueError):
                error = "El juego se ha cerrado"
            GLib.idle_add(done, error)

    def send(self, what):
        self.app.stdin.write(what.encode() + b"\n")
        self.app.stdin.flush()

    def ask(self, what, patience=1.5):
        while not self.answers.empty():
            self.answers.get()
        self.send(what)
        try:
            return self.answers.get(timeout=patience)
        except queue.Empty:
            return ""

    def paused(self):
        """Sí, no, o None si no contesta o aún no hay juego."""
        said = self.ask("GET_STATUS")
        return True if " PAUSED" in said else False if " PLAYING" in said else None

    def turn(self, on):
        """La orden de RetroArch solo alterna: se pregunta antes y se comprueba después."""
        for _ in range(4):
            now = self.paused()
            if now is on:
                self.count(not on)
                return
            if now is not None:
                self.send("PAUSE_TOGGLE")
            time.sleep(0.06)
        raise Failed("El juego sigue corriendo" if on else "El juego no contesta")

    def count(self, on):
        if on and not self.since:
            self.since = time.monotonic()
        elif not on and self.since:
            self.before, self.since = self.played(), 0.0

    def played(self):
        return self.before + (time.monotonic() - self.since if self.since else 0)

    def keep(self):
        """RetroArch no dice si guardó: se mira el archivo hasta que está entero."""

        def look():
            try:
                s = os.stat(self.state)
                return s.st_mtime_ns, s.st_size
            except FileNotFoundError:
                return None

        # Se guarda aparte el anterior: si falla a medias, no se pierde.
        spare = self.state + ".antes"
        before = look()
        if before:
            shutil.copyfile(self.state, spare)
        self.send("SAVE_STATE")
        last, end = None, time.monotonic() + 6
        while time.monotonic() < end:
            time.sleep(0.12)
            now = look()
            if now and now != before and now[1] > 0 and now == last:
                self.ask("SAVE_FILES")
                return
            last = now
        if before:
            os.replace(spare, self.state)
        raise Failed("No se pudo guardar. El juego sigue abierto.")

    # ---------- Lo que se puede pedir ----------
    def do(self, what, done=lambda _error: None):
        self.jobs.put((what, done))

    def wake(self, done):
        """Hasta que el juego contesta no está abierto."""

        def wait():
            end = time.monotonic() + 15
            while self.paused() is None:
                if self.app.poll() is not None or time.monotonic() > end:
                    raise Failed("El juego no llegó a abrirse")

        self.do(wait, done)

    def halt(self, done):
        """Lo detiene y dice cómo estaba: «seguía», nada si ya estaba en pausa, o por qué no se pudo."""
        was = []

        def stop():
            was.append(self.paused())
            self.turn(True)

        self.do(stop, lambda error: done(error or ("" if was[0] else "seguía")))

    def pause(self, done):
        self.do(lambda: self.turn(True), done)

    def resume(self, done):
        self.do(lambda: self.turn(False), done)

    def save(self, done):
        self.do(self.keep, done)

    def restart(self, done):
        """Reiniciado en pausa, RetroArch avanza ocho cuadros y vuelve a pausarse: antes se pone en marcha."""

        def again():
            self.turn(False)
            self.send("RESET")

        self.do(again, done)

    def leave(self, done):
        """Deja apuntado por dónde va, sin cambiar la partida que guardó quien juega."""
        auto, kept = self.state + ".auto", self.state + ".suya"

        def mark():
            if self.paused() is not False:
                raise Failed("El juego está en pausa")
            had = os.path.exists(self.state)
            if had:
                shutil.copy2(self.state, kept)
            try:
                self.keep()
                shutil.copyfile(self.state, auto)
            finally:
                if had:
                    os.replace(kept, self.state)
                elif os.path.exists(self.state):
                    os.unlink(self.state)

        self.do(mark, done)

    def rescue(self):
        """No se pudo volver a abrir: el punto en el que iba pasa a ser su partida."""
        auto = self.state + ".auto"
        if os.path.exists(auto):
            os.replace(auto, self.state)

    def close(self):
        """Primero por las buenas, para que escriba la tarjeta de memoria."""
        self.app.send_signal(signal.SIGTERM)

        def force():
            if self.app.poll() is None:
                self.app.kill()
            return False

        GLib.timeout_add(4000, force)


# Los juegos de Nintendo 64 recompilados para PC. Cada uno es su propio programa y viene en un AppImage:
# cómo se llama su archivo, el que hace con los datos del cartucho y el de sus ajustes.
PORTS = {
    "soh": ("Ship of Harkinian", r"soh", "oot.o2r", "shipofharkinian.json"),
    "2ship": ("2 Ship 2 Harkinian", r"2ship", "mm.o2r", "2ship2harkinian.json"),
    "battleship": ("BattleShip", r"battleship", "BattleShip.o2r", "BattleShip.cfg.json"),
    "ghostship": ("Ghostship", r"ghostship", "sm64.o2r", "ghostship.cfg.json"),
}
# Fallan al cerrarse por las buenas, y 2 Ship 2 Harkinian enseña un aviso que el mando no puede quitar.
# Los tres escriben la partida en el momento de guardar: se cortan sin más.
ROUGH = {"2ship", "battleship", "ghostship"}


class Port:
    """Uno de esos juegos. No tienen órdenes: se detienen congelando el programa y guardan ellos, dentro del juego.

    La primera vez se preparan: se abre el AppImage y se sacan los datos del cartucho, sin enseñar ventanas.
    """

    OFFERS = ()

    def __init__(self, name, rom, ports, home, compositor, ended, slow, pads=()):
        self.title, like, self.data, self.config = PORTS[name]
        self.name, self.rom, self.ports, self.home = name, rom, ports, home
        self.compositor, self.ended, self.slow = compositor, ended, slow
        found = [f for f in sorted(os.listdir(ports)) if re.search(like + r".*\.appimage$", f, re.I)] if os.path.isdir(ports) else []
        if not found:
            raise Failed(f"Falta {self.title} en la carpeta ports")
        self.image = os.path.join(ports, found[-1])
        self.pads = list(pads)
        self.app = None
        self.closing = False
        self.before, self.since = 0.0, 0.0

    # ---------- La primera vez ----------
    def run(self, command, **more):
        """Un paso de la preparación. Va en su propio grupo para poder cortarlo entero."""
        if self.closing:
            raise Failed("Se ha cancelado")
        self.app = subprocess.Popen(
            ["setpriv", "--pdeathsig", "KILL", *command], start_new_session=True,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **more,
        )  # fmt: skip
        return self.app

    def finish(self):
        """Termina lo que quede del paso."""
        app, self.app = self.app, None
        if app:
            try:
                os.killpg(app.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            app.wait()

    def step(self, command, ready, patience, **more):
        """Espera a que acabe, o a que esté lo que tenía que hacer."""
        app = self.run(command, **more)
        end = time.monotonic() + patience
        try:
            while app.poll() is None and time.monotonic() < end and not self.closing:
                if ready and ready():
                    return
                time.sleep(0.25)
            if not ready and app.returncode:
                raise Failed(f"No se pudo preparar {self.title}")
        finally:
            self.finish()

    def unpack(self):
        """El AppImage, abierto en una carpeta: así no hace falta FUSE ni abrirlo cada vez."""
        here = os.path.join(self.ports, "." + self.name)
        s = os.stat(self.image)
        self.stamp = f"{os.path.basename(self.image)} {s.st_size} {s.st_mtime_ns}"
        self.inside = os.path.join(here, "squashfs-root")
        if read(os.path.join(here, "version")) == self.stamp:
            return
        self.slow()
        fresh = here + ".nuevo"
        shutil.rmtree(fresh, ignore_errors=True)
        os.makedirs(fresh, mode=0o700)
        # Descargado no trae permiso para ejecutarse: se usa una copia y el suyo no se toca.
        image = os.path.join(fresh, "programa")
        shutil.copyfile(self.image, image)
        os.chmod(image, 0o700)
        self.step([image, "--appimage-extract"], None, 180, cwd=fresh)
        os.unlink(image)
        write(os.path.join(fresh, "version"), self.stamp)
        shutil.rmtree(here, ignore_errors=True)
        os.rename(fresh, here)

    def unseen(self, order, home, ready, patience):
        """Un paso con ventanas, en una pantalla que no se ve."""
        env = self.env(home) | {"WLR_BACKENDS": "headless", "LABWC_UPDATE_ACTIVATION_ENV": "0", "SDL_AUDIODRIVER": "dummy"}
        # Las bibliotecas de un juego son para él: con ellas labwc no arranca.
        libraries = env.pop("LD_LIBRARY_PATH", "")
        if libraries:
            order = shlex.join(["env", "LD_LIBRARY_PATH=" + libraries, *shlex.split(order)])
        self.step(["labwc", "-C", self.compositor, "-S", order], ready, patience, cwd=home, env=env)

    def jumps(self):
        """En Smash se salta con los botones C, que son el palito derecho. También con X y con Y, como en los siguientes.

        Se hace una vez: si después alguien los cambia en el juego, se quedan como los deje.
        """
        mark, file = os.path.join(self.home, ".botones"), os.path.join(self.home, self.config)
        if os.path.exists(mark):
            return

        def known(where):
            try:
                found = json.loads(read(where) or "{}")
                pads = found["CVars"]["gControllers"]
                return found if all(pads[f"Port{n}"]["HasConfig"] for n in range(1, 5)) else None
            except (ValueError, KeyError, TypeError):
                return None

        settings = known(file)
        if not settings:
            # Los de siempre los escribe el juego al abrirse por primera vez: se le deja hacerlo aparte.
            fresh = os.path.join(self.home, ".nuevo")
            shutil.rmtree(fresh, ignore_errors=True)
            os.makedirs(fresh, mode=0o700)
            os.symlink(os.path.join(self.home, self.data), os.path.join(fresh, self.data))
            share = os.path.join(self.inside, "usr/share/BattleShip")
            order = f"cd {shlex.quote(share)} && exec " + shlex.join(["setpriv", "--pdeathsig", "KILL", *self.command()])
            seen = []
            self.unseen(shlex.join(["sh", "-c", order]), fresh, lambda: seen.append(known(os.path.join(fresh, self.config))) or seen[-1], 20)
            shutil.rmtree(fresh, ignore_errors=True)
            settings = seen and seen[-1]
            if not settings:
                # Sin esto se juega igual.
                return
        pads = settings["CVars"]["gControllers"]
        for player in range(4):
            buttons = pads[f"Port{player + 1}"].setdefault("Buttons", {})
            for button in (2, 3):
                name = f"P{player}-B8-SDLB{button}"
                pads.setdefault("ButtonMappings", {})[name] = {
                    "Bitmask": 8, "ButtonMappingClass": "SDLButtonToButtonMapping", "SDLControllerButton": button,
                }  # fmt: skip
                if name not in buttons.get("8ButtonMappingIds", ""):
                    buttons["8ButtonMappingIds"] = buttons.get("8ButtonMappingIds", "") + name + ","
        write(file, json.dumps(settings, indent=4))
        write(mark, "X y Y saltan\n")

    def extract(self):
        """Los datos del cartucho. Los hace el propio programa, y valen mientras no cambie."""
        mark = os.path.join(self.home, ".version")
        if read(mark) == self.stamp and os.path.exists(os.path.join(self.home, self.data)):
            return
        self.slow()
        fresh = os.path.join(self.home, ".nuevo")
        shutil.rmtree(fresh, ignore_errors=True)
        os.makedirs(fresh, mode=0o700)
        if self.name == "ghostship":
            # Sin conectarse a nada tampoco esta vez.
            self.settle(fresh)
        made = os.path.join(fresh, self.data)
        if self.name == "battleship":
            share = os.path.join(self.inside, "usr/share/BattleShip")
            self.step(
                [os.path.join(self.inside, "usr/bin/torch"), "o2r", self.rom, "-s", share, "-d", fresh],
                None, 600, cwd=fresh, env=self.env(fresh),
            )  # fmt: skip
        else:
            # Lo hace con ventanas: se le da una pantalla que no se ve.
            open_ = [*self.command(), self.rom]
            if self.name == "ghostship":
                # Este busca el cartucho en su carpeta, y pregunta.
                os.symlink(self.rom, os.path.join(fresh, "cartucho.z64"))
                open_ = [sys.executable, "-I", os.path.join(os.path.dirname(os.path.abspath(__file__)), "contesta.py"), *self.command()]
            order = shlex.join(["setpriv", "--pdeathsig", "KILL", *open_])
            self.unseen(order, fresh, lambda: whole(made), 600)
        if not whole(made):
            raise Failed(f"No se pudo preparar {self.title}")
        os.replace(made, os.path.join(self.home, self.data))
        shutil.rmtree(fresh, ignore_errors=True)
        write(mark, self.stamp)

    # ---------- Abrirlo ----------
    def command(self):
        return [os.path.join(self.inside, "usr/bin/BattleShip" if self.name == "battleship" else "AppRun")]

    def env(self, home):
        env = os.environ | {"SHIP_HOME": home, "APPDIR": self.inside}
        # Por hidraw leería el mando aunque lo tenga la guía.
        env["SDL_JOYSTICK_HIDAPI"] = "0"
        if os.environ.get("MEGU_SOLO_MANDO"):
            env["SDL_GAMECONTROLLER_IGNORE_DEVICES_EXCEPT"] = "0x0000/0x0000"
        if self.name == "battleship":
            env["LD_LIBRARY_PATH"] = os.path.join(self.inside, "usr/lib")
            known = "\n".join(dict.fromkeys(filter(None, map(sdl, self.pads))))
            if known:
                env["SDL_GAMECONTROLLERCONFIG"] = known
        return env

    def settle(self, home):
        """A pantalla completa. Lo demás que se haya cambiado en sus ajustes se queda como esté."""
        file = os.path.join(home, self.config)
        try:
            settings = json.loads(read(file) or "{}")
        except ValueError:
            settings = {}
        before = json.dumps(settings)
        window = settings.setdefault("Window", {})
        window.setdefault("Fullscreen", {})["Enabled"] = True
        # Si un día no encuentran el sonido, se quedan mudos para siempre: que lo busquen cada vez.
        if window.get("AudioBackend") == "null":
            del window["AudioBackend"]
        if self.name == "ghostship":
            # Se conecta al abrir a un servidor de sus autores, para mods y juego en línea. Aquí no hace falta.
            settings.setdefault("CVars", {}).setdefault("gDeveloperTools", {}).setdefault("Satella", 0)
        if json.dumps(settings) != before:
            write(file, json.dumps(settings, indent=4))

    def open(self):
        os.makedirs(self.home, mode=0o700, exist_ok=True)
        self.unpack()
        self.extract()
        if self.name == "battleship":
            self.jumps()
        self.settle(self.home)
        if self.closing:
            raise Failed("Se ha cancelado")
        with open(os.path.join(self.home, "salida.log"), "w") as log:
            self.app = subprocess.Popen(
                # Si Shell se cae se corta de golpe: congelado no podría atender a otra cosa.
                ["setpriv", "--pdeathsig", "KILL", *self.command()], env=self.env(self.home),
                cwd=os.path.join(self.inside, "usr/share/BattleShip") if self.name == "battleship" else self.home,
                stdin=subprocess.DEVNULL, stdout=log, stderr=log,
            )  # fmt: skip
        # No avisa de que está listo: si a los dos segundos sigue en pie, lo está.
        try:
            self.app.wait(2)
        except subprocess.TimeoutExpired:
            self.since = time.monotonic()
            return
        raise Failed("El juego se cerró al abrirse")

    def wake(self, done):
        def work():
            try:
                self.open()
                error = ""
            except Failed as why:
                error = str(why)
            except (OSError, ValueError) as why:
                print("motor:", why, flush=True)
                error = f"No se pudo preparar {self.title}"
            GLib.idle_add(done, error)
            if not error:
                code = self.app.wait()
                GLib.idle_add(self.ended, code)

        # El hilo que lo abre es el que espera su final: «pdeathsig» mira al hilo, no al programa.
        threading.Thread(target=work, daemon=True).start()

    # ---------- Lo que se puede pedir ----------
    def played(self):
        return self.before + (time.monotonic() - self.since if self.since else 0)

    def signal(self, what):
        if self.app and self.app.poll() is None:
            self.app.send_signal(what)

    def halt(self, done):
        self.before, self.since = self.played(), 0.0
        self.signal(signal.SIGSTOP)
        GLib.idle_add(done, "seguía")

    def resume(self, done):
        self.since = time.monotonic()
        self.signal(signal.SIGCONT)
        GLib.idle_add(done, "")

    def close(self):
        self.closing = True
        if not self.since and not self.before:
            # No llegó a abrirse.
            GLib.idle_add(self.ended, 1)
            return
        if self.name not in ROUGH:
            self.signal(signal.SIGTERM)
        # Un momento en marcha basta para que acabe de escribir, si la guía lo detuvo a medias.
        self.signal(signal.SIGCONT)

        def force():
            self.signal(signal.SIGKILL)
            return False

        GLib.timeout_add(300 if self.name in ROUGH else 2000, force)


def read(file):
    try:
        with open(file, encoding="utf-8") as f:
            return f.read()
    except (FileNotFoundError, UnicodeDecodeError):
        return ""


def write(file, text):
    with open(file + ".tmp", "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(file + ".tmp", file)


def whole(file):
    """Los datos son un ZIP, y su índice es lo último que se escribe."""
    try:
        with zipfile.ZipFile(file) as z:
            return bool(z.namelist())
    except (OSError, zipfile.BadZipFile):
        return False

"""Los motores nativos. Todos se manejan igual: abrir, pausar, seguir, guardar, reiniciar y cerrar.

Cada juego nativo es otro programa. Aquí se le habla por su entrada estándar, nunca por red:
el puerto de órdenes de RetroArch escucha en todas las direcciones.
"""

import os
import queue
import shutil
import signal
import subprocess
import threading
import time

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

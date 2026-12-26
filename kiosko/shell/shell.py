#!/usr/bin/python3
"""Megu Shell: dibuja la guía y los avisos por encima de todo, y se queda con el mando mientras tanto.

Si este programa se cae, el kernel libera el mando y la ventana desaparece: lo de debajo sigue.
"""

import ctypes

# Tiene que cargarse antes que la biblioteca de Wayland, o la capa no funciona.
ctypes.CDLL("libgtk4-layer-shell.so.0")
import json
import os
import shlex
import signal
import sys
import time

import cairo
import evdev
import gi
from evdev import ecodes as e

gi.require_version("Gtk", "4.0")
gi.require_version("Gdk", "4.0")
gi.require_version("Gtk4LayerShell", "1.0")
gi.require_version("WebKit", "6.0")
from gi.repository import Gdk, Gio, GLib, Gtk, Gtk4LayerShell as Layer, WebKit

import motores

BASE = f"http://127.0.0.1:{os.environ.get('PORT', '4317')}"
SOCKET = os.environ.get("MEGU_SHELL") or os.path.join(
    os.environ["XDG_RUNTIME_DIR"], "megu", "shell.sock"
)
DATA = os.path.realpath(
    os.environ.get("MEGU_DATA") or os.path.join(os.path.dirname(os.path.realpath(__file__)), "../../data")
)
COMPOSITOR = os.path.join(os.path.dirname(os.path.realpath(__file__)), "../labwc")
# De los códigos de Linux al orden estándar de los navegadores.
ORDER = {
    e.BTN_SOUTH: 0, e.BTN_EAST: 1, e.BTN_NORTH: 2, e.BTN_WEST: 3,
    e.BTN_TL: 4, e.BTN_TR: 5, e.BTN_TL2: 6, e.BTN_TR2: 7,
    e.BTN_SELECT: 8, e.BTN_START: 9, e.BTN_THUMBL: 10, e.BTN_THUMBR: 11,
    e.BTN_MODE: 16,
}  # fmt: skip
GUIDE, SELECT, START = 16, 8, 9
SONY = 0x054C
# Las pruebas usan un mando simulado y no tocan el de verdad.
ONLY = os.environ.get("MEGU_SOLO_MANDO", "")


def say(*what):
    print("shell:", *what, flush=True)


class Pad:
    """Un mando: qué tiene pulsado ahora y si es solo de Shell."""

    def __init__(self, path):
        self.dev = evdev.InputDevice(path)
        self.path = path
        caps = self.dev.capabilities()
        if e.BTN_SOUTH not in caps.get(e.EV_KEY, []) or ONLY not in self.dev.name:
            self.dev.close()
            raise ValueError("no es un mando")
        self.span = {c: (i.min, i.max) for c, i in caps.get(e.EV_ABS, [])}
        self.order = dict(ORDER)
        if self.dev.info.vendor == SONY:
            self.order[e.BTN_NORTH], self.order[e.BTN_WEST] = 3, 2
        # Los gatillos cambian de eje según el controlador.
        self.pulls = (
            {e.ABS_BRAKE: 6, e.ABS_GAS: 7}
            if e.ABS_GAS in self.span
            else {e.ABS_Z: 6, e.ABS_RZ: 7}
            if e.ABS_RX in self.span
            else {}
        )
        self.held = {self.order[k] for k in self.dev.active_keys() if k in self.order}
        self.axis = {c: i.value for c, i in caps.get(e.EV_ABS, [])}
        self.mine = False
        self.watch = 0

    def part(self, code):
        """De -1 a 1, con 0 en el centro."""
        if code not in self.span:
            return 0.0
        low, high = self.span[code]
        return (2 * (self.axis[code] - low) / ((high - low) or 1)) - 1

    def buttons(self):
        now = set(self.held)
        for code, button in self.pulls.items():
            if self.part(code) > 0:
                now.add(button)
        x, y = self.axis.get(e.ABS_HAT0X, 0), self.axis.get(e.ABS_HAT0Y, 0)
        now |= {b for on, b in ((y < 0, 12), (y > 0, 13), (x < 0, 14), (x > 0, 15)) if on}
        return now

    def sticks(self):
        return [round(self.part(c), 2) for c in (e.ABS_X, e.ABS_Y)]

    def idle(self):
        """Nada pulsado: es el único momento en que se puede coger o soltar sin que se quede algo apretado."""
        return not self.buttons() and all(abs(v) < 0.5 for v in self.sticks())

    def take(self, on):
        if self.mine == on:
            return
        try:
            (self.dev.grab if on else self.dev.ungrab)()
            self.mine = on
        except OSError as error:
            say("no se pudo", "coger" if on else "soltar", self.dev.name, error)


def by_udev(pads):
    """udev los numera por orden de su ruta en /sys."""
    return sorted(pads, key=lambda p: os.path.realpath("/sys/class/input/" + os.path.basename(p.path)))


class Shell(Gtk.Application):
    def __init__(self):
        super().__init__(application_id="local.megu.shell", flags=Gio.ApplicationFlags.NON_UNIQUE)
        self.pads = {}
        self.open = False
        self.closing = False
        self.ringing = False
        self.holding = 0
        self.sending = 0
        self.fading = 0
        self.alive = 0.0
        # Lo que se ve es el anime, y no el arcade.
        self.anime = False
        self.app = None
        self.clients = []
        # El juego nativo abierto, y si lo ha detenido la guía o quien juega.
        self.game = None
        self.halted = False
        self.stuck = ""
        # Los puestos de sus mandos, y si se está abriendo otra vez para que entre uno nuevo.
        self.seats = None
        self.swapping = self.covered = None
        # Se ha llamado a la guía y aún no se ha dibujado.
        self.calling = 0
        self.opening = 0
        self.name = self.playing = ""

    # ---------- La ventana ----------
    def do_activate(self):
        self.listen()
        self.win = w = Gtk.Window(application=self, title="Megu Shell")
        Layer.init_for_window(w)
        if not Layer.is_layer_window(w):
            sys.exit("Este compositor no admite ventanas por encima de todo")
        Layer.set_namespace(w, "megu")
        Layer.set_layer(w, Layer.Layer.OVERLAY)
        for edge in (Layer.Edge.TOP, Layer.Edge.BOTTOM, Layer.Edge.LEFT, Layer.Edge.RIGHT):
            Layer.set_anchor(w, edge, True)
        Layer.set_exclusive_zone(w, -1)
        css = Gtk.CssProvider()
        css.load_from_string("window, webview { background: transparent; }")
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css, 800)

        content = WebKit.UserContentManager()
        content.register_script_message_handler("megu", None)
        content.connect("script-message-received::megu", self.heard)
        self.web = web = WebKit.WebView(
            user_content_manager=content,
            network_session=WebKit.NetworkSession.new_ephemeral(),
            website_policies=WebKit.WebsitePolicies(autoplay=WebKit.AutoplayPolicy.ALLOW),
        )
        clear = Gdk.RGBA()
        clear.parse("rgba(0,0,0,0)")
        web.set_background_color(clear)
        web.get_settings().set_enable_write_console_messages_to_stdout(True)
        web.connect("context-menu", lambda *_: True)
        web.connect("load-failed", self.again)
        # Sin página no se puede cerrar la guía: se sale, y quien vigila abre otro Shell.
        web.connect("web-process-terminated", lambda *_: self.die("la página de la guía se cerró"))
        w.set_child(web)
        web.load_uri(BASE + "/encima.html")

        self.find()
        self.folder = Gio.File.new_for_path("/dev/input").monitor_directory(0, None)
        # El permiso llega un poco después que el archivo.
        self.folder.connect("changed", lambda *_: GLib.timeout_add(400, self.find))
        GLib.timeout_add(1000, self.check)
        for s in (signal.SIGTERM, signal.SIGINT):
            GLib.unix_signal_add(0, s, self.quit)
        self.hold()

    def again(self, *_):
        GLib.timeout_add(700, lambda: self.web.load_uri(BASE + "/encima.html"))
        return True

    def die(self, why):
        say(why)
        os._exit(1)

    def check(self):
        if self.open and time.monotonic() - self.alive > 5:
            self.die("la guía no responde")
        return True

    def show(self, whole):
        """Entera, la guía recibe todo. Si es solo un aviso, los toques y las teclas la atraviesan."""
        if self.fading:
            GLib.source_remove(self.fading)
            self.fading = 0
        Layer.set_keyboard_mode(
            self.win, Layer.KeyboardMode.EXCLUSIVE if whole else Layer.KeyboardMode.NONE
        )
        self.win.present()
        self.win.get_surface().set_input_region(
            None if whole else cairo.Region(cairo.RectangleInt(0, 0, 0, 0))
        )
        if whole:
            self.web.grab_focus()
        else:
            self.fading = GLib.timeout_add(4600, self.fade)

    def fade(self):
        self.fading = 0
        if not self.open:
            self.win.set_visible(False)
        return False

    def js(self, code):
        self.web.evaluate_javascript(code, -1, None, None, None, None)

    def heard(self, _, value):
        what = json.loads(value.to_string())
        kind = what["type"]
        self.alive = time.monotonic()
        if kind == "abierta":
            if self.calling:
                GLib.source_remove(self.calling)
            self.open, self.closing, self.calling = True, False, 0
            self.tell()
            self.show(True)
            self.settle()
        elif kind == "cerrada":
            self.open, self.closing = False, True
            Layer.set_keyboard_mode(self.win, Layer.KeyboardMode.NONE)
            self.win.set_visible(False)
            self.settle()
        elif kind == "anime":
            self.anime = bool(what["on"])
        elif kind == "aviso" and not self.open:
            self.show(False)
        elif kind == "tapado":
            GLib.timeout_add(60, self.cover)
        elif kind == "motor" and self.game:
            self.engine(what)
        elif kind == "cerrar-app" and self.app:
            self.app.send_signal(signal.SIGTERM)
            self.js("window.guia()")
        elif kind == "lista":
            say("lista")
            if os.environ.get("MEGU_APP_PRUEBA") and not self.app:
                self.launch(shlex.split(os.environ["MEGU_APP_PRUEBA"]))

    # ---------- Los mandos ----------
    def find(self):
        for path in evdev.list_devices():
            if path in self.pads:
                continue
            try:
                pad = Pad(path)
            except (OSError, ValueError):
                continue
            self.pads[path] = pad
            if self.seats:
                self.seats.add(pad)
            pad.watch = GLib.unix_fd_add_full(
                0, pad.dev.fd, GLib.IOCondition.IN | GLib.IOCondition.HUP | GLib.IOCondition.ERR, self.read, pad
            )
            say("mando:", pad.dev.name)
            self.settle()
        return False

    def read(self, _fd, _why, pad):
        pressed = False
        try:
            for event in pad.dev.read():
                if event.type == e.EV_KEY and event.code in pad.order:
                    pressed |= event.value == 1
                    b = pad.order[event.code]
                    pad.held.add(b) if event.value else pad.held.discard(b)
                elif event.type == e.EV_ABS:
                    pad.axis[event.code] = event.value
                elif event.type == e.EV_SYN and event.code == e.SYN_DROPPED:
                    # Se perdieron avisos: se pregunta cómo está todo.
                    pad.held = {pad.order[k] for k in pad.dev.active_keys() if k in pad.order}
                    pad.axis = {c: i.value for c, i in pad.dev.capabilities()[e.EV_ABS]}
        except BlockingIOError:
            return True
        except OSError:
            say("mando fuera:", pad.dev.name)
            del self.pads[pad.path]
            if self.seats:
                self.seats.drop(pad)
            pad.watch = 0
            pad.dev.close()
            self.tell()
            self.settle()
            return False
        ring = any(GUIDE in p.held or {SELECT, START} <= p.held for p in self.pads.values())
        if ring and not self.ringing:
            if self.anime and not (self.game or self.app or self.open):
                # Mantenerla es otra cosa: hasta que se suelte no se sabe cuál de las dos era.
                self.holding = GLib.timeout_add(500, self.long)
            else:
                self.ring()
        elif self.holding and not ring:
            GLib.source_remove(self.holding)
            self.holding = 0
            self.ring()
        self.ringing = ring
        if pressed and not ring:
            self.seat(pad)
        self.settle()
        if self.open and not self.sending:
            self.sending = GLib.timeout_add(6, self.tell)
        return True

    def tell(self):
        """Lo que hay pulsado, a la guía. Cerrada no necesita saberlo."""
        self.sending = 0
        if self.open:
            all_ = [
                {"index": i, "buttons": sorted(p.buttons() - {GUIDE}), "axes": p.sticks() + [0, 0]}
                for i, p in enumerate(self.pads.values())
            ]
            self.js(f"window.mandos({json.dumps(all_)})")
        return False

    def settle(self):
        """Coge o suelta cada mando en cuanto no tiene nada pulsado."""
        for pad in self.pads.values():
            if pad.mine != self.open and pad.idle():
                pad.take(self.open)
        if self.closing and not any(p.mine for p in self.pads.values()):
            self.closing = False
            # Sigue solo lo que detuvo la guía, y cuando el mando ya es del juego.
            if self.game and self.halted:
                self.halted = False
                self.game.resume(lambda why: why and say(why))
            self.js("window.suelto?.()")

    # ---------- Programas nativos ----------
    def launch(self, command):
        env = Gio.SubprocessLauncher.new(Gio.SubprocessFlags.NONE)
        self.name = os.environ.get("MEGU_APP_NOMBRE", "Aplicación")
        self.app = env.spawnv(command)
        self.app.wait_async(None, self.ended)

    def ended(self, app, result):
        app.wait_finish(result)
        self.app = None
        say("la aplicación terminó")

    # ---------- Juegos nativos ----------
    def ring(self):
        if not self.game:
            self.js(f"window.guia?.({json.dumps(self.name) if self.app else ''})")
        elif self.open:
            self.js("window.guia?.()")
        elif not self.calling and not self.closing and not self.swapping and not self.opening:
            # Una segunda pulsación mientras se abre o se cierra no cuenta: creería que la pausa es de quien juega.
            game = self.game
            self.calling = GLib.timeout_add(3000, self.missed)

            def ready(was):
                if game is not self.game:
                    return
                self.halted, self.stuck = was == "seguía", was if was not in ("seguía", "") else ""
                texts = {"pausa": "Dejar en pausa", "guardar": "Guardar", "reiniciar": "Reiniciar"}
                # Solo lo que sabe hacer este motor.
                offers = [{"id": o, "texto": texts[o]} for o in game.OFFERS if o != "pausa" or self.halted]
                about = {
                    "titulo": self.name,
                    "minutos": int(game.played() / 60),
                    "acciones": offers,
                    "aviso": self.stuck,
                    "pausado": not self.halted and not self.stuck,
                }
                self.offers = {o["id"] for o in offers} | {"cerrar", "reanudar"}
                self.js(f"window.guia?.({json.dumps(self.name)}, {json.dumps(about)})")

            game.halt(ready)

    def long(self):
        """La guía sigue pulsada: la página pregunta qué hacer."""
        self.holding = 0
        # Un mando que se ha ido no la mantiene.
        if any(GUIDE in p.held or {SELECT, START} <= p.held for p in self.pads.values()):
            self.js("window.larga?.()")
        return False

    def missed(self):
        """La guía no ha llegado a abrirse: el juego no se queda detenido."""
        self.calling = 0
        if self.game and self.halted and not self.open:
            say("la guía no se abrió: el juego sigue")
            self.halted = False
            self.game.resume(lambda why: why and say(why))
        return False

    def engine(self, what):
        """Una acción de la guía. Solo las que se le han ofrecido, por su nombre."""
        game, n, name = self.game, int(what["n"]), what["id"]

        def done(error=""):
            self.js(f"window.hecho?.({n}, {json.dumps(error)})")

        if name not in getattr(self, "offers", ()):
            done("Eso ya no está disponible")
        elif name == "pausa":
            self.halted = False
            done()
        elif name == "reanudar":
            self.halted = True
            done()
        elif name == "guardar":
            game.save(done)
        elif name == "reiniciar":
            self.halted = False
            game.restart(done)
        elif name == "cerrar":
            self.leaving = done
            game.close()

    def start(self, what):
        """Lo pide el servidor. Se comprueba otra vez que el disco es de Megu."""
        n, name = int(what["n"]), what["id"]
        if self.game or self.app:
            return self.send({"type": "hecho", "n": n, "error": "Ya hay un juego abierto"})
        system, folder = name.split("/", 1)
        home = os.path.join(DATA, "roms", system)
        disc = os.path.realpath(os.path.join(DATA, what["disco"]))
        port = what.get("programa")
        known = port in motores.PORTS if system == "n64" else system in motores.SYSTEMS
        if not known or os.path.commonpath([os.path.realpath(home), disc]) != os.path.realpath(home):
            return self.send({"type": "hecho", "n": n, "error": "Ese juego no es de Megu"})
        saves = os.path.join(DATA, "roms", "partidas", system)
        # La primera vez tarda: el servidor y la página tienen que saberlo.
        slow = lambda: GLib.idle_add(lambda: self.send({"type": "espera", "n": n}))
        self.place = (
            system, disc, os.path.join(saves, folder),
            os.path.join(os.path.dirname(SOCKET), "motor"),
        )  # fmt: skip
        try:
            game = (
                motores.Port(port, disc, os.path.join(DATA, "ports"), os.path.join(saves, port), COMPOSITOR, self.over, slow, self.pads.values())
                if port
                else self.boot(what.get("nueva"))
            )
        except (motores.Failed, OSError) as why:
            say("no se abrió:", why)
            return self.send({"type": "hecho", "n": n, "error": str(why) if isinstance(why, motores.Failed) else "No se pudo abrir el juego"})
        self.game, self.name, self.halted = game, what["titulo"], False
        self.opening = n

        def ready(error):
            if self.opening != n:
                return
            self.opening = 0
            if not error:
                self.playing = name
                self.send({"type": "nativo", "id": name})
            self.send({"type": "hecho", "n": n, **({"error": error} if error else {})})
            if error:
                game.close()

        game.wake(ready)

    def boot(self, fresh, again=0.0):
        pads = list(self.pads.values())
        seats = motores.Seats(pads, by_udev(pads))
        game = motores.RetroArch(*self.place, seats.settings(), fresh, self.over, again)
        self.seats = seats
        return game

    def seat(self, pad):
        """Pulsa un mando que el juego no conoce: se abre otra vez, en el mismo punto, contando con él."""
        game = self.game
        if not game or self.open or self.calling or self.closing or self.opening or self.swapping:
            return
        # Los que no tienen puestos fijos ven solos el mando nuevo.
        if not self.seats or not self.seats.wants(pad):
            return
        self.swapping = pad

        def left(error):
            if game is not self.game:
                return
            if error:
                self.swapping = None
                return say("el mando espera:", error)
            self.news({"text": "Preparando el mando", "more": "El juego sigue donde estaba"}, True)
            # Se cierra cuando el fondo ya se ve; si la página no contesta, igual.
            self.covered = lambda: game is self.game and self.swapping and game.close()
            GLib.timeout_add(1500, self.cover)

        game.leave(left)

    def cover(self):
        ready, self.covered = self.covered, None
        if ready:
            ready()
        return False

    def news(self, pad, hide=False):
        self.js(f"window.mando?.({json.dumps(pad)}, {json.dumps(hide)})")

    def reopen(self):
        """El juego se cerró para que entre un mando. Megu no se entera: sigue habiendo un juego delante."""
        old, pad = self.game, self.swapping
        try:
            self.game = game = self.boot(False, max(old.played(), 0.001))
        except (motores.Failed, OSError) as why:
            say("no volvió:", why)
            return False

        def ready(error):
            if game is not self.game:
                return
            if error:
                return game.close()
            self.swapping, game.second = None, False
            pads = list(self.pads.values())
            here = pad in pads
            self.news({"text": "Mando listo", "player": pads.index(pad)} if here else {"text": "Mando desconectado", "gone": True})

        game.wake(ready)
        return True

    def over(self, code):
        """Se ha cerrado, bien o mal: no queda rastro de él."""
        say("el juego terminó:", code)
        if self.swapping:
            old = self.game
            # Si cae otra vez mientras se abre, no se insiste.
            if not getattr(old, "second", False) and self.reopen():
                self.game.second = True
                return False
            old.rescue()
            self.swapping = None
            self.news({"text": "El juego se cerró", "more": "Tu partida está guardada", "gone": True})
        self.seats = None
        self.game, self.halted, self.offers, self.playing = None, False, set(), ""
        self.send({"type": "nativo", "id": None})
        if self.opening:
            self.send({"type": "hecho", "n": self.opening, "error": "El juego se cerró al abrirse"})
            self.opening = 0
        if leaving := getattr(self, "leaving", None):
            self.leaving = None
            leaving()
        self.js("window.adios?.()")
        return False

    # ---------- El servidor de Megu ----------
    def join(self, _service, connection, _source):
        """El servidor manda una orden por línea; las respuestas vuelven por el mismo sitio."""
        self.clients.append(connection)
        lines = Gio.DataInputStream.new(connection.get_input_stream())

        def heard(stream, result):
            try:
                line, _ = stream.read_line_finish_utf8(result)
            except GLib.Error:
                line = None
            if line is None:
                self.clients.remove(connection)
                return
            try:
                what = json.loads(line)
                if what["type"] == "abrir":
                    self.start(what)
            except (ValueError, KeyError, TypeError) as why:
                say("orden no válida:", repr(why))
            stream.read_line_async(0, None, heard)

        lines.read_line_async(0, None, heard)
        # Un servidor recién abierto no sabe que hay un juego delante.
        if self.playing:
            self.send({"type": "nativo", "id": self.playing})
        return True

    def send(self, what):
        for c in self.clients:
            try:
                c.get_output_stream().write_all((json.dumps(what) + "\n").encode(), None)
            except GLib.Error as why:
                say("el servidor no escucha:", why.message)

    def listen(self):
        """Un socket solo para este usuario. Mientras siga abierto, el servidor sabe que hay Shell."""
        os.makedirs(os.path.dirname(SOCKET), mode=0o700, exist_ok=True)
        if os.path.exists(SOCKET):
            os.unlink(SOCKET)
        old = os.umask(0o177)
        self.service = Gio.SocketService()
        self.service.add_address(
            Gio.UnixSocketAddress.new(SOCKET), Gio.SocketType.STREAM, Gio.SocketProtocol.DEFAULT, None
        )
        os.umask(old)
        self.service.connect("incoming", self.join)
        self.service.start()


if __name__ == "__main__":
    Shell().run()

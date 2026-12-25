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

BASE = f"http://127.0.0.1:{os.environ.get('PORT', '4317')}"
SOCKET = os.environ.get("MEGU_SHELL") or os.path.join(
    os.environ["XDG_RUNTIME_DIR"], "megu", "shell.sock"
)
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


class Shell(Gtk.Application):
    def __init__(self):
        super().__init__(application_id="local.megu.shell", flags=Gio.ApplicationFlags.NON_UNIQUE)
        self.pads = {}
        self.open = False
        self.closing = False
        self.ringing = False
        self.sending = 0
        self.fading = 0
        self.alive = 0.0
        self.app = None
        self.clients = []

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
        # Al reaparecer, la ventana trae su último dibujo: no se ve hasta que la página pinta otro.
        if not self.win.get_visible():
            self.web.set_opacity(0)
            self.js("window.pintar?.()")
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
            self.open, self.closing = True, False
            self.tell()
            self.show(True)
            self.settle()
        elif kind == "cerrada":
            self.open, self.closing = False, True
            Layer.set_keyboard_mode(self.win, Layer.KeyboardMode.NONE)
            self.win.set_visible(False)
            self.settle()
        elif kind == "pintada":
            self.web.set_opacity(1)
        elif kind == "aviso" and not self.open:
            self.show(False)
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
            pad.watch = GLib.unix_fd_add_full(
                0, pad.dev.fd, GLib.IOCondition.IN | GLib.IOCondition.HUP | GLib.IOCondition.ERR, self.read, pad
            )
            say("mando:", pad.dev.name)
            self.settle()
        return False

    def read(self, _fd, _why, pad):
        try:
            for event in pad.dev.read():
                if event.type == e.EV_KEY and event.code in pad.order:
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
            pad.watch = 0
            pad.dev.close()
            self.tell()
            self.settle()
            return False
        ring = any(GUIDE in p.held or {SELECT, START} <= p.held for p in self.pads.values())
        if ring and not self.ringing:
            self.js(f"window.guia?.({json.dumps(self.name) if self.app else ''})")
        self.ringing = ring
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

    # ---------- El servidor de Megu ----------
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
        self.service.connect("incoming", lambda _s, c, _o: self.clients.append(c) or True)
        self.service.start()


if __name__ == "__main__":
    Shell().run()

#!/usr/bin/python3
"""Una aplicación nativa cualquiera, para probar la guía encima: apunta todo lo que le llega."""

import os
import sys

import evdev
import gi

gi.require_version("Gtk", "4.0")
from gi.repository import GLib, Gtk

log = open(sys.argv[1], "a", buffering=1) if len(sys.argv) > 1 else sys.stdout


class App(Gtk.Application):
    def do_activate(self):
        w = Gtk.ApplicationWindow(application=self, title="Aplicación de prueba")
        self.text = Gtk.Label(label="Aplicación nativa\n\nPulsa algo: aquí sale lo que le llega")
        self.text.set_justify(Gtk.Justification.CENTER)
        css = Gtk.CssProvider()
        css.load_from_string("window { background: #14506b; } label { font-size: 34px; color: white; }")
        Gtk.StyleContext.add_provider_for_display(w.get_display(), css, 600)
        w.set_child(self.text)
        keys = Gtk.EventControllerKey()
        keys.connect("key-pressed", lambda _c, k, *_: self.got("tecla", k))
        w.add_controller(keys)
        click = Gtk.GestureClick()
        click.connect("pressed", lambda *_: self.got("clic", ""))
        w.add_controller(click)
        for path in evdev.list_devices():
            d = evdev.InputDevice(path)
            if evdev.ecodes.BTN_SOUTH in d.capabilities().get(evdev.ecodes.EV_KEY, []):
                GLib.unix_fd_add_full(0, d.fd, GLib.IOCondition.IN, self.read, d)
        w.fullscreen()
        w.present()

    def read(self, _fd, _why, d):
        for event in d.read():
            if event.type == evdev.ecodes.EV_KEY:
                self.got("mando", f"{event.code} {event.value}")
        return True

    def got(self, kind, what):
        print(kind, what, file=log)
        self.text.set_label(f"Aplicación nativa\n\nLlegó: {kind} {what}")


App(application_id="local.megu.prueba").run()

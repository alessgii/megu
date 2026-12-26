"""Abre Ghostship en una pantalla que no se ve y contesta que sí a lo que pregunta antes de sacar los datos.

Los demás programas aceptan el cartucho como argumento y no preguntan. Este pregunta dos veces y solo atiende al
ratón: se le da uno virtual de labwc (wlr-virtual-pointer-unstable-v1), que no existe fuera de esa pantalla.
Quien lo llama lo corta cuando los datos están.
"""
import os
import socket
import struct
import subprocess
import sys
import time

# Desde el centro de la pantalla sin monitor de wlroots: 1280 × 720. Son el «Yes» de cada pregunta, elegidos para
# que ninguno caiga en un «No»: el primero queda fuera de la segunda pregunta, y el segundo, entre los dos botones
# de la primera. Así da igual cuál esté puesta.
SCREEN = (1280, 720)
YES = ((-138, 26), (-109, 35))
POINTER = b"zwlr_virtual_pointer_manager_v1"
BTN_LEFT = 0x110
REGISTRY, SYNC, MANAGER, MOUSE = 2, 3, 4, 5


class Mouse:
    def __init__(self):
        self.wire = socket.socket(socket.AF_UNIX)
        self.wire.connect(os.path.join(os.environ["XDG_RUNTIME_DIR"], os.environ["WAYLAND_DISPLAY"]))
        # wl_display: pedir la lista de lo que hay, y un aviso de que ya está entera.
        self.send(1, 1, struct.pack("=I", REGISTRY))
        self.send(1, 0, struct.pack("=I", SYNC))
        name = self.find()
        if not name:
            raise OSError("labwc no ofrece un ratón virtual")
        text = POINTER + b"\0"
        text += b"\0" * (-len(text) % 4)
        self.send(REGISTRY, 0, struct.pack("=II", name, len(POINTER) + 1) + text + struct.pack("=II", 1, MANAGER))
        self.send(MANAGER, 0, struct.pack("=II", 0, MOUSE))

    def send(self, thing, order, body):
        self.wire.sendall(struct.pack("=II", thing, (8 + len(body)) << 16 | order) + body)

    def find(self):
        rest, name = b"", 0
        while part := self.wire.recv(65536):
            rest += part
            while len(rest) >= 8:
                thing, head = struct.unpack("=II", rest[:8])
                size = head >> 16
                if len(rest) < size:
                    break
                body, rest = rest[8:size], rest[size:]
                if thing == SYNC:
                    return name
                if thing == REGISTRY and head & 0xFFFF == 0:
                    n, length = struct.unpack("=II", body[:8])
                    if body[8 : 8 + length - 1] == POINTER:
                        name = n
        return name

    def click(self, x, y):
        def now():
            return int(time.monotonic() * 1000) & 0xFFFFFFFF

        # motion_absolute, button y frame.
        self.send(MOUSE, 1, struct.pack("=5I", now(), SCREEN[0] // 2 + x, SCREEN[1] // 2 + y, *SCREEN))
        self.send(MOUSE, 4, b"")
        for on in (1, 0):
            # Entre medias tiene que dibujar algún cuadro para enterarse.
            time.sleep(0.15)
            self.send(MOUSE, 2, struct.pack("=3I", now(), BTN_LEFT, on))
            self.send(MOUSE, 4, b"")


def main():
    mouse = Mouse()
    app = subprocess.Popen(["setpriv", "--pdeathsig", "KILL", *sys.argv[1:]])
    while True:
        for spot in YES:
            try:
                return app.wait(0.5)
            except subprocess.TimeoutExpired:
                mouse.click(*spot)


if __name__ == "__main__":
    sys.exit(main())

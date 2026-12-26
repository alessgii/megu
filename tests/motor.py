"""Prueba el motor de Shell contra un RetroArch de mentira, con las rarezas del 1.22.0."""

import json
import os
import sys
import time

FAKE = """#!/usr/bin/env python3
import signal, sys, os
signal.signal(signal.SIGTERM, lambda *_: os._exit(0))
conf = dict(l.strip().split(" = ") for l in open(sys.argv[2]))
folder = conf["savestate_directory"].strip('"')
name = os.path.splitext(os.path.basename(sys.argv[-1]))[0]
paused = False
for line in sys.stdin:
    what = line.strip()
    if what == "GET_STATUS":
        print("GET_STATUS " + ("PAUSED" if paused else "PLAYING") + " ps1," + name, flush=True)
    elif what == "PAUSE_TOGGLE":
        paused = not paused
    elif what == "SAVE_FILES":
        print("OK", flush=True)
    elif what == "SAVE_STATE" and not os.path.exists(folder + "/lleno"):
        open(folder + "/" + name + ".state", "w").write("nueva")
    elif what == "RESET":
        # En pausa no se queda en marcha.
        open(folder + "/reinicio", "w").write("en pausa" if paused else "en marcha")
"""

tmp = sys.argv[1]
os.environ["MEGU_RETROARCH"], os.environ["MEGU_NUCLEOS"] = tmp + "/retroarch", tmp
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../kiosko/shell"))
import motores  # noqa: E402
from gi.repository import GLib  # noqa: E402

with open(tmp + "/retroarch", "w") as f:
    f.write(FAKE)
os.chmod(tmp + "/retroarch", 0o755)
open(tmp + "/pcsx_rearmed_libretro.so", "w").close()
saves = tmp + "/partidas"
state = saves + "/Juego.state"


def wait(ask):
    loop, box = GLib.MainLoop(), []
    GLib.timeout_add(9000, loop.quit)
    ask(lambda *a: (box.append(a[0] if a else None), loop.quit()))
    loop.run()
    assert box, "no contestó"
    return box[0]


def game(fresh=False, again=0.0):
    end = []
    g = motores.RetroArch("ps1", tmp + "/Juego.cue", saves, tmp + "/run", {}, fresh, lambda c: end[0](c), again)
    assert not wait(g.wake)
    return g, end


g, end = game()
assert wait(g.halt) == "seguía" and g.paused()
# Ya estaba en pausa: la dejó quien juega.
assert wait(g.halt) == "" and g.paused()
was = g.played()
time.sleep(0.2)
assert g.played() == was, "la pausa no cuenta como tiempo jugado"
assert not wait(g.save) and open(state).read() == "nueva" and g.paused()
assert not wait(g.restart) and g.paused() is False
time.sleep(0.2)
assert open(saves + "/reinicio").read() == "en marcha"
# Sin sitio para guardar se dice, y no se pierde lo anterior.
open(state, "w").write("la de antes")
open(saves + "/lleno", "w").close()
assert wait(g.save).startswith("No se pudo guardar") and open(state).read() == "la de antes"
wait(lambda done: (end.append(done), g.close()))
# Al abrir se retoma, salvo que se pida empezar de nuevo.
g, end = game()
assert open(state + ".auto").read() == "la de antes"
wait(lambda done: (end.append(done), g.close()))
g, end = game(True)
assert not os.path.exists(state + ".auto") and os.path.exists(state)
wait(lambda done: (end.append(done), g.close()))

# Un mando nuevo: se apunta por dónde iba sin tocar la partida guardada, y se abre justo ahí.
os.unlink(saves + "/lleno")
g, end = game()
old = os.stat(state).st_mtime_ns
assert not wait(g.leave)
assert open(state).read() == "la de antes" and os.stat(state).st_mtime_ns == old
assert open(state + ".auto").read() == "nueva"
wait(lambda done: (end.append(done), g.close()))
g, end = game(again=90.0)
assert open(state + ".auto").read() == "nueva" and g.played() >= 90
# En pausa no se toca.
wait(g.pause)
assert wait(g.leave)
wait(lambda done: (end.append(done), g.close()))
# Sin partida guardada tampoco aparece una.
os.unlink(state)
g, end = game(True)
assert not wait(g.leave) and not os.path.exists(state) and os.path.exists(state + ".auto")
g.rescue()
assert open(state).read() == "nueva"
wait(lambda done: (end.append(done), g.close()))

# Los puestos, como los reparte RetroArch.
e = motores.e


class Dev:
    def __init__(self, *extra):
        self.keys = [e.BTN_SOUTH, e.BTN_EAST, *extra]

    def capabilities(self):
        return {e.EV_KEY: self.keys, e.EV_ABS: []}


class Pad:
    def __init__(self, *extra):
        self.dev, self.pulls, self.span = Dev(*extra), {}, {}
        self.order = {e.BTN_SOUTH: 0, e.BTN_EAST: 1}


one, twin, other, third = Pad(), Pad(), Pad(e.BTN_0), Pad()
s = motores.Seats([one], [one])
assert s.settings()["input_player2_joypad_index"] == 1
# Se apaga y vuelve: el mismo puesto.
s.drop(one)
s.add(one)
assert s.fits(one) and not s.wants(one)
# Uno igual entra solo; el tercero ya no cabe.
s.add(twin)
assert s.fits(twin)
s.add(third)
assert not s.fits(third) and not s.wants(third)
# Uno distinto necesita sus botones.
s.drop(twin)
s.add(other)
assert s.wants(other)
s = motores.Seats([one, other], [other, one])
assert s.settings()["input_player1_joypad_index"] == 1 and s.fits(one) and s.fits(other)
# Abierto sin ningún mando: el primero que llegue.
s = motores.Seats([], [])
assert s.settings() == {}
s.add(one)
assert s.wants(one)

# Los juegos recompilados, con un AppImage de mentira: se prepara una vez, se congela y se cierra.
IMAGE = """#!/bin/sh
echo abierto >> "%s/veces"
mkdir -p squashfs-root/usr/bin squashfs-root/usr/share/BattleShip
cat > squashfs-root/usr/bin/torch <<'FIN'
#!/usr/bin/env python3
import sys, zipfile
with zipfile.ZipFile(sys.argv[sys.argv.index("-d") + 1] + "/BattleShip.o2r", "w") as z:
    z.writestr("datos", open(sys.argv[2]).read())
FIN
cat > squashfs-root/usr/bin/BattleShip <<'FIN'
#!/bin/sh
trap '' TERM
while :; do sleep 0.05; done
FIN
chmod +x squashfs-root/usr/bin/*
""" % tmp
ports, home = tmp + "/ports", tmp + "/smash"
os.mkdir(ports)
with open(tmp + "/smash.z64", "w") as f:
    f.write("cartucho")


def port():
    end, slow = [], []
    g = motores.Port("battleship", tmp + "/smash.z64", ports, home, tmp, lambda c: end[0](c), lambda: slow.append(1))
    return g, end, slow


try:
    port()
    raise AssertionError("falta el programa y no lo dice")
except motores.Failed as why:
    assert "BattleShip" in str(why)
with open(ports + "/BattleShip.AppImage", "w") as f:
    f.write(IMAGE)
# Los botones que Smash escribe al abrirse por primera vez.
BUTTONS = {f"Port{n}": {"HasConfig": 1, "Buttons": {"8ButtonMappingIds": "suyo,"}} for n in range(1, 5)}
os.makedirs(home)
with open(home + "/BattleShip.cfg.json", "w") as f:
    json.dump({"CVars": {"suyo": 1, "gControllers": BUTTONS}}, f)
g, end, slow = port()
assert not wait(g.wake) and slow
assert not os.access(ports + "/BattleShip.AppImage", os.X_OK), "el suyo no se toca"
assert '"Enabled": true' in open(home + "/BattleShip.cfg.json").read()


def doing():
    return open(f"/proc/{g.app.pid}/stat").read().rsplit(")", 1)[1].split()[0]


assert wait(g.halt) == "seguía"
time.sleep(0.1)
was = g.played()
time.sleep(0.2)
assert doing() == "T" and g.played() == was and was
assert not wait(g.resume)
time.sleep(0.1)
assert doing() != "T" and g.played() > was
# Detenido y sordo a la orden de cerrar, se cierra igual.
assert wait(g.halt) == "seguía"
wait(lambda done: (end.append(done), g.close()))
# La segunda vez ya está preparado, y sus ajustes se respetan.
with open(home + "/BattleShip.cfg.json", "w") as f:
    f.write('{"CVars": {"suyo": 1}, "Window": {"Fullscreen": {"Enabled": true}}}')
g, end, slow = port()
assert not wait(g.wake) and not slow
assert "suyo" in open(home + "/BattleShip.cfg.json").read()
assert open(tmp + "/veces").read().count("abierto") == 1
wait(lambda done: (end.append(done), g.close()))
# X y Y saltan en Smash; cambiados después en el juego, no se tocan.
file = home + "/BattleShip.cfg.json"
os.unlink(home + "/.botones")
with open(file, "w") as f:
    json.dump({"CVars": {"suyo": 1, "gControllers": BUTTONS}}, f)
g.jumps()
kept = json.loads(open(file).read())["CVars"]
assert kept["suyo"] == 1 and kept["gControllers"]["Port2"]["Buttons"]["8ButtonMappingIds"] == "suyo,P1-B8-SDLB2,P1-B8-SDLB3,"
assert kept["gControllers"]["ButtonMappings"]["P3-B8-SDLB3"]["SDLControllerButton"] == 3
with open(file, "w") as f:
    f.write("{}")
g.jumps()
assert open(file).read() == "{}"
# Ghostship no se conecta a nada, y un día sin sonido no lo deja mudo. Lo demás no se toca.
g.name, g.config = "ghostship", "ghostship.cfg.json"
with open(home + "/ghostship.cfg.json", "w") as f:
    f.write('{"CVars": {"suyo": 1}, "Window": {"AudioBackend": "null"}}')
g.settle(home)
kept = json.loads(open(home + "/ghostship.cfg.json").read())
assert kept == {"CVars": {"suyo": 1, "gDeveloperTools": {"Satella": 0}}, "Window": {"Fullscreen": {"Enabled": True}}}
was = os.stat(home + "/ghostship.cfg.json").st_mtime_ns
g.settle(home)
assert os.stat(home + "/ghostship.cfg.json").st_mtime_ns == was
# Un cartucho que no vale: lo dice.
os.unlink(home + "/BattleShip.o2r")
os.unlink(tmp + "/smash.z64")
g, end, slow = port()
assert wait(g.wake).startswith("No se pudo preparar")
wait(lambda done: (end.append(done), g.close()))

# Un SDL antiguo confunde los gatillos de este mando con el palito derecho. A los demás no se les toca.
from types import SimpleNamespace as New

keys = [*range(e.BTN_SOUTH, e.BTN_THUMBR + 1)]
order = {e.BTN_SOUTH: 0, e.BTN_EAST: 1, e.BTN_NORTH: 2, e.BTN_WEST: 3, e.BTN_MODE: 16}
hats = [e.ABS_HAT0X, e.ABS_HAT0Y]


def pad(*axes):
    caps = {e.EV_KEY: keys, e.EV_ABS: [(a, None) for a in (*axes, *hats)]}
    dev = New(capabilities=lambda: caps, info=New(bustype=3, vendor=0x3537, product=0x1022, version=0x110))
    return New(dev=dev, order=order)


line = motores.sdl(pad(e.ABS_X, e.ABS_Y, e.ABS_Z, e.ABS_RZ, e.ABS_GAS, e.ABS_BRAKE))
assert line.startswith("03000000373500002210000010010000,")
assert {"a:b0", "x:b3", "guide:b12", "rightx:a2", "righty:a3", "lefttrigger:a5", "righttrigger:a4"} <= set(line.split(","))
assert not motores.sdl(pad(e.ABS_X, e.ABS_Y, e.ABS_Z, e.ABS_RX, e.ABS_RY, e.ABS_RZ))
print("bien")

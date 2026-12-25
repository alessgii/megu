"""Prueba el motor de Shell contra un RetroArch de mentira, con las rarezas del 1.22.0."""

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


def game(fresh=False):
    end = []
    g = motores.RetroArch("ps1", tmp + "/Juego.cue", saves, tmp + "/run", {}, fresh, lambda c: end[0](c))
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
print("bien")

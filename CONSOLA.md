# Megu como consola

Mini PC con Fedora mínimo, Intel N5105 y TV por HDMI. Sustituye cualquier plan anterior con Cage, Gamescope o RHEL.

Estado: **plan escrito, sin código todavía.**

## Piezas

| Pieza          | Qué hace                                               | Con qué                                   |
| -------------- | ------------------------------------------------------ | ----------------------------------------- |
| **Megu**       | Anime, estante, portadas y temas                       | Lo que ya existe: Node, React y Chromium  |
| **Megu Shell** | Abre y controla juegos, lee el control y dibuja encima | Python, GTK 4, WebKitGTK, layer-shell     |
| **Motores**    | Web (el actual), RetroArch nativo y, al final, Dolphin | Un adaptador por motor con el mismo trato |

El navegador pide «abre `advance/juego.gba`» al servidor de Megu. El servidor comprueba que ese juego existe y se lo pide a Shell por un socket local (`$XDG_RUNTIME_DIR/megu/shell.sock`, permisos 0600). Nunca viajan rutas ni comandos desde el navegador.

Sin Shell, como en la laptop, Megu funciona igual que hoy.

## Lo que ya está hecho y se aprovecha

- Servidor en 127.0.0.1 que rechaza otros orígenes, con `PORT` y `MEGU_DATA` para usar otro puerto y otros datos.
- Identificador de cada juego (`consola/archivo`), validado en `consoles.ts`.
- Volumen del equipo con `wpctl` (`volume.ts`).
- Menú guía completo (`arcade/guide.tsx`) y sesión de juego con guardar, seguir y reiniciar (`arcade/session.ts`).
- Motor web para Super, Advance y Neo Geo, con partidas en `data/roms/partidas`.
- Vuelta al mismo juego del estante al cerrar.

No existe nada de kiosko, Shell ni motores nativos.

## Decisiones

1. **Una sola guía.** Shell carga en su ventana transparente el mismo componente que usa Megu, no una copia. La página de Megu sigue siendo la dueña de la partida y los ajustes; la guía los lee y los cambia por el canal local. En la laptop la guía sigue dentro de la página.
2. **RetroArch se controla por su entrada estándar, no por red.** Su puerto de órdenes escucha en todas las direcciones, no solo en 127.0.0.1, y eso rompe la regla. Queda apagado.
3. **El control se captura al soltar los botones, y se devuelve igual.** Si se captura con un botón pulsado, el juego no ve que se soltó y se le queda apretado. Entre medias, el juego ya está en pausa.
4. **Si Shell se cae, el control se libera solo.** Lo hace el kernel al cerrarse el programa. El juego no depende de Shell para seguir abierto.
5. **labwc es una sesión real en tty1**, con PAM y systemd. Así el usuario `megu` recibe permiso para el control y el sonido sin ser administrador.
6. **Apagar y reiniciar pasan por el servidor** con dos acciones fijas y una regla de polkit solo para el usuario `megu`.
7. **El control remoto web queda apagado en el kiosko**: escucha en la red local, fuera de la regla de 127.0.0.1.
8. **Los estados guardados no se migran entre motores.** Solo se estudia migrar la pila del cartucho (`.srm`), siempre sobre una copia.
9. **Snes9x y FBNeo no están en Fedora** (licencia no comercial). Si hacen falta, se bajan de libretro con versión y huella fijas, como ya se hace con los motores web.

## Comprobado

| Mecanismo              | Resultado                                                                                                                       | Dónde                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Paquetes en Fedora 45  | labwc 0.20.2, Chromium, RetroArch 1.22.0, PCSX-ReARMed, mGBA, Dolphin, gtk4-layer-shell 1.3.0, WebKitGTK, Node 24               | `dnf list`                                            |
| Órdenes de RetroArch   | Por red: sin dirección fija, o sea, todas. También por entrada estándar, con respuesta por la salida                            | `command.c`, `net_socket.c`, `input_driver.c` v1.22.0 |
| Qué responde RetroArch | Estado (en marcha o pausa), guardar pila con OK o NO, cargar estado. **Guardar estado no confirma**: hay que vigilar el archivo | `command.h`, `command.c`                              |
| Control exclusivo      | Solo lo recibe quien lo captura; se libera al cerrarse el programa                                                              | `input.c`, `evdev.c` del kernel                       |
| Chromium y el control  | Lo lee de los dispositivos de Linux, así que la captura también lo corta                                                        | `gamepad_device_linux.cc`                             |
| Control GameSir        | `xpad` ya reconoce la marca (3537)                                                                                              | `xpad.c`, `modinfo`                                   |
| Permiso del control    | udev lo da a quien tiene la sesión activa                                                                                       | `70-uaccess.rules`                                    |
| Capa de encima         | GNOME no admite layer-shell; labwc sí, también dentro de una ventana                                                            | README de gtk4-layer-shell, `labwc.1`                 |
| Fondo transparente     | WebKitGTK lo permite                                                                                                            | API instalada                                         |
| HEVC de 10 bits        | El driver de Intel lo decodifica en Jasper Lake, también en la variante libre                                                   | README de media-driver                                |
| HEVC en Chromium       | Activado en Linux si se compila con códecs propietarios, y Fedora usa el FFmpeg del sistema                                     | `media_options.gni`, spec de Fedora                   |
| Sonido sin clic        | `--autoplay-policy=no-user-gesture-required`                                                                                    | `media_switches.cc`                                   |
| tty2 para emergencias  | labwc atiende Ctrl+Alt+F2                                                                                                       | `keyboard.c`                                          |
| Apagar                 | logind lo permite a la sesión activa; con otras sesiones abiertas, también                                                      | política de `login1`                                  |

## Por probar en el mini PC

- Que Chromium use de verdad la decodificación por hardware con H.264 y HEVC de 10 bits. Su documentación no garantiza VA-API en Linux.
- Que el audio salga por HDMI al encender, y también si la TV se enciende después.
- Que el servidor, fuera de la sesión gráfica, pueda apagar solo con esa regla de polkit.
- Memoria, temperatura y cuadros por segundo. Lo medido en la laptop no cuenta.

## Fases

### 1. Kiosko

1. `kiosko/probar`: labwc en una ventana, otro puerto, copia de los datos y perfil de Chromium aparte. Apagar y reiniciar solo se simulan.
2. «Apagar» del estante pregunta: Megu anime, reiniciar o apagar. Solo aparece en modo kiosko; en la laptop queda como está.
3. `kiosko/instalar`, `estado` y `quitar`: usuario, paquetes, servicios, labwc, Chromium, sonido, vídeo, Bluetooth, xpad y arranque con la M. `quitar` no borra datos.
4. `kiosko/medir`: memoria, temperatura, cuadros por segundo y qué decodificador usa el vídeo.

Se para aquí hasta tener respuesta del mini PC.

### 2. Megu Shell

1. Servicio con el socket local y lectura del control.
2. Ventana de encima con la guía actual y avisos cortos.
3. Pruebas de fallo: cerrar Shell de golpe con la guía abierta, sobre anime, KOF 2003 y una app nativa.

Se para aquí hasta tener respuesta.

### 3. Motores

1. Contrato común (abrir, pausar, continuar, guardar, cargar, capturar, cerrar y estado) y el motor web adaptado a él.
2. RetroArch con PS1, sin menús y con un solo juego activo.
3. Comparación de Super, Advance y Neo Geo contra el motor web, medida en el N5105. Nativo solo donde mejore.
4. PS1 en el estante, si pasa la prueba.
5. Dolphin, opcional y al final.

Se para aquí hasta tener respuesta.

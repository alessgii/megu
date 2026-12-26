# Megu como consola

Mini PC con Fedora mínimo, Intel N5105 y TV por HDMI. Sustituye cualquier plan anterior con Cage, Gamescope o RHEL.

Estado: **las tres fases están escritas: kiosko, Megu Shell, y PS1 y cuatro juegos de Nintendo 64 en el estante. En la laptop se usa ya con un control real. Falta instalarlo y medirlo en el mini PC, que no se ha hecho nunca.**

Antes de instalar: el mini PC tiene RHEL. Hace falta poner Fedora mínimo (Fedora Everything, «Fedora Custom Operating System»). Eso borra su disco.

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
- Identificador de cada juego (`consola/archivo`), validado en `biblioteca-roms.ts`.
- Volumen del equipo con `wpctl` (`volume.ts`).
- Menú guía completo (`arcade/guide.tsx`) y sesión de juego con guardar, seguir y reiniciar (`arcade/session.ts`).
- Motor web para Super, Advance y Neo Geo, con partidas en `data/roms/partidas`.
- Vuelta al mismo juego del estante al cerrar.

Los motores nativos son RetroArch, para PS1, y un programa por juego en Nintendo 64.

## Decisiones

1. **Una sola guía.** Shell carga en su ventana transparente el mismo componente que usa Megu, no una copia. La página de Megu sigue siendo la dueña de la partida y los ajustes; la guía los lee y los cambia por el canal local. En la laptop la guía sigue dentro de la página.
2. **RetroArch se controla por su entrada estándar, no por red.** Su puerto de órdenes escucha en todas las direcciones, no solo en 127.0.0.1, y eso rompe la regla. Queda apagado.
3. **El control se captura al soltar los botones, y se devuelve igual.** Si se captura con un botón pulsado, el juego no ve que se soltó y se le queda apretado. Entre medias, el juego ya está en pausa.
4. **Si Shell se cae, el control se libera solo.** Lo hace el kernel al cerrarse el programa. El juego no depende de Shell para seguir abierto.
5. **labwc es una sesión real en tty1**, con PAM y systemd. Así el usuario `megu` recibe permiso para el control y el sonido sin ser administrador.
6. **Apagar y reiniciar pasan por el servidor** con dos acciones fijas y una regla de polkit solo para el usuario `megu`.
7. **El control remoto web escucha en toda la red**, en el puerto 8080. Es la única excepción a 127.0.0.1. No pide contraseña, y por él no se puede apagar el equipo.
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
- Que `xpad` atienda al GameSir también por Bluetooth: por cable lo reconoce, por Bluetooth depende del modo del control.
- Que el servidor, fuera de la sesión gráfica, pueda apagar solo con esa regla de polkit.
- Memoria, temperatura y cuadros por segundo. Lo medido en la laptop no cuenta.

- Wi-Fi, vincular un mando, montar un USB, cambiar la resolución y actualizar desde la TV: probado solo con programas simulados.

## Cómo queda el kiosko

- `megu-consola` (sistema) abre labwc en tty1 con la sesión del usuario `megu`. `megu-servidor`, `megu-navegador` y `megu-sonido` son servicios de ese usuario. Los cuatro se levantan solos.
- El programa vive en `/opt/megu`, de solo lectura para `megu`. Los datos, en `/home/megu/datos`, y el anime en `/home/megu/Vídeos/Megu`.
- Si la página calla unos 20 segundos, el navegador se cierra y se abre de nuevo (`/pulso`).
- Los ajustes del arcade, los recientes y las partidas a medias de los clásicos vivían solo en el navegador. Ahora también van a `data/navegador`. Los récords ya estaban en `data/`.
- **`xpad` no viene en un Fedora mínimo**: está en `kernel-modules-extra`, y el instalador lo pone.
- Las partidas de todas las consolas se copian una vez al día, si cambiaron, en `data/copias/partidas/<fecha>/`, y quedan las siete últimas. Está en el mismo disco: para guardarlas fuera, Perfil → **Guardar partidas**. Para recuperar una, con el juego cerrado, se copia su archivo a la misma ruta dentro de `data/roms/partidas/`. `empacar` lleva las partidas, pero no `data/copias`.
- `instalar` necesita internet, mejor por cable: el Wi-Fi puede no funcionar hasta que termine y se reinicie. Descarga hasta 2 GB y ocupa unos 4. Después, el Wi-Fi se conecta desde Configuración, o con `sudo nmcli --ask device wifi connect NOMBRE`. Con datos en el mini PC, repetirlo no lleva los juegos nuevos; actualizar desde la TV, sí. Los datos viajan en un solo archivo: si pasa de 4 GB, el USB no puede ser FAT32.
- **Configuración → Esta consola**: Wi-Fi, mandos Bluetooth, memoria USB, tamaño, imagen y temperatura. Son órdenes fijas del servidor (`ajustes-equipo.ts`) a `nmcli`, `bluetoothctl`, `udisksctl` y `systemctl`, permitidas en `49-megu.rules`. En `kiosko/probar` son de mentira.
- La pantalla sale a 1080p y un 25 % más grande. Lo elegido está en `datos/pantalla` y lo lee `sesion/navegador`; cambiarlo abre de nuevo el navegador.
- **Memoria USB**: guarda perfiles y partidas en `Megu/<fecha>/`. Al recuperar, lo de antes queda en `datos/copias/antes-usb` (las cinco últimas).
- **Actualizar desde la TV**: con el USB de `empacar`, Megu copia el programa y pide `megu-actualizar.service`, que corre como root desde `/usr/local/libexec`, fuera de lo que una versión nueva puede cambiar. Si en 90 segundos la página no responde, vuelve la versión de antes. Los juegos nuevos se agregan; los datos y partidas no se tocan. Si cambian los servicios o las herramientas de `kiosko/`, lo dice y hay que repetir `instalar`.
- `megu-shell` es otro servicio del usuario, junto al navegador.
- El volumen de una salida nueva es 0,064 en WirePlumber, el 40 % de la barra. Se sube al 80 %.
- Las fuentes que solo abre MPV no funcionan en el kiosko.

## Uso

| Dónde   | Orden                            | Qué hace                                                                                                                                                                                 |
| ------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Laptop  | `kiosko/probar`                  | La consola en una ventana, con una copia de los datos en `~/.cache/megu-prueba`. F11, pantalla completa; `--nueva` rehace la copia; `--app` abre una aplicación nativa debajo de la guía |
| Laptop  | `kiosko/empacar CARPETA`         | Junta programa y datos para llevarlos. `--con-anime` añade los episodios                                                                                                                 |
| Mini PC | `sudo bash instalar`             | Desde la carpeta `megu-consola`. Se puede repetir: actualiza el programa y respeta los datos                                                                                             |
| Mini PC | `sudo /opt/megu/kiosko/estado`   | Qué funciona y qué no                                                                                                                                                                    |
| Mini PC | `sudo /opt/megu/kiosko/medir 90` | Memoria, temperatura, cuadros y quién decodifica el vídeo                                                                                                                                |
| Mini PC | `sudo /opt/megu/kiosko/quitar`   | Vuelve a un Fedora normal sin borrar datos                                                                                                                                               |

`instalar` se niega a funcionar en un equipo con escritorio.

## Fase 1: probado y pendiente

Probado en la laptop, sin instalar nada:

- La pregunta de «Apagar» con mando simulado, teclado y ratón, en 1920×1200, 1366×768 y 390×844. Sin modo kiosko no aparece.
- El servidor solo acepta apagar y reiniciar, y rechaza a otras páginas.
- `probar` con labwc 0.20.2 y Chromium 159 reales, en una pantalla oculta: pantalla completa sin marcos, sonido permitido sin clic, H.264, HEVC de 10 bits y AAC aceptados. Los datos y el anime reales, montados de solo lectura.
- `empacar`, y que el paquete arranque solo, con los datos dentro.
- F11 pone y quita la pantalla completa de `probar`, en un escritorio GNOME oculto. wlroots no la pide nunca para su ventana: lo hace `kiosko/ventana.c`, que solo usa `probar`.
- El control se anuncia al enchufarlo. Chromium lo esconde hasta el primer botón (`gamepad_user_gesture.cc`), así que `gamepads.ts` mira la lista del kernel. Con la cruceta ya basta para empezar.
- Con la página rota a propósito, Megu vuelve solo a los 21 segundos, una sola vez. La elección de HDMI, con tarjetas simuladas.
- La sintaxis de los servicios y la regla de permisos.

Sin probar:

- `instalar`, `quitar` y `estado` no se han ejecutado nunca. Tampoco la M de Plymouth.
- El arranque completo y SELinux.
- HDMI, vídeo por hardware, el control por Bluetooth, memoria, temperatura y cuadros por segundo.

## Fase 2: cómo funciona, probado y pendiente

- `kiosko/shell/shell.py` lee los controles con evdev y tiene una ventana transparente en la capa de encima. Dentro carga `encima.html`: el mismo menú guía, no una copia.
- El botón guía llega a Shell, que avisa a la página. Ella pausa y contesta con lo que hay abierto. Lo que se elige vuelve por el mismo camino (`kiosko-shell.ts`), y guardar lo hace siempre la página, que tiene la partida.
- El control se captura y se suelta solo cuando no hay nada pulsado. Primero se suelta y después sigue el juego.
- Si no hay guía ni aviso, la ventana está oculta. Un aviso no recibe toques ni teclas.
- La guía dice qué hay en pantalla: título e imagen. Cada página abierta es una sesión y cuenta lo suyo; el servidor lo guarda aparte y lo borra al cerrarse. Shell solo ve la página que abre el kiosko, con `?pantalla=consola`; las demás usan su propia guía.
- Si esa página se cierra o no contesta, la guía lo dice y no enseña lo último que hubo. Una página no puede declarar un juego nativo: eso lo hace Shell.
- Si Shell se cae, o la guía deja de responder 5 segundos, sale: el control queda libre, la partida sigue y el servicio lo abre otra vez. Entretanto, la página usa su propia guía.
- Sobre el anime, la guía ofrece seguir o entrar al arcade. Sin Shell, como en la laptop, la pregunta es la de antes. En el anime la guía sale al soltar el botón: si se mantiene medio segundo, en su lugar la página pregunta si entrar al arcade, reiniciar o apagar.

Probado en la laptop, en una pantalla oculta y con un control simulado que imita la captura del kernel:

- Anime, KOF 2003 y una aplicación nativa. Con la guía abierta, a la aplicación no le llegó nada del control ni del teclado; al cerrarla, volvió a recibirlo.
- Shell cerrado de golpe con la guía abierta: KOF 2003 siguió a los 0,12 segundos y Shell volvió en unos 3.
- Guardar desde la guía, cambiar ajustes, y los avisos de volumen, control y siguiente episodio.
- Unos 200 MB de memoria en la laptop, que no cuenta para decidir.

Con el GameSir G7 Pro real, en `kiosko/probar`: navegar, abrir la guía y mantenerla pulsada en el anime.

Sin probar: dos controles a la vez, `megu-shell` como servicio, y memoria y fluidez en el N5105.

## Fase 3: RetroArch con PS1, probado y pendiente

- Cada carpeta de `data/roms/ps1` es un juego. Se abre el `.cue` que tenga todas sus pistas (también `.chd`, `.pbp` y `.m3u`), y la portada es la imagen más cuadrada. No se cambia ni se mueve nada de ahí.
- El navegador manda solo el nombre del juego a `/nativos/abrir`. `nativos.ts` busca el disco, se lo pide a Shell por el socket y Shell comprueba otra vez que está dentro de los datos.
- `kiosko/shell/motores.py` abre RetroArch con su propia configuración, sin menús, teclas ni red, y le habla por la entrada estándar. Los botones se calculan de cada control.
- La orden de pausa solo alterna: se pregunta el estado antes y se comprueba después. Guardar no confirma: se vigila el archivo y, si falla, vuelve el anterior.
- Reiniciado en pausa, RetroArch avanza ocho cuadros y vuelve a pausarse solo: se quita la pausa antes de reiniciar.
- Mientras la guía se abre o se cierra, otra pulsación no cuenta. Si en 3 segundos no llega a abrirse, el juego sigue.
- RetroArch solo lee los botones al abrir. Si un control se va y vuelve, recupera su puesto; otro igual entra como segundo sin más. Uno distinto, o el primero que llega, hace que al pulsar algo el juego se cierre y se abra en el mismo punto, sobre un fondo negro. La partida guardada no cambia.
- La partida guardada se retoma al abrir. Todo queda en `data/roms/partidas/ps1/<juego>/`, tarjeta de memoria incluida.
- Preguntarle el estado a RetroArch 1.22.0 lo cierra si no conoce la ficha del núcleo, y Fedora no la trae. Shell la escribe antes de abrir.
- Si RetroArch se cae, la guía vuelve a hablar de Megu. Si se cae Shell, el juego se cierra: se pierde lo que no se haya guardado.
- En el estante es **Megu Station**, debajo de Megu Neo. Al cerrar un juego se vuelve a él, y sale en «Recientes». En una computadora sin Shell se ve igual, pero al abrir dice que es cosa de la consola.
- Desde Megu no se agregan, cambian ni quitan juegos de PS1: sus carpetas son de quien las puso.
- Aún falta el motor web detrás del mismo contrato, y capturar.

Probado en la laptop, en una pantalla oculta: los cuatro juegos arrancan sin BIOS; pausar, seguir, guardar en pausa, reiniciar, cerrar y retomar con Crash; pasar de PS1 a KOF 2003; matar RetroArch y Shell; reiniciar el servidor con el juego abierto; apagar guardando antes; pulsar la guía dos veces seguidas. Unos 230 MB de memoria. RetroArch no abrió ningún puerto. Los botones calculados coinciden con los perfiles oficiales del control de Xbox 360 y del GameSir G7 Pro.

Sin probar: jugar con un control real y que no le lleguen los botones con la guía abierta; el sonido; dos jugadores; un control real conectado después de abrir el juego (con uno simulado, sí); cambiar de disco; memoria, temperatura y fluidez en el N5105.

Para probarlo: `kiosko/probar --ps1 "Crash Bandicoot (Europe)"`, con `retroarch` y `libretro-pcsx-rearmed` instalados.

## Megu 64, probado y pendiente

No es un emulador: cada juego es un programa propio, recompilado para PC. Megu reconoce el cartucho por el código de su cabecera y enseña solo los que tienen uno: Ocarina of Time (Ship of Harkinian), Majora's Mask (2 Ship 2 Harkinian), Super Smash Bros. (BattleShip) y Super Mario 64 (Ghostship), en sus versiones de Estados Unidos.

- Los cartuchos van en `data/roms/n64/`, en `.z64`, y los programas en `data/ports/`, tal como se descargan (`.appimage`). Una imagen junto al cartucho, con parte de su nombre, es su portada; si no, se busca como las demás.
- La primera vez Shell abre el AppImage en `data/ports/.<programa>/` y saca los datos del cartucho. Los dos Zelda lo hacen con ventanas, así que se les da un labwc sin pantalla. En la laptop: Smash 13 s, Ocarina 35 s, Majora cerca de un minuto. Se repite solo si cambia el programa.
- Ghostship pregunta dos veces antes de sacar los datos y no hay forma de evitarlo. `kiosko/shell/contesta.py` le da a esa pantalla invisible un ratón virtual y contesta que sí. Se conecta además a un servidor de sus autores, para mods y juego en línea: Shell lo apaga en sus ajustes.
- Cada juego guarda en `data/roms/partidas/n64/<programa>/`, con sus ajustes. No toca las partidas que haya en el escritorio.
- No aceptan órdenes. Con la guía abierta el programa queda congelado (`SIGSTOP`) y al cerrarla sigue. No se ofrece guardar, reiniciar ni dejar en pausa: se guarda dentro del juego, y la guía lo avisa antes de cerrar.
- Si Shell se cae, el juego se corta: congelado no podría cerrarse por las buenas. 2 Ship 2 Harkinian, BattleShip y Ghostship fallan al cerrarse por las buenas, y el primero enseña un aviso que solo quita el ratón: como escriben la partida al guardar, se cortan sin pedírselo.
- El mando lo leen ellos, sin pasar por hidraw para que la guía pueda quedárselo. El SDL de BattleShip es antiguo y toma el palito derecho de algunos (el GameSir G7 Pro) por los gatillos: Shell le dice los ejes al abrir. A uno así que llegue con Smash ya abierto no le vale; hay que abrirlo otra vez.
- En Smash, X y Y también saltan: se añade una vez a sus botones, para los cuatro jugadores.

Probado en la laptop, en una pantalla oculta: preparar los cuatro desde cero, abrir a pantalla completa, congelar, seguir, cerrar y volver al mismo cartucho. Entre 130 y 240 MB de memoria.

Con el GameSir real: los dos Zelda, un combate de Smash y los saltos con X y Y. Mario 64 se abrió, pero falta jugarlo a fondo.

Sin probar: el sonido (y si al congelar hace ruido), varios jugadores en Smash, y memoria, temperatura y fluidez en el N5105.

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
4. PS1 en el estante. Hecho.
5. Dolphin, opcional y al final.

Se para aquí hasta tener respuesta.

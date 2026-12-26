# Megu

Aplicación local para Fedora. Inicia con `./megu` o desde el menú de GNOME. El lanzador abre http://127.0.0.1:4317 y deja el servidor activo para las descargas. Para ejecutarlo en primer plano usa `npm start`. El servidor escucha exclusivamente en IPv4 local. Cualquier usuario de la misma máquina con acceso al puerto puede usarlo. Los perfiles separan preferencias y progreso, no conceden permisos.

## Instalación reproducible

Necesitas Node 24, npm, curl, FFmpeg con ffprobe y MPV. Desde el proyecto ejecuta `npm ci`, `node tools/refresh.ts`, `npm run build` y `./megu`. El segundo paso prepara el catálogo inicial y requiere internet. Puedes omitirlo si conservas data/. Después de cambiar el código, `./compilar` compila y reinicia el servidor. Para actualizar las fichas destacadas vuelve a ejecutarlo y reinicia el servidor. Si mueves el proyecto cambia Exec e Icon de megu.desktop. Las fuentes web se sirven localmente.

## Biblioteca

En Configuración escribe una subcarpeta absoluta de tu directorio personal o una unidad montada en /run/media, /media o /mnt. Guarda y pulsa **Escanear** ahí mismo o en Biblioteca. Evita seleccionar una carpeta general con vídeos personales. El escáner consulta en AniList los nombres desconocidos y puede asociar erróneamente títulos ambiguos. No mueve los originales. Usa nombres como Jigokuraku/Temporada 2/S02E03.mkv o Jigokuraku 2nd SeasonEpisode 3.mp4. Las temporadas se seleccionan entre entregas relacionadas de AniList. Se omiten los nombres ambiguos en lugar de elegir el primer resultado.

Los vídeos conservan su ubicación. Los archivos nuevos se guardan en Título [ALid]/Temporada N/SnEm.ext. El escáner admite MKV, WebM, AVI, MP4, M4V y MOV. El navegador intenta reproducir el original. Al elegir otra pista de audio se copia el vídeo y se genera una copia MP4 con audio AAC en data/audio. Esto requiere espacio adicional y puede tardar. Al pasar de 5 GB se borran las copias usadas hace más tiempo, nunca tus vídeos. MEGU_AUDIO_LIMIT cambia el límite en bytes. Los subtítulos de texto se convierten a WebVTT, sin los estilos de los `.ass`. Su tamaño y su fondo se eligen en Configuración, y en «Opciones de reproducción» se adelantan o atrasan medio segundo. Para formatos incompatibles o subtítulos gráficos usa MPV. Atajos del reproductor: espacio o K para pausa, flechas laterales para saltar diez segundos, arriba y abajo para el volumen, S para saltar el opening (o avanzar 85 segundos si no hay tiempos), N para el siguiente, M para silenciar, F para pantalla completa y Esc para volver. Los controles se ocultan a los tres segundos y reaparecen al mover el ratón, tocar o pulsar una tecla. La pista de audio, los subtítulos, la velocidad y MPV están en «Opciones de reproducción». Fuera del reproductor, las flechas mueven la selección por portadas y botones, Enter abre y Esc vuelve desde una ficha. Un capítulo cuenta como visto al llegar al 90 %. El botón Atrás del navegador cierra el reproductor y vuelve a la pantalla anterior.

## Reproducción en línea

En la ficha, elige JKAnime en **Proveedor** cuando haya coincidencia de catálogo. **Ver en línea** busca una fuente y empieza sin preguntar. Para seleccionar servidor y calidad usa **Elegir servidor**, en el menú «⋯» del episodio. La calidad automática de HLS sigue las variantes del manifiesto. «Original» indica que la fuente no informó de otra resolución. Si ya tienes el archivo, **Ver** y MPV usan la copia local. Se conserva la posición del mismo episodio entre el navegador, MPV y la biblioteca. La reproducción en línea no crea tareas ni guarda el vídeo en la biblioteca.

Para MP4 se admiten peticiones por rangos. Para HLS sin cifrar se usa el soporte del navegador o hls.js. El servidor sirve las listas y segmentos por rutas temporales de localhost. Los enlaces pueden caducar. Si esto ocurre, vuelve a abrir el episodio. Al elegir automáticamente, MEGU comprueba el principio del vídeo y, si una fuente falla, sigue con otro servidor desde el mismo punto. Los servidores marcados «solo MPV» entregan fragmentos que el navegador no reconoce. Los servidores que exigen credenciales, DRM, desafíos o pasos intermedios no están integrados.

## Maratón, cola y saltos

**Maratón**, en la ficha, reproduce seguido lo que te falta de la temporada, o la temporada entera si ya la viste. Usa los episodios descargados y continúa en línea con los demás. Los openings, endings y resúmenes se saltan solos y puedes volver a verlos con **Verlo**. La cola se guarda, se comparte con el control remoto y se edita desde «A continuación» en el reproductor.

Los tiempos de opening y ending vienen de los capítulos con nombre del propio archivo o, si no los tiene, de [AniSkip](https://api.aniskip.com). Solo se le envía el número del anime y el episodio. Se usan si la duración coincide y se guardan para poder usarlos sin conexión. Si nadie los ha publicado, no aparece el botón. En Configuración eliges botón, automático o nada.

## Sin conexión

MEGU detecta cuándo no hay internet y muestra «Sin conexión». Oculta o deshabilita lo que necesita red, propone solo lo descargado y deja las descargas en espera sin gastar intentos. Todo vuelve solo al recuperarla.

## Explorar, calendario y resumen

**Explorar** filtra el catálogo de AniList por género, año, estación, formato y estado. «Sorpréndeme» elige uno al azar con esos filtros. **Calendario** muestra los estrenos de la semana pasada y la próxima.

**Resumen**, en Perfil, reúne episodios, géneros, estudios y épocas, y guarda una imagen. El total se calcula con la duración de cada episodio. El tiempo medido solo incluye lo reproducido en MEGU, por eso lo importado o marcado a mano cuenta en «Todo» pero no en un mes o año.

## Protector de pantalla

A los 3 minutos sin actividad ni reproducción aparece la fecha y la hora sobre imágenes de lo que has visto, con alguna sugerencia. También aparece con un vídeo en pausa. La imagen y la posición del reloj cambian cada 20 segundos. Se quita moviendo el ratón, pulsando una tecla, tocando la pantalla o con cualquier orden del control remoto. El tiempo y el difuminado se cambian en Configuración.

## Megu Arcade

Cuatro juegos para el rato entre capítulos, sin conexión y con récords por perfil, y tres consolas para los que pongas tú. Los juegos: Snake (tres velocidades, con paredes o cruzando los bordes), Tetris (maratón o 40 líneas, con pieza guardada y sombra de caída, y un modo clásico con las reglas del de Game Boy según [Hard Drop Wiki](<https://harddrop.com/wiki/Tetris_(Game_Boy)>)), Buscaminas (tres niveles; la primera casilla siempre es segura y se buscan tableros que no obliguen a adivinar) y ajedrez.

El ajedrez se juega contra Stockfish, en ocho niveles o a medida (Elo de 1320 a 3190 y tiempo por jugada), o entre dos personas en la misma pantalla. Tiene pista, valoración, repaso de jugadas y copia en PGN. La partida se guarda sola en el perfil. En pausa, **Cambiar rival** deja elegir Stockfish o dos personas; en Opciones, **Tema** cambia la pantalla: Retro, Nogal o Planilla. Los Elo son los que declara el motor; en un equipo lento jugará algo peor.

Cada consola ocupa la pantalla entera con su propio decorado, letra y sonido: Megu Neo, Megu Station, Megu Advance, Megu Super y, abajo del todo, los **Clásicos de Megu**, donde izquierda y derecha cambian entre Tetris, Snake, Buscaminas y Ajedrez. Se abre por lo último a lo que jugaste. Arriba y abajo cambian de consola, con flechas, rueda, dedo, cruceta o palito; Enter o A la abren. Se ve cuál hay antes y cuál después. En las de cartucho y recreativa, izquierda y derecha recorren tus juegos por su portada, dando la vuelta sin fin, y cada una recuerda el último; LT y RT, o Re Pág y Av Pág, avanzan de cinco en cinco. A juega o sigue la partida, X abre las opciones del juego y de la consola, e Y agrega juegos. El primer mando que pulsa un botón es P1, y si se desconecta la partida se pausa. El botón guía, Select + Start a la vez o la tecla G preguntan desde Megu si entrar al arcade, y dentro abren el **menú guía**: seguir, guardar, reiniciar o cerrar el juego, sonido, ajustes y salir. Las flechas mueven, A elige o cambia un valor, y un volumen se agarra con A para ajustarlo a los lados; LB y RB (Q y E) cambian de sección. En Ajustes se elige el diseño del menú (Panel, Lomos, Cinta o Servicio) y la animación de arranque, o ninguna, que se puede ver antes. **Recientes** pasa de un juego a otro sin volver al estante: guarda el que se deja y retoma el otro donde estaba. En Sonido está también el volumen del equipo, si tiene `wpctl` o `pactl`. Una partida a medias de Tetris, Snake o Buscaminas espera en pausa a la vuelta; si el del mando no responde, se asigna en **Opciones › Controles**. Megu solo lee el mando con su ventana delante. Para salir se mantiene Esc o se pulsa **Apagar**. Al abrir uno, la cámara entra en la pantalla de su aparato y ahí se juega, a pantalla completa, con teclado, ratón, dedo o mando (A elige, B o Start pausa; en Tetris, B gira y pausa Start).

Esc abre la pausa: seguir, reiniciar, opciones y volver al estante. En las opciones de cada juego, **Marco** decide qué rodea la pantalla (Nada, Sutil o la Consola entera) y **Efectos** quita la rejilla, las líneas y el reflejo. **Modo ligero** cambia el vuelo de la cámara por un fundido y quita las demás animaciones; viene puesto en equipos de cuatro núcleos o menos.

### Consolas

| Aparato      | Juegos                                                     | Motor                                                                                        |
| ------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Megu Super   | Super Nintendo: `.sfc`, `.smc`                             | [Snes9x](https://github.com/snes9xgit/snes9x)                                                |
| Megu Station | PS1, una carpeta por juego en `data/roms/ps1/`             | RetroArch con PCSX-ReARMed, solo en la consola de la tele                                    |
| Megu 64      | Nintendo 64: Mario 64, los dos Zelda y Smash Bros., `.z64` | Ship of Harkinian, 2 Ship 2 Harkinian, BattleShip y Ghostship, solo en la consola de la tele |
| Megu Advance | Game Boy, Color y Advance: `.gb`, `.gbc`, `.gba`           | [mGBA](https://github.com/mgba-emu/mgba)                                                     |
| Megu Neo     | Neo Geo y otros arcades: `.zip`                            | [FinalBurn Neo](https://github.com/finalburnneo/FBNeo)                                       |

MEGU no trae juegos ni BIOS, ni ayuda a buscarlos: usa copias de lo que sea tuyo. Se ponen con **Agregar juego**, arrastrándolos al estante o copiándolos en la carpeta de su consola, dentro de `data/roms/`: `snes/`, `gba/` (también Game Boy y Color) o `neogeo/` (la BIOS y los juegos). Los de cartucho pueden ir en un ZIP. Lo que quede suelto en `data/roms/` se ordena solo.

Las portadas se buscan una vez en [libretro-thumbnails](https://github.com/libretro-thumbnails) y quedan en `data/caratulas/`, así que después se ven sin conexión. Solo se acepta la del mismo juego: si no la hay o quedan dudas, Megu dibuja una con el título y el estilo de su consola. La que se ponga a mano, en las opciones del juego, gana siempre y no se sobrescribe. El año sale de [libretro-database](https://github.com/libretro/libretro-database).

Al pausar se guarda la partida tal como está y el cartucho; al volver se sigue por ahí, o se elige **Jugar desde el principio** en sus opciones. Las partidas están en `data/roms/partidas/` y no entran en la copia de seguridad del perfil. Con teclado: flechas, X y Z (A y B), S y A (X e Y), Q y W (L y R), Enter y Mayús (Start y Select). El segundo mando que pulse un botón es el segundo jugador.

Neo Geo necesita `neogeo.zip` (la BIOS) y cada juego con el nombre y la versión que espera FBNeo. Para The King of Fighters: `kof94.zip`, `kof95.zip`, `kof96.zip`, `kof97.zip`, `kof98.zip`, `kof99.zip`, `kof2000.zip`, `kof2001.zip`, `kof2002.zip` y `kof2003.zip`. Si falta algo, la pantalla dice qué archivo es.

Los motores no van en el repositorio: la primera vez que se abre una consola se descargan de [retroarch-emscripten-build](https://github.com/arianrhodsandlot/retroarch-emscripten-build) (1 MB; el de Neo Geo, 10), se comprueba su huella y quedan en `data/cores/`. Después funcionan sin conexión. RetroArch es GPL-3.0 y mGBA, MPL-2.0; Snes9x y FinalBurn Neo solo permiten uso no comercial.

Los juegos se pausan al cambiar de ventana, al salir el protector de pantalla y al abrir un episodio desde el control remoto. Récords y partida entran en la copia de seguridad.

Piezas de terceros: [Stockfish.js](https://github.com/nmrugg/stockfish.js) 19 Lite (GPL-3.0, texto en `public/stockfish/Copying.txt`), [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause) y las piezas «cburnett» de Colin M. L. Burnett (GPL-2.0 o posterior), tomadas de [Lichess](https://github.com/lichess-org/lila). El código fuente del motor está en su repositorio.

## Descarga autorizada

Inicio muestra la temporada actual y los episodios que salen hoy según AniList, en la hora de tu equipo. Se actualiza al cambiar el día y cada seis horas. La hora es la de emisión: los proveedores pueden tardar más en publicar el episodio. El carrusel avanza cada ocho segundos, cambia en cada visita y omite lo que tengas en Terminado o Abandonado.

Al abrir una ficha se consultan las relaciones de AniList y el catálogo compatible. **Descargar disponibles** añade los episodios publicados que faltan. También puedes descargar un solo episodio desde su menú «⋯», donde están además MPV y marcar como visto. En AnimeAV1, «Publicado» indica que el episodio está en el catálogo. El trabajador resuelve la sección de descargas cuando le corresponde su turno. Si no hay un archivo compatible o el servidor deniega acceso, la tarea muestra el motivo. Usa esta opción únicamente para material que tengas permiso de descargar.

En JKAnime, **Descargar** consulta los enlaces de descarga que publique el episodio. **Descargar disponibles** usa como referencia el primer episodio pendiente. Escoge servidor y calidad y pulsa **Descargar temporada**. La cola vuelve a comprobar la selección en cada episodio, sin sustituirla si falta. Solo se aceptan descargas directas MP4 y enlaces públicos MEGA de la sección de descarga. Una fuente de reproducción no da permiso para descargarla.

Las demás fuentes admitidas son AnimeAV1 con enlaces explícitos a archivos directos o MEGA públicos, Internet Archive para Katsudou Shashin y Kumo to Tulip, y Wikimedia Commons para Namakura Gatana. Los repositorios públicos se comprueban por identificador y licencia. La disponibilidad puede cambiar. MEGA vuelve a comenzar el archivo tras una pausa para preservar la verificación de integridad. Si se agota la cuota de MEGA, la tarea queda en cola y se reintenta cuando MEGA indica que se renueva. El catálogo puede requerir internet aunque los vídeos locales y el progreso funcionan sin conexión.

La página **Descargas** separa lo que está en curso, lo que falló y lo completo, agrupado por serie. **Limpiar lista** solo quita las tareas terminadas. Los vídeos siguen en la biblioteca.

**Importación avanzada**, en el menú «⋯» de la temporada, permite pegar enlaces directos públicos HTTP(S), uno por episodio, o un arreglo JSON. Para seleccionar entre proveedores y calidades repite el número de episodio con diferentes variantes. Ejemplo de formato con una dirección ilustrativa.

```json
[
  {
    "episode": 1,
    "provider": "Archivo propio",
    "quality": 720,
    "audio": "ja",
    "sub": "es",
    "url": "https://example.org/1.webm"
  }
]
```

La calidad se expresa en líneas verticales. La preferencia por japonés y subtítulos en español depende de los datos declarados. Los enlaces simples quedan sin calidad ni idiomas declarados. Se descarga un archivo por episodio del manifiesto. En el modo manual se requiere una entrada por episodio. La importación manual no descarga listas HLS ni procesa inicios de sesión o páginas intermedias. Los enlaces firmados permanecen en la base local. HTTP 403 indica que el servidor rechazó el acceso, también en AnimeAV1. No se cambian credenciales o cabeceras para evitarlo. Cancela la tarea si necesitas proporcionar otro enlace. La recuperación depende del soporte de Range del servidor. Si devuelve 200 se vuelve a empezar. FFmpeg lee el archivo entero antes de publicarlo y decodifica los fotogramas clave y el audio. Detecta cortes y zonas dañadas, pero un daño mínimo entre fotogramas clave puede pasar. Sin un tamaño o checksum fiable no se pueden detectar todos los truncamientos.

## Recuperación y pruebas

En Perfil puedes crear, renombrar y borrar perfiles, y ver el historial por serie. **Guardar copia** descarga un JSON con el progreso y los metadatos asociados. Tras reinstalar, usa **Restaurar** con ese archivo, selecciona la misma carpeta y escanéala. **Guardar partidas** descarga en un `.tar.gz` lo guardado en los juegos de consola; se recupera descomprimiéndolo en `data/roms/partidas/`. Para mantener además imágenes, caché, configuración y tareas copia data/ con el servidor detenido. La versión 1 admite name, watch y flags opcional. La versión 2 añade prefs y un catálogo opcional. **Combinar** elige el registro más reciente por episodio y anime y adopta preferencias entrantes. **Solo añadir lo que falta** mantiene los datos en conflicto y las preferencias locales. **Sustituir** reemplaza los datos del perfil activo. En los tres casos el perfil conserva su nombre.

**Importar lista**, en Perfil, añade una lista exportada en XML de MyAnimeList o Legion Anime. Los títulos se buscan en AniList por su identificador de MyAnimeList. Solo rellena lo que falta y no cambia progreso, estados ni notas existentes. Los episodios de las series terminadas se pueden marcar como vistos. En Configuración, **Bajar solos los episodios nuevos** pone en la cola los de las series en emisión que se están viendo, de noche o en cuanto salen, mientras queden 5 GB libres; viene apagado. **Episodios ya vistos** enseña lo que se puede borrar y pregunta antes: no ofrece lo visto en las últimas 24 horas ni lo que otro perfil está viendo. MEGU guarda además una copia diaria de cada perfil en data/copias y conserva las siete últimas. Antes de importar se guarda una copia del perfil en data/antes-importar-*.json.

Para ejecutar las pruebas desde un clon limpio, instala las dependencias con `npm ci`, compila con `npm run build` y ejecuta `npm test`. La batería usa Chromium de Playwright, servidores en loopback, vídeos generados con FFmpeg y un catálogo de prueba versionado en `tests/fixtures/catalog.json`. Las consultas de AniList y MEGA se simulan. Instala Chromium con `npx playwright install chromium` si falta. `node tools/preview.mjs` captura las vistas de escritorio y móvil con el servidor iniciado.

Para repetir la auditoría en vivo ejecuta `node tools/audit.ts` tras compilar. Utiliza SQLite y almacenamiento aislados, descarga el corto de dominio público Katsudou Shashin y verifica el catálogo de cuatro franquicias. En MEGA comprueba atributos sin transferir el vídeo. Las pruebas dependen de la disponibilidad y de los catálogos observados en diciembre de 2026.

El recorrido de `streaming.test.ts`, incluido en `npm test`, usa un catálogo JKAnime de prueba en un proceso aislado. Sirve vídeo creado con FFmpeg por HTTP, reproduce MP4 y HLS en Chromium y MPV, comprueba el manejo de HTTP 403 y verifica los archivos de una temporada tras reiniciar el servidor. La auditoría en vivo de Internet Archive comprueba también el streaming antes de descargar.

## Mando

El mando maneja también el anime. La cruceta o el palito mueven la selección, **A** abre, **B** vuelve y **LB** y **RB** cambian de sección. En un episodio, **A** pausa, izquierda y derecha saltan 10 segundos, arriba y abajo cambian el volumen, **X** salta el opening, **Y** pasa al siguiente, **Start** abre audio, subtítulos y velocidad, y **B** sale. El botón guía pregunta si entrar al arcade. En la consola, mantenerlo medio segundo (o la tecla G) ofrece entrar al arcade, reiniciar o apagar. Al abrir un campo con **A** sale un teclado en pantalla: **X** borra, **Y** pone un espacio, **LB** cambia a mayúsculas, **RB** a símbolos y **Start** termina.

## Control remoto experimental

En la computadora conectada a la TV, inicia MEGU con `MEGU_REMOTE_HOST=192.168.0.130 npm start`, usando la IP local de esa computadora. Para el lanzador habitual, escribe esa IP en `data/remote-host` y reinicia MEGU. El control remoto usa el puerto 8080 por defecto y MEGU conserva su dirección local habitual. Si esa IP ya no existe, MEGU usa la de la red local a la que esté conectada la computadora y lo comprueba cada 15 segundos, así que puedes cambiar de red sin tocar nada. El control no pide contraseña: cualquiera en la misma red puede usarlo. Para desactivarlo, borra `data/remote-host` y reinicia MEGU.

Abre MEGU en la TV y pulsa **Control remoto** para ver el código QR y la dirección. Desde el celular, escanéalo o abre esa dirección y elige una serie y un capítulo. Cualquier dispositivo que pueda acceder al puerto 8080 puede enviar órdenes. Funciona por HTTP y no permite descargar ni borrar.

Para reproducir en el celular, entra en **Biblioteca**, elige una serie y pulsa **Ver aquí** junto a un episodio descargado. La reproducción guarda y retoma la posición del perfil activo. El archivo debe usar un formato compatible con el navegador del celular. Usa el control remoto en una red de confianza, ya que los dispositivos con acceso al mando también pueden reproducir episodios descargados.

**Explorar** busca títulos en AniList y conserva las coincidencias de la biblioteca local si la consulta falla. Los resultados en línea requieren una fuente compatible al reproducir. En el reproductor, **Siguiente** toma el primer capítulo de la cola y la pantalla también avanza al terminar un vídeo. La cola se comparte entre los mandos conectados y se conserva al reiniciar. El control también inicia un maratón, salta openings, silencia, ajusta el volumen y programa un temporizador para dormir.

## Megu como consola

`kiosko/` convierte un mini PC con Fedora mínimo en una consola que enciende directo en Megu. `kiosko/probar` la abre en una ventana, con una copia de los datos. Ahí el menú guía lo dibuja Megu Shell por encima de todo. Está explicado en [CONSOLA.md](docs/CONSOLA.md).

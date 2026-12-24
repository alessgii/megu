# Megu

Aplicación local para Fedora. Inicia con `./megu` o desde el menú de GNOME. El lanzador abre http://127.0.0.1:4317 y deja el servidor activo para las descargas. Para ejecutarlo en primer plano usa `npm start`. El servidor escucha exclusivamente en IPv4 local. Cualquier usuario de la misma máquina con acceso al puerto puede usarlo. Los perfiles separan preferencias y progreso, no conceden permisos.

## Instalación reproducible

Necesitas Node 24, npm, curl, FFmpeg con ffprobe y MPV. Desde el proyecto ejecuta `npm ci`, `node refresh.ts`, `npm run build` y `./megu`. El segundo paso prepara el catálogo inicial y requiere internet. Puedes omitirlo si conservas data/. Para actualizar las fichas destacadas vuelve a ejecutarlo y reinicia el servidor. Si mueves el proyecto cambia Exec e Icon de megu.desktop. Las fuentes web se sirven localmente.

## Biblioteca

En Configuración escribe una subcarpeta absoluta de tu directorio personal o una unidad montada en /run/media, /media o /mnt. Guarda y pulsa **Escanear** ahí mismo o en Biblioteca. Evita seleccionar una carpeta general con vídeos personales. El escáner consulta en AniList los nombres desconocidos y puede asociar erróneamente títulos ambiguos. No mueve los originales. Usa nombres como Jigokuraku/Temporada 2/S02E03.mkv o Jigokuraku 2nd SeasonEpisode 3.mp4. Las temporadas se seleccionan entre entregas relacionadas de AniList. Se omiten los nombres ambiguos en lugar de elegir el primer resultado.

Los vídeos conservan su ubicación. Los archivos nuevos se guardan en Título [ALid]/Temporada N/SnEm.ext. El escáner admite MKV, WebM, AVI, MP4, M4V y MOV. El navegador intenta reproducir el original. Al elegir otra pista de audio se copia el vídeo y se genera una copia MP4 con audio AAC en data/audio. Esto requiere espacio adicional y puede tardar. Al pasar de 5 GB se borran las copias usadas hace más tiempo, nunca tus vídeos. MEGU_AUDIO_LIMIT cambia el límite en bytes. Los subtítulos de texto se convierten a WebVTT. Para formatos incompatibles o subtítulos gráficos usa MPV. Atajos del reproductor integrado con el foco fuera de los selectores — espacio para pausa, flechas para saltar diez segundos, F para pantalla completa y Esc para volver. La barra superior se oculta a los tres segundos y reaparece al mover el ratón, tocar o pulsar una tecla. La pista de audio y MPV están en su menú «⋯». Fuera del reproductor, las flechas mueven la selección por portadas y botones, Enter abre y Esc vuelve desde una ficha. Un capítulo cuenta como visto al llegar al 90 %. El botón Atrás del navegador cierra el reproductor y vuelve a la pantalla anterior.

## Reproducción en línea

En la ficha, elige JKAnime en **Proveedor** cuando haya coincidencia de catálogo. **Ver en línea** permite seleccionar servidor y calidad. La calidad automática de HLS sigue las variantes del manifiesto. «Original» indica que la fuente no informó de otra resolución. Si ya tienes el archivo, **Ver** y MPV usan la copia local. Se conserva la posición del mismo episodio entre el navegador, MPV y la biblioteca. La reproducción en línea no crea tareas ni guarda el vídeo en la biblioteca.

Para MP4 se admiten peticiones por rangos. Para HLS sin cifrar se usa el soporte del navegador o hls.js. El servidor sirve las listas y segmentos por rutas temporales de localhost. Los enlaces pueden caducar. Si esto ocurre, vuelve a abrir el episodio. Los servidores que exigen credenciales, DRM, desafíos o pasos intermedios no están integrados.

## Descarga autorizada

Inicio muestra la temporada actual y los episodios que salen hoy según AniList, en la hora de tu equipo. Se actualiza al cambiar el día y cada seis horas. La hora es la de emisión: los proveedores pueden tardar más en publicar el episodio. El carrusel avanza cada ocho segundos, cambia en cada visita y omite lo que tengas en Terminado o Abandonado.

Al abrir una ficha se consultan las relaciones de AniList y el catálogo compatible. **Descargar disponibles** añade los episodios publicados que faltan. También puedes descargar un solo episodio desde su menú «⋯», donde están además MPV y marcar como visto. En AnimeAV1, «Publicado» indica que el episodio está en el catálogo. El trabajador resuelve la sección de descargas cuando le corresponde su turno. Si no hay un archivo compatible o el servidor deniega acceso, la tarea muestra el motivo. Usa esta opción únicamente para material que tengas permiso de descargar.

En JKAnime, **Descargar** consulta los enlaces de descarga que publique el episodio. **Descargar disponibles** usa como referencia el primer episodio pendiente. Escoge servidor y calidad y pulsa **Descargar temporada**. La cola vuelve a comprobar la selección en cada episodio, sin sustituirla si falta. Solo se aceptan descargas directas MP4 y enlaces públicos MEGA de la sección de descarga. Una fuente de reproducción no da permiso para descargarla.

Las demás fuentes admitidas son AnimeAV1 con enlaces explícitos a archivos directos o MEGA públicos, Internet Archive para Katsudou Shashin y Kumo to Tulip, y Wikimedia Commons para Namakura Gatana. Los repositorios públicos se comprueban por identificador y licencia. La disponibilidad puede cambiar. MEGA vuelve a comenzar el archivo tras una pausa para preservar la verificación de integridad. Si se agota la cuota de MEGA, la tarea queda en cola y se reintenta cuando MEGA indica que se renueva. El catálogo puede requerir internet aunque los vídeos locales y el progreso funcionan sin conexión.

La página **Descargas** separa lo que está en curso, lo que falló y lo completo, agrupado por serie. **Limpiar lista** solo quita las tareas terminadas. Los vídeos siguen en la biblioteca.

**Importación avanzada**, en el menú «⋯» de la temporada, permite pegar enlaces directos públicos HTTP(S), uno por episodio, o un arreglo JSON. Para seleccionar entre proveedores y calidades repite el número de episodio con diferentes variantes. Ejemplo de formato con una dirección ilustrativa.

```json
[{"episode":1,"provider":"Archivo propio","quality":720,"audio":"ja","sub":"es","url":"https://example.org/1.webm"}]
```

La calidad se expresa en líneas verticales. La preferencia por japonés y subtítulos en español depende de los datos declarados. Los enlaces simples quedan sin calidad ni idiomas declarados. Se descarga un archivo por episodio del manifiesto. En el modo manual se requiere una entrada por episodio. La importación manual no descarga listas HLS ni procesa inicios de sesión o páginas intermedias. Los enlaces firmados permanecen en la base local. HTTP 403 indica que el servidor rechazó el acceso, también en AnimeAV1. No se cambian credenciales o cabeceras para evitarlo. Cancela la tarea si necesitas proporcionar otro enlace. La recuperación depende del soporte de Range del servidor. Si devuelve 200 se vuelve a empezar. FFmpeg lee el archivo entero antes de publicarlo y decodifica los fotogramas clave y el audio. Detecta cortes y zonas dañadas, pero un daño mínimo entre fotogramas clave puede pasar. Sin un tamaño o checksum fiable no se pueden detectar todos los truncamientos.

## Recuperación y pruebas

En Perfil puedes crear, renombrar y borrar perfiles, y ver el historial por serie. **Guardar copia** descarga un JSON con el progreso y los metadatos asociados. Tras reinstalar, usa **Restaurar** con ese archivo, selecciona la misma carpeta y escanéala. Para mantener además imágenes, caché, configuración y tareas copia data/ con el servidor detenido. La versión 1 admite name, watch y flags opcional. La versión 2 añade prefs y un catálogo opcional. **Combinar** elige el registro más reciente por episodio y anime y adopta preferencias entrantes. **Solo añadir lo que falta** mantiene los datos en conflicto y las preferencias locales. **Sustituir** reemplaza los datos del perfil activo. En los tres casos el perfil conserva su nombre.

**Importar lista**, en Perfil, añade una lista exportada en XML de MyAnimeList o Legion Anime. Los títulos se buscan en AniList por su identificador de MyAnimeList. Solo rellena lo que falta y no cambia progreso, estados ni notas existentes. Los episodios de las series terminadas se pueden marcar como vistos. Antes de importar se guarda una copia del perfil en data/antes-importar-*.json.

`npm test` utiliza Chromium de Playwright, un servidor HTTP en loopback, un WebM creado con FFmpeg y carpetas temporales. AniList y MEGA se simulan, así que no depende de internet. Instala Chromium con `npx playwright install chromium` si falta. `node preview.mjs` captura las vistas de escritorio y móvil con el servidor iniciado.


Para repetir la auditoría en vivo ejecuta `node audit.ts` tras compilar. Utiliza SQLite y almacenamiento aislados, descarga el corto de dominio público Katsudou Shashin y verifica el catálogo de cuatro franquicias. En MEGA comprueba atributos sin transferir el vídeo. Las pruebas dependen de la disponibilidad y de los catálogos observados en diciembre de 2026.

El recorrido de `streaming.test.ts`, incluido en `npm test`, usa un catálogo JKAnime de prueba en un proceso aislado. Sirve vídeo creado con FFmpeg por HTTP, reproduce MP4 y HLS en Chromium y MPV, comprueba el manejo de HTTP 403 y verifica los archivos de una temporada tras reiniciar el servidor. La auditoría en vivo de Internet Archive comprueba también el streaming antes de descargar.

## Control remoto experimental

En la computadora conectada a la TV, inicia MEGU con `MEGU_REMOTE_HOST=192.168.0.130 npm start`, usando la IP local de esa computadora. Para el lanzador habitual, escribe esa IP en `data/remote-host` y reinicia MEGU. El control remoto usa el puerto 8080 por defecto y MEGU conserva su dirección local habitual. Si esa IP ya no existe, MEGU usa la de la red local a la que esté conectada la computadora y lo comprueba cada 15 segundos, así que puedes cambiar de red sin tocar nada. El control no pide contraseña: cualquiera en la misma red puede usarlo. Para desactivarlo, borra `data/remote-host` y reinicia MEGU.

Abre MEGU en la TV y pulsa **Control remoto** para ver la dirección. Desde el celular, abre esa dirección y elige una serie y un capítulo. Cualquier dispositivo que pueda acceder al puerto 8080 puede enviar órdenes. La prueba sirve por HTTP y controla episodios descargados en el reproductor web.

**Explorar** busca títulos en AniList y conserva las coincidencias de la biblioteca local si la consulta falla. Los resultados en línea requieren una fuente compatible al reproducir. En el reproductor, **Siguiente** toma el primer capítulo de la cola y la pantalla también avanza al terminar un vídeo. La cola se comparte entre los mandos conectados y se conserva mientras MEGU está en ejecución.

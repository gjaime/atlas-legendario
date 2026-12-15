# Actualización de métricas

El proyecto separa dos tareas:

1. **Actualizar contadores de los videos catalogados**, cuando el equipo lo decida, sin modificar sus títulos, fechas ni etiquetas revisadas.
2. **Incorporar nuevos videos o revisar el inventario**, mediante el recolector de metadatos. No se agregan episodios de otras playlists automáticamente.

## Ejecución en GitHub

La actualización es **manual**: en Actions → Atlas → Run workflow, marcar `refresh_metrics`. Cada push a `main` solo ejecuta las pruebas y publica `web/` en Pages, sin consultar YouTube. Si quieren una ejecución diaria, pueden añadir al workflow un disparador `schedule` (por ejemplo `cron: '0 12 * * *'`, 06:00 de Ciudad de México) y la misma condición en los pasos de actualización; GitHub puede retrasar o saltarse esas ejecuciones bajo carga. Otra opción es el timer de systemd descrito abajo, en un servidor propio.

Después de una captura aceptable, la ejecución manual guarda el catálogo y el histórico en Git y publica `web/` en Pages en la misma ejecución. Si la captura no alcanza el umbral mínimo, no escribe un catálogo nuevo ni publica métricas incompletas como si fueran completas: el último sitio correcto continúa disponible y el trabajo muestra el fallo.

Por defecto usa `yt-dlp`. Para usar la API oficial, crear en el fork el secret `YOUTUBE_API_KEY` con una clave de un proyecto donde YouTube Data API v3 esté habilitada. No se requiere acceso a la cuenta privada del podcast para consultar estadísticas públicas de estos IDs. Nunca colocar la clave en archivos de `web/` ni en la URL del iframe.

## Ejecución en un servidor propio

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python scripts/update_metrics.py
```

`--backend youtube-api` obliga a usar la API; `--backend yt-dlp` fuerza extracción sin clave. `auto` elige la API cuando encuentra `YOUTUBE_API_KEY` y `yt-dlp` en caso contrario. La API consulta lotes de hasta 50 IDs. El extractor usa dos trabajadores por defecto, timeouts y reintentos, sin descargar audio ni video. Primero consulta tres videos para detectar un rechazo general del runner y evitar cientos de peticiones fallidas.

Los archivos `infra/atlas-metrics.service` y `.timer` son una alternativa para Linux con systemd, desactivada hasta que el administrador los instale. Requieren un usuario de servicio `atlas`, el proyecto en `/opt/atlas-legendario`, la venv y `/var/lib/atlas-legendario` escribibles por ese usuario, y permisos de escritura en `web/data/`. La clave opcional puede definirse en `/etc/atlas-legendario.env`, legible solo por el administrador/servicio. Después de ajustar las rutas y permisos:

```sh
sudo cp infra/atlas-metrics.service infra/atlas-metrics.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now atlas-metrics.timer
systemctl list-timers atlas-metrics.timer
journalctl -u atlas-metrics.service
```

El timer usa explícitamente `America/Mexico_City`, tiene hasta cinco minutos de dispersión y recupera una ejecución pendiente tras apagar el servidor. No activar a la vez un runner y un timer que escriban sobre la misma copia del catálogo.

## Histórico y fallos

- `web/data/catalog.json`: última captura utilizable y registro de actualización.
- `web/data/history/AAAA-MM-DD.json`: observaciones efectivamente obtenidas ese día. Una nueva ejecución el mismo día reemplaza esa captura diaria; Git conserva las versiones publicadas anteriores.
- `var/metrics.sqlite`: serie temporal local por ejecución y video, fuera de Git. En GitHub el runner es efímero; el histórico duradero es el JSON versionado, no esa SQLite.
- `var/last-attempt.json`: diagnóstico local de la última consulta.

El umbral inicial es **98 % de videos con observación válida**. Si falla una minoría, cada video fallido conserva sus cifras y su timestamp anteriores, y `audit.metrics_update.failed_ids` identifica cuáles fueron. La interfaz muestra cuántas métricas se actualizaron y cuántas conservan su consulta anterior. Un like oculto se registra como `null`, nunca como cero. Se permiten descensos reales de contadores.

`--minimum-success 1` exige una consulta válida para todos los videos. Los archivos se escriben mediante reemplazo atómico y un bloqueo impide dos actualizadores simultáneos sobre el mismo directorio de estado. En GitHub, la concurrencia se limita por rama.

El snapshot inicial corresponde al 13 de diciembre de 2026. El historial diario comienza con la primera ejecución correcta; no se reconstruyen contadores pasados. La disponibilidad del scraping depende de YouTube y del origen de las peticiones; si un runner público es bloqueado, usar la API oficial o un servidor propio. La dependencia está fijada en `requirements.txt` y se actualiza de forma explícita cuando cambie el extractor.

## Nuevos episodios

El recolector incluido permite consultar de nuevo la playlist oficial y reconstruir el catálogo:

```sh
.venv/bin/python scripts/leyendas_metadata.py collect --refresh-inventory
```

La primera ejecución obtiene los sidecars en `local-data/leyendas-legendarias/`, fuera de Git. Revisar el diff de `web/data/catalog.json` antes de publicarlo: los nuevos títulos pueden necesitar revisión temática y una descripción modificada invalida una revisión anterior por su hash. El E29 se mantiene en `historical-gaps.json`, separado del inventario de YouTube.

Referencias: [videos.list](https://developers.google.com/youtube/v3/docs/videos/list), [yt-dlp](https://github.com/yt-dlp/yt-dlp), [GitHub schedule](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Datos de acceso público

El Atlas utiliza únicamente metadatos y contadores públicamente visibles de YouTube: títulos, fechas, vistas, likes y comentarios totales cuando están disponibles. No requiere acceso a la cuenta de Leyendas Legendarias, YouTube Studio ni a sus estadísticas privadas. La API oficial de YouTube Data v3 es una alternativa para obtener esos datos públicos mediante una clave propia; no se conecta a YouTube Analytics ni consulta retención, ingresos o datos personales de audiencia.

## Fuentes y shownotes oficiales

La web de LL consume una API pública independiente de YouTube: `https://api.leyendaslegendarias.com/wp-json/wp/v2/episodes?page=1` y el detalle `/episode/406`, por ejemplo. El listado contiene títulos y números; el detalle añade el enlace de YouTube, bibliografía y material complementario. El importador cruza el ID del video con el catálogo: no supone que dos títulos parecidos correspondan al mismo registro.

```sh
python3 scripts/sync_official_sources.py
python3 scripts/sync_official_sources.py --max-pages 3
python3 scripts/sync_official_sources.py --episode 406
```

La primera orden recorre hasta 100 páginas del índice; la segunda refresca solo las tres páginas más recientes y conserva los registros anteriores; la tercera actualiza un episodio concreto. Cada detalle se consulta de forma secuencial, con una pausa breve. Los errores individuales se registran en `detail_errors`; si falla el índice, el archivo publicado anterior no se reemplaza.

`web/data/official-sources.json` conserva enlaces y títulos de las fuentes, etiquetas y enlaces del material de shownotes, página oficial y fecha de consulta. No copia el guion completo, no descarga las imágenes ni convierte la bibliografía sin URL en enlaces inventados. El Atlas atribuye esa selección a Leyendas Legendarias y enlaza su página para consultar el contenido completo.

La ejecución manual con `refresh_metrics` refresca también las tres páginas más recientes. Si el servidor de notas está temporalmente caído, mantiene la captura anterior sin impedir la publicación de métricas de YouTube que sí fueron obtenidas. Ejecutar una sincronización completa cuando se quieran incorporar cambios en notas antiguas.

# Integración en la web de LL

La página de episodios actual puede conservarse. El Atlas puede añadirse debajo de su buscador o enlazarse como una forma alternativa de explorar el archivo.

## Opción 1: probar con un iframe

```html
<iframe
  data-atlas
  src="https://gjaime.github.io/atlas-legendario/?embed=1"
  title="Atlas de episodios de Leyendas Legendarias"
  loading="lazy"
  style="display:block;width:100%;height:1100px;border:0"
></iframe>
<script src="https://gjaime.github.io/atlas-legendario/assets/embed-loader.js" defer></script>
```

El loader ajusta la altura al contenido y valida el origen y la ventana que envía cada mensaje. Si su web aplica una política CSP, su equipo deberá permitir ese origen en `frame-src` y `script-src`, o alojar el loader en su propio dominio. No se ha modificado ni se tiene acceso administrativo a la web de LL.

El modo `?embed=1` oculta la cabecera, introducción y pie para evitar duplicarlos con los de su sitio. Conserva el explorador, las referencias históricas y la tabla. En el iframe, las fichas se muestran dentro de la fila del año para evitar diálogos anclados al final de un marco alto.

## Opción 2: alojarlo bajo su dominio

Copiar el contenido de `web/` a una carpeta como `/atlas/` en su alojamiento estático. Los recursos usan rutas relativas: no dependen del dominio de Kraken Lab ni de GitHub Pages.

El iframe podría apuntar a `/atlas/?embed=1`, o se puede abrir `/atlas/` como página independiente. Para que las actualizaciones se vean al recargar, servir `data/catalog.json` con `Cache-Control: no-cache` y permitir la revalidación. El navegador solicita ese catálogo con `cache: no-store`; el CDN debe respetar la política correspondiente.

## Opción 3: integración nativa

El HTML, CSS y JavaScript de `web/` pueden adaptarse a su aplicación. Conviene encapsular el CSS bajo un contenedor o usar Shadow DOM para evitar interferencias con el diseño existente. La versión inicial está preparada y probada para página independiente o iframe; no se distribuye como paquete npm ni componente de su framework.

## Analytics bajo su control

Por defecto no se carga Analytics. En alojamiento propio pueden definir su ID en el `body`:

```html
<body data-catalog-url="data/catalog.json" data-analytics-id="G-SUIDENTIFICADOR">
```

Si esa propiedad ya aparece configurada en `dataLayer`, se reutiliza. En modo iframe el loader también expone eventos en el documento padre:

```js
document.addEventListener('atlas:interaction', event => {
  // Conectar aquí con su sistema de métricas si lo desean.
  console.log(event.detail.event, event.detail.parameters);
});
```

Eventos: `atlas_select_episode`, `atlas_youtube_click`, `atlas_filter_change`, `atlas_search`, `atlas_csv_download`, `atlas_gap_view`. La búsqueda envía la longitud y cantidad de resultados; no el texto escrito.

El `postMessage` requiere que el navegador comunique el origen del documento padre mediante `document.referrer`; no usar `referrerpolicy="no-referrer"` en el iframe si se desea el ajuste de altura y la transmisión de eventos. Las cuentas y las políticas de medición las decide el equipo que lo aloje.

Para compartir un ejemplo concreto: `https://gjaime.github.io/atlas-legendario/?episode=406`. La búsqueda incluye los títulos y nombres de las fuentes y las etiquetas de shownotes que se hayan importado.

## Pantalla retro de 8 bits

El Atlas ofrece dos pantallas sobre los mismos datos: la moderna y una retro de 8 bits con monitor color LL, verde o ámbar. El visitante la elige en los controles y su elección se guarda en su navegador. También puede fijarse por URL, útil para un enlace o un iframe: `?pantalla=retro&monitor=ambar`. Para abrir en modo retro por defecto, usar `data-display-default="retro"` en el `body`.

Las imágenes de 8 bits están en `web/img/px/`: una por video (120×68, ocho niveles de gris) más el logotipo y el emblema. Un filtro SVG del monitor les da color, así que no hay versiones por monitor. Para episodios nuevos:

```sh
.venv/bin/python scripts/atlas_pixels.py
```

El mismo script genera la miniatura a color de la pantalla moderna en `web/img/thumbs/` (WebP 320×180). Descarga la miniatura pública una sola vez a `local-data/` (fuera de Git) y genera solo las imágenes faltantes. Si una imagen no existe, la ficha simplemente no la muestra.

## Resumen y capítulos de cada episodio

`web/data/episode-notes.json` guarda, por video, un resumen breve y los capítulos. Ambos salen de la descripción pública de YouTube: los primeros párrafos, sin bloques de patrocinio ni promoción del canal, y las marcas de tiempo que YouTube usa como capítulos. Para episodios nuevos:

```sh
.venv/bin/python scripts/atlas_notes.py --fetch-missing
```

Solo consulta los videos que aún no tienen notas. Si un episodio no tiene descripción, la ficha omite esas secciones.

## Adoptar el repositorio mediante un fork

Hacer fork, habilitar GitHub Actions en esa copia y activar GitHub Pages con publicación desde Actions antes de ejecutar el workflow. La demo del autor es solo una opción para probar: la copia de LL puede publicar su propio dominio y ejecutar su propia actualización de métricas cuando lo decidan. La clave opcional `YOUTUBE_API_KEY` y el identificador de Analytics se configuran en la copia que lo vaya a alojar; no dependen de cuentas del autor.

## Búsqueda aproximada

El motor `assets/search.js` se ejecuta en el navegador. Normaliza acentos y puntuación y busca todas las palabras de la consulta, aunque estén en otro orden. Tolera una edición en palabras de cuatro a siete letras y hasta dos en palabras más largas, contando una transposición de letras contiguas como una edición. Los términos muy cortos conservan coincidencia literal o parcial para evitar resultados demasiado amplios.

Ejemplos: «testgios jehoba» encuentra el E406; «paco stnaley» encuentra la referencia histórica del E29. Los números de episodio conocidos se buscan exactamente: 29 no encuentra E129 y 4.5 no encuentra E45. Para un número que no sea un episodio catalogado, como 764, sigue siendo posible encontrar títulos que lo mencionan. El prefijo E siempre indica una búsqueda de episodio.

La búsqueda utiliza los mismos filtros de tema e invitado, conserva el calendario en orden cronológico y no envía el texto escrito a ningún servicio. Las pruebas del motor se ejecutan con `node --test scripts/test_leyendas_search.cjs`; Node solo se necesita para esas pruebas, no para alojar ni visualizar el Atlas.

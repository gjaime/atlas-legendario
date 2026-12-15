# Atlas legendario

<p align="center">
  <a href="https://www.leyendaslegendarias.com/">
    <img src="web/img/logo.webp" alt="Leyendas Legendarias" width="480">
  </a>
</p>

<p align="center"><small>Logo de Leyendas Legendarias · <a href="web/img/NOTICE.md">Créditos y procedencia</a></small></p>

Un mapa abierto para volver a las historias de **Leyendas Legendarias**: calendario por año y mes, búsqueda, temas, invitados y enlaces a los episodios oficiales.

Preparado para que el equipo del podcast pueda probarlo, adaptarlo e integrarlo en su web. Es un homenaje independiente; no es un producto oficial del podcast.

Creado por **[Kraken Lab](https://www.kraken-lab.work/)** · Gustavo Jaime Muñoz.

- **Demo:** https://gjaime.github.io/atlas-legendario/
- **Modo integrable:** https://gjaime.github.io/atlas-legendario/?embed=1
- **Pantalla retro de 8 bits:** https://gjaime.github.io/atlas-legendario/?pantalla=retro (monitores `&monitor=ll|verde|ambar`)
- **Para desarrollo web:** [integración y alojamiento](docs/integracion.md)
- **Cómo está armado:** [arquitectura y procedencia](docs/arquitectura.md)
- **Métricas:** [actualizador, ejecución manual e histórico](docs/actualizacion-diaria.md)

## Capturas

| Pantalla moderna | Retro · color LL |
|---|---|
| ![Carrusel de últimos episodios con miniaturas](docs/capturas/atlas-moderno.webp) | ![Ficha emergente del E406 en la pantalla retro color LL](docs/capturas/atlas-retro-ll.webp) |
| **Retro · fósforo verde** | **Calendario retro: un carácter por historia** |
| ![Ventana principal de la pantalla retro en monitor verde](docs/capturas/atlas-retro-verde.webp) | ![Calendario de episodios en la pantalla retro verde](docs/capturas/atlas-retro-verde-calendario.webp) |

## Probar en un minuto

```sh
python3 -m http.server 8000 --directory web
```

Abrir http://localhost:8000. La interfaz es HTML, CSS y JavaScript; no requiere Node, Hugo, base de datos ni claves para visualizar el catálogo incluido. `web/` puede copiarse a cualquier alojamiento estático, incluso bajo una subcarpeta.

## Qué incluye

- Catálogo inicial de 428 videos, con consulta y métricas fechadas.
- Búsqueda tolerante a faltas de ortografía en títulos, invitados, fuentes y shownotes, sin enviar lo escrito a servicios externos.
- Calendario adaptable: las columnas llenan el ancho disponible y las celdas móviles miden 28 px de alto.
- Temas, invitados, tabla ordenable, CSV y fichas accesibles.
- Carrusel de últimos episodios y ficha con miniatura, resumen, capítulos con enlace al minuto, shownotes y fuentes.
- Pantalla retro de 8 bits elegible junto a la moderna (predeterminada): arranque tipo BIOS, ventanas de modo texto y monitores color LL, verde y ámbar. Mismos datos, otra capa visual.
- Miniaturas servidas desde el propio sitio (WebP a color y PNG de 8 bits): el navegador del visitante no consulta YouTube.
- Hueco documentado del E29 de Paco Stanley, separado de las métricas de videos disponibles.
- Actualizador de vistas, likes y comentarios, a demanda, con histórico JSON y SQLite local.
- Fuentes y shownotes de la API pública de LL, enlazados por ID de YouTube y atribuidos a su página oficial: 395 videos enlazados en la importación inicial.
- API oficial opcional mediante `YOUTUBE_API_KEY`; sin clave utiliza `yt-dlp`.
- GitHub Actions: pruebas y demo en GitHub Pages en cada push; actualización de métricas **manual** (Run workflow → `refresh_metrics`). Se puede programar con `schedule` o con el timer de systemd incluido.
- Alternativa `systemd` para que LL ejecute el proceso en su infraestructura.
- Analytics desactivado por defecto. LL puede conectar su propia propiedad o escuchar los eventos del módulo.

El actualizador de métricas refresca los videos **ya catalogados**. La incorporación de nuevos episodios se realiza con el recolector de inventario, descrito en la guía de actualización. Las etiquetas aprobadas no se sobrescriben al actualizar contadores.

## Actualizar y comprobar

Python 3.10 o superior, en Linux/macOS:

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python scripts/update_metrics.py
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m unittest discover -s scripts -p 'test_*.py' -v
```

Si YouTube bloquea la extracción desde un runner, el trabajo conserva el catálogo anterior y marca el fallo. La API oficial con una clave propia es la opción preferible para un servicio mantenido por el equipo. Los resultados parciales aceptables conservan el timestamp anterior de cada video fallido y se identifican en la interfaz.

## Entrega y licencia

Pueden hacer fork, alojarlo por su cuenta o incorporar el código a su sitio. El código y la documentación propia tienen licencia MIT. Las marcas y contenidos del podcast mantienen sus derechos y atribución: [NOTICE](NOTICE.md).

## Datos de acceso público

El Atlas utiliza únicamente metadatos y contadores públicamente visibles de YouTube: títulos, fechas, vistas, likes y comentarios totales cuando están disponibles. No requiere acceso a la cuenta de Leyendas Legendarias, YouTube Studio ni a sus estadísticas privadas. La API oficial de YouTube Data v3 es una alternativa para obtener esos datos públicos mediante una clave propia; no se conecta a YouTube Analytics ni consulta retención, ingresos o datos personales de audiencia.

Para comprobar la interfaz y el iframe entre dos orígenes, con Playwright y Chromium instalados: `python3 scripts/check_web.py`.

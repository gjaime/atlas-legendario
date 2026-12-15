# Cambios

## 0.3.0 — 2026-12-15

- Pantalla retro de 8 bits, elegible junto a la moderna: mismo catálogo y mismo HTML, otra capa visual (`assets/atlas-retro.css`).
- Tres monitores de época: color LL (morado y amarillo), fósforo verde y fósforo ámbar. La elección se recuerda en el navegador y puede fijarse con `?pantalla=retro&monitor=verde`.
- Calendario con densidad de pixeles (░ ▒ ▓ █) dibujada en CSS, sin depender de la fuente.
- Miniaturas, logotipo y emblema en 8 bits (8 niveles de gris coloreados por un filtro SVG del monitor). Se generan con `scripts/atlas_pixels.py`; el navegador del visitante no consulta YouTube.
- Fuente VT323 servida desde el propio sitio (SIL OFL 1.1), sin Google Fonts.
- Carrusel de últimos episodios y ficha con resumen, capítulos (con enlace al minuto en YouTube), shownotes y fuentes. El resumen y los capítulos salen de la descripción pública y viven en `web/data/episode-notes.json` (`scripts/atlas_notes.py`); la página lo carga aparte.
- Pantalla retro como aplicación de modo texto: arranque tipo BIOS una vez por sesión, barra de menú, ventana de marco doble, calendario de un carácter por historia y ficha emergente con paneles. Teclas: `/` buscar, F2 ficha oficial, F7 monitor, Esc cerrar.
- Miniatura a color del episodio en la ficha de la pantalla moderna: WebP 320×180 servido desde el propio sitio, generado por el mismo `scripts/atlas_pixels.py`.

## 0.2.0 — 2026-12-15

- Búsqueda aproximada por palabras: tolera acentos, omisiones, sustituciones y letras transpuestas.
- Busca en títulos, invitados, temas, referencias y shownotes, incluido el hueco del E29.
- Conserva coincidencias precisas por episodio, incluidos E4.5 y E29; permite seguir buscando temas numéricos como Red 764.
- Motor local sin dependencias ni peticiones de búsqueda a servidores externos, con pruebas automatizadas en Node y navegador.

## 0.1.0 — 2026-12-14

- Primera entrega pública e independiente de Atlas legendario.
- Calendario adaptable, búsqueda por episodio, invitado y referencias, filtros temáticos, CSV y fichas.
- Modo iframe con altura automática y eventos de interacción para el sitio que lo incorpore.
- Métricas públicas de YouTube por yt-dlp o API oficial; captura diaria e histórico.
- Conector de la API pública de LL para bibliografía y enlaces de shownotes, unido por ID de YouTube.
- Referencia histórica documentada al E29, separada de las métricas del catálogo.
- Analytics opcional bajo la cuenta que elija quien aloje el proyecto.
- Guías de integración y operación, licencia MIT, créditos de los assets y borrador de correo para Gabe.

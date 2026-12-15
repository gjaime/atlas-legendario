# Validación de la entrega inicial

Fecha: 14 de diciembre de 2026, Ciudad de México.

- 43 pruebas de lógica aprobadas: actualización de contadores, conservación ante fallos, timestamps, datos ausentes, exportación atómica, bloqueo, procedencia y filtrado de fuentes, invitados y clasificación temática.
- Interfaz independiente probada en navegador a 320, 390, 600 y 1440 px, con 428 celdas, E29 y sin desbordamiento horizontal.
- Iframe probado entre dos orígenes diferentes: ajuste de altura, ficha dentro del año, filtros y transmisión de eventos al padre.
- No se solicita Google Analytics con la configuración por defecto.
- E406: tres referencias y ocho enlaces de shownotes, atribuidos a la página oficial; búsqueda comprobada por autor de una referencia.
- Primera captura real en GitHub Actions: 428 de 428 videos actualizados, sin fallos; ejecución entre las 18:17:30 y 18:21:45 del 14 de diciembre de 2026. Snapshot conservado en `web/data/history/2026-12-14.json`.
- La demo utiliza GitHub Pages y la misma carpeta `web/` que puede alojarse por cuenta propia. El horario diario del workflow es aproximado; la API oficial o un servidor propio están disponibles como alternativas operativas.

Los metadatos iniciales y sus etiquetas mantienen su procedencia. El histórico nuevo empieza con la primera captura de este repositorio; no reconstruye visitas ni contadores de días anteriores.

La importación completa se audita por ID de video y número de episodio cuando este existe. Un conflicto detectado en una entrada oficial no se usa para sobrescribir la correspondencia de otro episodio.

Importación inicial completa de la API oficial: **395 videos con correspondencia verificada**, con 2132 referencias y 3317 enlaces de shownotes. No todos los videos de YouTube tienen una página oficial enlazable por identidad verificada.

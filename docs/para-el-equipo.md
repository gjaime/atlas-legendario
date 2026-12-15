# Para Gabe y el equipo de Leyendas Legendarias

Atlas legendario nació de ordenar episodios para volver a escucharlos: un homenaje hecho con datos, curiosidad y muchas horas de compañía del podcast.

La propuesta es ofrecer otra forma de explorar su archivo: por año y mes, tema o invitado, con cada historia enlazada al video oficial. Podría acompañar la sección de episodios que ya tienen en su web.

Pueden probarlo en la demo, incorporarlo como un módulo o tomar el código y alojarlo en su propia infraestructura. No requiere conectar cuentas para probarlo. No contiene la configuración de Analytics del autor; pueden activar la suya si lo desean.

Las fichas pueden enlazar también las fuentes y shownotes que LL ya publica en su web, con atribución y fecha de consulta, usando su propia API pública.

El catálogo inicial tiene 428 videos consultados el 13 de diciembre de 2026. El E29 de Paco Stanley se conserva como una referencia histórica separada, con fuentes. El proyecto distingue la clasificación editorial de las métricas observadas en YouTube.

Incluye un actualizador de métricas con capturas históricas, que se ejecuta a demanda y puede programarse en la infraestructura que prefieran. El programa consulta vistas, likes y comentarios; los contadores no se presentan como una calificación de calidad.

La adopción puede ser gradual: primero un enlace a la demo, después un módulo en `/episodios` y, si les sirve, alojamiento y mantenimiento bajo su control. La guía técnica está en [integracion.md](integracion.md).

El código está bajo MIT para facilitar que lo usen y adapten. El podcast, sus marcas y sus contenidos siguen siendo de sus creadores. No se requiere ningún compromiso para revisar o tomar el proyecto.

## Datos de acceso público

El Atlas utiliza únicamente metadatos y contadores públicamente visibles de YouTube: títulos, fechas, vistas, likes y comentarios totales cuando están disponibles. No requiere acceso a la cuenta de Leyendas Legendarias, YouTube Studio ni a sus estadísticas privadas. La API oficial de YouTube Data v3 es una alternativa para obtener esos datos públicos mediante una clave propia; no se conecta a YouTube Analytics ni consulta retención, ingresos o datos personales de audiencia.

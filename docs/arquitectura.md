# Arquitectura de la entrega

```mermaid
flowchart LR
  YT[YouTube: contadores públicos] --> M[Actualizador de métricas]
  LL[API pública de Leyendas Legendarias] --> S[Importador de fuentes y shownotes]
  M --> C[Catálogo e histórico JSON]
  S --> O[Referencias oficiales por ID de video]
  C --> A[Atlas HTML/CSS/JS]
  O --> A
  A --> I[Iframe en la página de episodios]
  A --> H[Alojamiento propio de LL]
```

El sitio es estático. Los procesos de datos se ejecutan fuera del navegador, por GitHub Actions (a demanda) o por un timer del servidor que el equipo elija. El visitante no tiene que conectarse a la API de YouTube ni proporcionar credenciales.

Las fuentes cumplen funciones distintas:

| Fuente | Aporta | Conservación |
|---|---|---|
| YouTube público | ID, título y fechas iniciales; vistas, likes y comentarios acumulados | Timestamp por video e histórico diario |
| Sitio oficial de LL | Página del episodio, bibliografía y enlaces del material complementario | Procedencia y fecha de consulta; sin guiones completos |
| Revisión editorial | Temas, evidencia y excepciones como el E29 | Registro separado, con decisiones y fuentes |

El enlace entre YouTube y la web de LL se verifica por ID de video. Un número parecido o un título coincidente no basta para asociar automáticamente versiones alternativas.

La versión incluida no conoce la infraestructura ni el CMS privado de LL. La integración inicial es un iframe o una carpeta estática; la implementación nativa se puede adaptar cuando su equipo decida adoptarla. Las métricas de visitantes están desactivadas por defecto y se pueden conectar a su sistema, sin usar la cuenta del autor.

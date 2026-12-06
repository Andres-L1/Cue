// Novedades empaquetadas con la app (nunca se piden a la web). La primera entrada es la más reciente y sale destacada.
(function (root) {
  const NOVEDADES = [
    { version: '1.8.3', etiqueta: 'Mejora', titulo: 'Más preguntas y contenido en la herramienta de formación en pruebas', fecha: '2026-12-07' },
    { version: '1.8.2', etiqueta: 'Mejora', titulo: 'Más contenido y mejoras en la herramienta de formación en pruebas', fecha: '2026-12-06' },
    { version: '1.8.1', etiqueta: 'Mejora', titulo: 'La barra lateral se adapta a ventanas pequeñas y sin solapamientos', fecha: '2026-12-06' },
    { version: '1.8.0', etiqueta: 'Mejora', titulo: 'Un solo botón para iniciar: muestra «Abriendo…» y, si algo falla, permite reintentar', fecha: '2026-12-06' },
    { version: '1.8.0', etiqueta: 'Mejora', titulo: 'Indicador del estado de tu acceso con la hora de la última comprobación', fecha: '2026-12-06' },
    { version: '1.8.0', etiqueta: 'Mejora', titulo: 'Las actualizaciones muestran el tamaño, lo descargado y la velocidad', fecha: '2026-12-06' },
    { version: '1.8.0', etiqueta: 'Mejora', titulo: 'Enlaces de Chedex juntos en la barra lateral y esta lista de novedades', fecha: '2026-12-06' },
    { version: '1.8.0', etiqueta: 'Accesibilidad', titulo: 'Mejor navegación con teclado en la lista de herramientas', fecha: '2026-12-06' },
  ];
  if (typeof module === 'object' && module.exports) module.exports = NOVEDADES;
  else root.NOVEDADES = NOVEDADES;
})(typeof window !== 'undefined' ? window : globalThis);

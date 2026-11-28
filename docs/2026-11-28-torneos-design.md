# Herramienta «Torneos» (diseño, 2026-11-28)

Decisiones del usuario: organizador de torneos para el rol **profesor** (y admin), **solo local** (sin servidor, sin inscripción por QR ni resultados desde el móvil; eso sería una fase B futura), tan completo como una app profesional de torneos pero con diseño y textos propios de Chedex (las capturas de referencia son solo inspiración de funciones; no copiar su diseño ni sus textos). El suizo holandés debe seguir las reglas oficiales de la FIDE (lo implementa y verifica el motor, ver `docs/torneos-motor-reglas.md`).

## Estructura
- `src/tools/torneos/engine/` — motor puro (otro agente): emparejamientos, clasificación, desempates, liga, eliminatoria, doble KO, validador.
- `src/tools/torneos/{manifest,index,preload,store}.js`, `renderer/` (interfaz), `projection/` (ventana de proyección), `documents.js` (PDF). `roles: ['profesor','admin']`, id `torneos`. Se registra en `src/tools/index.js` como las demás.
- Sin red: CSP `default-src 'self'` y sesión propia en memoria que cancela todo lo que no sea `file:`/`data:` (como el CRM). Nada de datos en logs.

## Datos locales (`userData/torneos/torneos.json`, `version: 1`)
Escritura atómica, copia diaria (máx. 7) y copia previa antes de importar, archivo dañado apartado con aviso, exportar/importar/restablecer. Lector tolerante a campos desconocidos (conservarlos al guardar). Aviso de que puede haber nombres de menores y la copia no está cifrada.
Torneo: `{ id, name, createdAt, status: 'borrador'|'en curso'|'terminado', when: { date, time, mode: 'presencial'|'online', place, platform, link, notes }, format: 'suizo'|'liga'|'eliminatoria'|'doble-ko', pace: { preset, minutes, increment }, rounds: { total, minutesEach }, capacity, options: { tiebreaks: [..ordenados], pairing: 'dutch', twoGames, points: {win,draw,loss,bye} }, players: [{ id, name, rating, fideId, active, byeRounds: [] }], rounds: [{ n, pairings: [...] }] }` (los tipos de jugador/ronda/emparejamiento son los del contrato del motor).

## Interfaz (identidad Chedex: fondo oscuro, naranja `#ee7b30`, DM Sans, `src/shared/theme.css`; misma sensación que el Launcher y el CRM)
1. **Inicio**: tarjetas de torneos (borrador, en curso, terminados) y botón «Crear torneo».
2. **Asistente de creación en 4 pasos con vista previa en vivo del cartel** (a la derecha): nombre (con ideas rápidas), cuándo y dónde (presencial/online, plataforma, fecha, hora, sitio, notas), cómo jugáis (formato y ritmo con presets bala/blitz/rápidas/clásicas y «otro», estimación de minutos por ronda), cuánto dura (rondas con hora estimada de fin, plazas, «más opciones»: orden de desempates con explicación de cada uno, método de emparejamiento, a dos partidas, sistema de puntos). Textos propios.
3. **Panel del torneo** con pestañas: **Jugadores** (alta manual, pegar lista/CSV, rating, retirar, byes solicitados, orden por rating), **Rondas** (mesas, resultados con teclado: 1 / X / 2 y incomparecencias, generar la siguiente ronda con aviso si faltan resultados, deshacer la última ronda), **Clasificación** (puntos y desempates visibles), **Cuadro** (eliminatoria y doble KO), **Proyección**, **Exportar**.
4. **Proyección**: ventana propia para pantalla grande o tele (ronda actual con mesas y resultados, clasificación, cuenta atrás de la ronda, podio al terminar), letra muy grande, modo oscuro/claro, se actualiza sola al cambiar datos.
5. **PDF con estilo Chedex** (como el CRM: `printToPDF`): cartel del torneo, hoja de mesas por ronda, clasificación, acta de resultados. Exportar CSV de clasificación.
6. Podio final con la clasificación definitiva y desempates aplicados.

## No objetivos (ahora)
Inscripción online, resultados desde el móvil, sincronización, FIDE TRF, rating automático, cuentas de jugadores. Dubov/Burstein/Lim solo si el motor los verifica.

## Verificación exigida
Tests de lógica del almacén y de las operaciones del torneo (generar ronda, deshacer, retirada, importar lista con acentos y duplicados); harness en Electron del flujo completo (crear con el asistente, añadir jugadores, 3 rondas, resultados, proyección abierta, PDF generado, exportar/restablecer copia).

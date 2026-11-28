# CRM · sección «Plan de estudio» (diseño, 2026-11-28) · v1.5.2

Aprobado por el usuario: planes por nivel, copia del plan por alumno con estado/nota/fecha, conexión con tareas, cuadro de mando y PDF de progreso, plantillas editables. Se publica como **v1.5.2**, después de la 1.5.1.

## Modelo — campos opcionales, `version` del archivo SIGUE EN 1
La 1.5.1 ya ignora y conserva campos desconocidos, así que NO hay migración ni subida de versión: un archivo sin `plans` es válido (= `[]`) y la 1.5.1 abre y no destruye los datos del plan.
- `plans`: `[{ id, name, level, topics: [{ id, block, title, description }] }]`. Plantillas de fábrica (principiante, intermedio, avanzado) en `logic.js`, que se copian a `plans` al elegirlas.
- `student.plan` (opcional): **copia** del plan `{ planId, name, topics: [{ id, block, title, status: 'pendiente'|'en curso'|'dominado', note, updated: 'YYYY-MM-DD', taskIds: [] }] }`. Editar el plan no altera lo ya asignado; botón «Añadir los temas nuevos del plan».
- `settings.stallDays` (30 por defecto; tolerante si falta).

## Interfaz
- Sección «Plan de estudio» en la barra lateral: lista de planes (crear, duplicar, editar bloques/temas, borrar) y asignar a alumnos. En la ficha del alumno, pestaña «Plan»: temas por bloque, estado con un clic, nota, tareas vinculadas (biblioteca de Tareas) y barra de avance por bloque.
- Cuadro de mando: «Próximo tema» (primer tema `en curso` o `pendiente`) y «Alumnos estancados» (plan con temas sin dominar y ningún cambio de tema en `stallDays` días).
- Recordatorios: «estancado» derivado, no se guarda.
- PDF de progreso: resumen por bloques (% dominado, en curso) y lista de temas con estado; notas de tema solo con «Incluir notas».

## Reglas
- Local, sin red, validación estricta de los campos conocidos (incluidos los nuevos: estados fuera de lista, ids duplicados, `taskIds` duplicados invalidan; los `taskIds` inexistentes se descartan al leer, ver v1.5.2 en roles-crm-design), escritura atómica, nada en logs.
- Al borrar una tarea se quitan sus vínculos; al borrar un alumno, su plan; borrar un plan no toca los alumnos que ya lo tienen.
- Tests: archivo 1.5.1 sin plan se abre; archivo con plan se abre y conserva campos con lector 1.5.1 (simulado); estancados con fechas límite; cascadas; plantillas sin ids repetidos; importación de copias con y sin plan.

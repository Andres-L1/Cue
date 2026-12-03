# Arneses de interfaz (CRM, Torneos, Seguimiento y Perfil del launcher)

Recorren la herramienta real en Electron con un `userData` temporal (datos de ejemplo; nunca los de `%APPDATA%`) y fallan si hay errores de consola, excepciones o faltan elementos clave. No forman parte de `npm test`: se ejecutan a mano desde la raíz del repo.

```
node_modules\.bin\electron test/ui/crm.ui.js
node_modules\.bin\electron test/ui/torneos.ui.js
node_modules\.bin\electron test/ui/seguimiento.ui.js
node_modules\.bin\electron test/ui/perfil.ui.js
```

- Salida: una línea `PASS`/`FAIL` por comprobación y `TODO OK` al final; código de salida 0 o 1.
- Se abren ventanas durante ~30 s; no las toques mientras corre.
- `snapshots/<herramienta>.json` guarda las claves de `window.crm` / `window.torneos` (y `CrmLogic`, `TorneosLogic`, `proyeccion`) y los canales IPC registrados. Si el archivo existe, se compara y cualquier diferencia es un fallo. Para aceptar un cambio de API intencionado: añadir `--update`.
- `perfil.ui.js` carga el `main.js` real con `fetch` falso (sin red) y recorre «Copia en la nube» sin y con código de copia, y el emparejamiento («Generar código de copia»: espera, cancelar, caducado, 429, confirmado); guarda capturas en `<userData>/salida`.
- `lib.js` contiene lo común (userData temporal, diálogos simulados, captura de errores e IPC, snapshot).

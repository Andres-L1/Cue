// CRM: almacenamiento local (proceso principal, sin Electron para poder probarlo con node).
// <dir>/crm.json (atómico), <dir>/backups/diaria-AAAA-MM-DD.json (máx. 7) y previa-AAAA-MM-DD-HHMMSS.json (máx. 7).
// La mecánica común (carga, .corrupt-*, copias, escritura atómica) está en shared/json-store; aquí, el esquema y los mensajes.
const L = require('./logic');
const { createJsonStore } = require('../../shared/json-store');

function createStore(dir, { now = () => new Date() } = {}) {
  const store = createJsonStore(dir, {
    name: 'crm', logic: L, now,
    sort: (a, b) => (a.date < b.date ? 1 : -1),
    msgs: {
      read: 'No se pudo leer el archivo del CRM. Comprueba los permisos de la carpeta.',
      stuck: 'Los datos del CRM no se pueden leer y no se han podido apartar. No se ha cambiado nada; cierra otros programas que usen el archivo.',
      warning: (why, aside) => `Los datos del CRM no se podían leer (${why}) y se han apartado sin borrarlos en ${aside}. ` +
        'Puedes restablecer una copia de seguridad desde Ajustes.',
      save: 'No se pudieron guardar los datos del CRM. Comprueba el espacio libre y los permisos de la carpeta.',
    },
  });
  delete store.removeBackup; // el CRM no borra copias sueltas (misma API que antes)
  return store;
}

module.exports = { createStore };

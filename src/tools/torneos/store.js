// Torneos: almacenamiento local (proceso principal, sin Electron para poder probarlo con node). Mismo patrón que el almacén del CRM.
// <dir>/torneos.json (atómico), <dir>/backups/diaria-AAAA-MM-DD.json (máx. 7) y previa-AAAA-MM-DD-HHMMSS.json (máx. 7).
// La mecánica común (carga, .corrupt-*, copias, escritura atómica) está en shared/json-store; aquí, el esquema y los mensajes.
const L = require('./logic');
const { createJsonStore } = require('../../shared/json-store');

function createStore(dir, { now = () => new Date(), engine = null } = {}) {
  return createJsonStore(dir, {
    name: 'torneos', logic: L, now, ctx: { engine },
    sort: (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name < b.name ? 1 : -1),
    msgs: {
      read: 'No se pudo leer el archivo de torneos. Comprueba los permisos de la carpeta.',
      stuck: 'Los datos de torneos no se pueden leer y no se han podido apartar. No se ha cambiado nada; cierra otros programas que usen el archivo.',
      warning: (why, aside) => `Los datos de torneos no se podían leer (${why}) y se han apartado sin borrarlos en ${aside}. ` +
        'Puedes restablecer una copia de seguridad desde la pestaña Exportar de cualquier torneo o desde el inicio.',
      save: 'No se pudieron guardar los torneos. Comprueba el espacio libre y los permisos de la carpeta.',
    },
  });
}

module.exports = { createStore };

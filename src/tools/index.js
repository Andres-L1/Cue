// Registro de herramientas del launcher.
// Para añadir una: crea src/tools/<id>/ con manifest.js (con `roles`) e index.js ({ open }) y regístrala aquí.
const tools = [
  { manifest: require('./teleprompter/manifest'), open: require('./teleprompter').open },
  { manifest: require('./board-video/manifest'), open: require('./board-video').open },
  { manifest: require('./carousel/manifest'), open: require('./carousel').open },
  { manifest: require('./crm/manifest'), open: require('./crm').open },
  { manifest: require('./torneos/manifest'), open: require('./torneos').open },
];

// Solo las del rol dado (etiqueta de visibilidad, no seguridad).
const forRole = (role) => tools.filter((t) => t.manifest.roles.includes(role));

module.exports = {
  list: (role) => forRole(role).map((t) => t.manifest),
  launch: (id, role) => {
    const t = forRole(role).find((x) => x.manifest.id === id);
    if (!t) return false;
    t.open();
    return true;
  },
};

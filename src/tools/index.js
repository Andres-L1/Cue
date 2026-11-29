// Registro de herramientas del launcher.
// Para añadir una: crea src/tools/<id>/ con manifest.js (con `roles`) e index.js ({ open }) y regístrala aquí.
const tools = [
  { manifest: require('./teleprompter/manifest'), open: require('./teleprompter').open },
  { manifest: require('./board-video/manifest'), open: require('./board-video').open },
  { manifest: require('./carousel/manifest'), open: require('./carousel').open },
  { manifest: require('./crm/manifest'), open: require('./crm').open },
  { manifest: require('./torneos/manifest'), open: require('./torneos').open },
];

// Herramientas nuevas e independientes: si una falla al cargarse se omite (con aviso) y el launcher y las demás siguen igual.
function load(id, req = require) {
  try { return { manifest: req(`./${id}/manifest`), open: req(`./${id}`).open }; } catch (e) {
    console.warn(`Herramienta «${id}» no disponible: ${e && e.message}`);
    return null;
  }
}
for (const id of ['ejercicios', 'seguimiento']) {
  const t = load(id);
  if (t) tools.push(t);
}

// Solo las del rol dado (etiqueta de visibilidad, no seguridad).
const forRole = (role) => tools.filter((t) => t.manifest.roles.includes(role));

module.exports = {
  list: (role) => forRole(role).map((t) => t.manifest),
  launch: (id, role) => {
    const t = forRole(role).find((x) => x.manifest.id === id);
    if (!t) return false;
    try { t.open(); } catch (e) {
      console.error(`No se pudo abrir «${id}»:`, e);
      return { error: `No se ha podido abrir ${t.manifest.name}. Ciérrala y vuelve a intentarlo; si sigue fallando, reinicia el launcher.` };
    }
    return true;
  },
  load, // solo para pruebas
};

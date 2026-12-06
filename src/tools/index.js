// Registro de herramientas del launcher.
// Para añadir una: crea src/tools/<id>/ con manifest.js (con `roles`) e index.js ({ open }) y añade su id a IDS (en el orden del launcher).
const IDS = ['teleprompter', 'board-video', 'carousel', 'crm', 'seguimiento', 'ejercicios', 'torneos', 'carne'];

// Carga tolerante: si una herramienta falla al cargarse se omite (con aviso) y el launcher y las demás siguen igual.
function load(id, req = require) {
  try { return { manifest: req(`./${id}/manifest`), open: req(`./${id}`).open }; } catch (e) {
    console.warn(`Herramienta «${id}» no disponible: ${e && e.message}`);
    return null;
  }
}
const tools = IDS.map((id) => load(id)).filter(Boolean);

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

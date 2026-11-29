// Seguimiento: lector mínimo y SOLO de lectura de <userData>/crm/crm.json (nunca lo escribe ni usa código del CRM).
// Devuelve únicamente { id, name, lichess } de los alumnos activos. Sin archivo o dañado → [] (Seguimiento sigue con los manuales).
const fs = require('fs');

const LICHESS = /^[A-Za-z0-9_-]{2,30}$/;

function readCrmStudents(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; }
  const out = [];
  for (const s of data && Array.isArray(data.students) ? data.students : []) {
    if (!s || typeof s !== 'object' || s.active === false) continue;
    const id = typeof s.id === 'string' && s.id ? s.id.slice(0, 80) : '';
    const name = typeof s.name === 'string' ? s.name.trim().slice(0, 80) : '';
    if (!id || !name) continue;
    const lichess = typeof s.lichess === 'string' && LICHESS.test(s.lichess.trim()) ? s.lichess.trim() : '';
    out.push({ id, name, lichess });
  }
  return out;
}

module.exports = { readCrmStudents };

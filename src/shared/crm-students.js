// Chedex · lectura mínima y SOLO de lectura de los alumnos del CRM (<userData>/crm/crm.json) para otras herramientas.
// No usa código del CRM ni toca su archivo. Devuelve únicamente { name, rating, lichess } de los alumnos activos:
// nunca contacto, notas, objetivos ni cobros.
const fs = require('fs');

const EMPTY = 'No hay alumnos del CRM en este equipo.';
const LICHESS = /^[A-Za-z0-9_-]{2,30}$/;

function readStudents(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error(EMPTY); } // falta o está dañado
  const list = data && Array.isArray(data.students) ? data.students : [];
  const out = [];
  for (const s of list) {
    if (!s || typeof s !== 'object' || s.active === false) continue;
    const name = typeof s.name === 'string' ? s.name.trim().slice(0, 80) : '';
    if (!name) continue;
    const lvl = typeof s.level === 'string' ? s.level.trim() : typeof s.level === 'number' ? String(s.level) : '';
    const rating = /^\d{1,4}$/.test(lvl) ? Number(lvl) : null; // «1450» → 1450; «Principiante» → null
    const lichess = typeof s.lichess === 'string' && LICHESS.test(s.lichess.trim()) ? s.lichess.trim() : '';
    out.push({ name, rating, lichess });
  }
  if (!out.length) throw new Error(EMPTY);
  return out;
}

module.exports = { readStudents, EMPTY };

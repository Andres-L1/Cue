// Ejercicios: ids de problemas ya usados en fichas (<dir>/history.json), para «no repetir». Máximo 2000, los más recientes.
const fs = require('fs'), path = require('path');
const { writeAtomic } = require('./pack');

const MAX = 2000;
const file = (dir) => path.join(dir, 'history.json');

function load(dir) {
  try {
    const ids = JSON.parse(fs.readFileSync(file(dir), 'utf8'));
    return Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}

function add(dir, ids) {
  const set = new Set(load(dir));
  for (const id of ids) { set.delete(id); set.add(id); } // reusado pasa a ser el más reciente
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(file(dir), JSON.stringify([...set].slice(-MAX)));
}

function clear(dir) { fs.rmSync(file(dir), { force: true }); }

module.exports = { load, add, clear, MAX };

// Ejercicios: base de problemas en disco (<dir>/puzzles.ndjson.gz + meta.json). Escritura atómica; ausente o dañada = sin base.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');

const PACK = 'puzzles.ndjson.gz', META = 'meta.json';

function writeAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

// Verifica tamaño y sha256 antes de tocar nada: si falla, la base anterior queda intacta.
function installPack({ dir, manifest, gzBuffer }) {
  if (!Buffer.isBuffer(gzBuffer) || gzBuffer.length !== manifest.bytes) throw new Error('La descarga llegó incompleta; no se ha instalado. Inténtalo de nuevo.');
  if (crypto.createHash('sha256').update(gzBuffer).digest('hex') !== manifest.sha256) throw new Error('La descarga llegó dañada; no se ha instalado. Inténtalo de nuevo.');
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, PACK), gzBuffer);
  writeAtomic(path.join(dir, META), JSON.stringify({ ...manifest, installedAt: new Date().toISOString() }));
}

function readMeta(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, META), 'utf8'));
    return m && typeof m.date === 'string' && fs.existsSync(path.join(dir, PACK)) ? m : null;
  } catch { return null; }
}

function loadPack(dir) {
  let text;
  try { text = zlib.gunzipSync(fs.readFileSync(path.join(dir, PACK))).toString('utf8'); } catch { return []; }
  const out = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try {
      const p = JSON.parse(line);
      if (typeof p.id === 'string' && typeof p.fen === 'string' && typeof p.moves === 'string' && Number.isFinite(p.rating) && Array.isArray(p.themes)) out.push(p);
    } catch { /* línea dañada: se omite */ }
  }
  return out;
}

function removePack(dir) {
  for (const f of [META, PACK]) fs.rmSync(path.join(dir, f), { force: true });
}

module.exports = { installPack, readMeta, loadPack, removePack, writeAtomic };

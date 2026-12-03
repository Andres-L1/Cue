// Ejercicios: base de problemas en disco (<dir>/puzzles.ndjson.gz + meta.json). Escritura atómica; ausente o dañada = sin base.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { StringDecoder } = require('string_decoder');

const PACK = 'puzzles.ndjson.gz', META = 'meta.json';
// Tope del texto descomprimido (la base prevista ocupa bastante menos): un .gz malicioso no agota la memoria.
const MAX_TEXT = 512 * 1024 * 1024;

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

// Asíncrona y por trozos (gunzip en stream): la carga de una base grande no bloquea el proceso principal.
// Ausente, dañada o mayor que `max` descomprimida = [].
async function loadPack(dir, max = MAX_TEXT) {
  const out = [];
  const take = (line) => {
    if (!line) return;
    try {
      const p = JSON.parse(line);
      if (typeof p.id === 'string' && typeof p.fen === 'string' && typeof p.moves === 'string' && Number.isFinite(p.rating) && Array.isArray(p.themes)) out.push(p);
    } catch { /* línea dañada: se omite */ }
  };
  try {
    await pipeline(fs.createReadStream(path.join(dir, PACK)), zlib.createGunzip(), async (source) => {
      const dec = new StringDecoder('utf8');
      let size = 0, rest = '';
      for await (const chunk of source) {
        size += chunk.length;
        if (size > max) throw new Error('La base supera el tamaño máximo.');
        const lines = (rest + dec.write(chunk)).split('\n');
        rest = lines.pop();
        lines.forEach(take);
      }
      take(rest + dec.end());
    });
  } catch { return []; }
  return out;
}

function removePack(dir) {
  for (const f of [META, PACK]) fs.rmSync(path.join(dir, f), { force: true });
}

module.exports = { installPack, readMeta, loadPack, removePack, writeAtomic };

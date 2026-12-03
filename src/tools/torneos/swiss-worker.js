// Torneos: el emparejamiento suizo en un hilo aparte (worker_threads), para no congelar el proceso principal
// con torneos grandes (300 jugadores × 11 rondas ≈ 9 s). El motor es puro: mismo resultado que en el hilo principal.
// Sin Electron, para poder probarlo con node.
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const E = require('./engine-adapter');

if (!isMainThread && workerData && workerData.swiss) {
  try { parentPort.postMessage({ ok: true, r: E.swissPair(workerData.t) }); } catch (e) { parentPort.postMessage({ ok: false, error: e.message }); }
}

// Empaquetado: un Worker no lee de app.asar; el hilo y el motor van en app.asar.unpacked (asarUnpack en package.json).
const workerFile = __filename.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');

// Resultado del hilo: { ok, r } o { ok: false, error } (fallo del motor); null si el hilo no ha podido arrancar.
function run(t) {
  return new Promise((resolve) => {
    let w;
    try { w = new Worker(workerFile, { workerData: { swiss: true, t } }); } catch { resolve(null); return; }
    w.once('message', resolve);
    w.once('error', () => resolve(null));
    w.once('exit', () => resolve(null)); // sin efecto si ya llegó el mensaje
  });
}

// Para m = generateRound de un suizo: calcula la ronda en el hilo y devuelve un motor que la entrega a applyMutation
// si el torneo sigue igual. Si cambió entre tanto o el hilo falló, ese motor empareja en el hilo principal como antes.
async function prepare(data, m) {
  const t = m && m.op === 'generateRound' && data.tournaments.find((x) => x.id === m.id);
  if (!t || t.format !== 'suizo') return null;
  const key = JSON.stringify(t);
  const res = await run(t);
  if (!res) return null;
  return {
    ...E,
    swissPair: (t2) => {
      if (JSON.stringify(t2) !== key) return E.swissPair(t2);
      if (!res.ok) throw new Error(res.error);
      return res.r;
    },
  };
}

module.exports = { prepare };

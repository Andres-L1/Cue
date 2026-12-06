// Las herramientas nuevas se registran de forma tolerante: una que falla no impide que el resto cargue.
const assert = require('assert');
const tools = require('../src/tools');

const ids = (role) => tools.list(role).map((m) => m.id);
for (const role of ['profesor', 'admin']) {
  assert.ok(ids(role).includes('ejercicios'), `${role} ve Ejercicios`);
  assert.ok(ids(role).includes('seguimiento'), `${role} ve Seguimiento`);
  assert.ok(ids(role).includes('crm') && ids(role).includes('torneos'), `${role} sigue viendo CRM y Torneos`);
}
assert.ok(!ids('cliente').includes('ejercicios') && !ids('cliente').includes('seguimiento'), 'el cliente no las ve');

const warn = console.warn; let warned = '';
console.warn = (m) => { warned += m; };
assert.strictEqual(tools.load('ejercicios', () => { throw new Error('roto'); }), null, 'una herramienta rota se omite');
console.warn = warn;
assert.ok(/ejercicios/.test(warned) && /roto/.test(warned), 'avisa del motivo');

// Todas se cargan igual: si el CRM falla al cargarse, el registro sigue con las demás y en el mismo orden.
{
  const crmManifest = require.resolve('../src/tools/crm/manifest');
  const indexPath = require.resolve('../src/tools');
  const saved = require.cache[crmManifest];
  delete require.cache[indexPath];
  require.cache[crmManifest] = { id: crmManifest, filename: crmManifest, loaded: true, get exports() { throw new Error('CRM roto'); } };
  console.warn = () => {};
  let fresh;
  try { fresh = require('../src/tools'); } finally { console.warn = warn; require.cache[crmManifest] = saved; delete require.cache[indexPath]; }
  assert.deepStrictEqual(fresh.list('admin').map((m) => m.id), ['teleprompter', 'board-video', 'carousel', 'seguimiento', 'ejercicios', 'torneos', 'carne']);
}
console.log('registro: OK');

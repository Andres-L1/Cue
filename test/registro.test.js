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
console.log('registro: OK');

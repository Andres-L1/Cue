// Utilidades comunes (src/shared/util.js): mismas salidas que las copias que sustituyen.
const assert = require('assert');
const U = require('../src/shared/util');

assert.strictEqual(U.todayISO(new Date(2026, 0, 5, 23, 59)), '2026-01-05', 'fecha local con ceros');
assert.match(U.todayISO(), /^\d{4}-\d{2}-\d{2}$/);
// Igual que el todayISO de crm/logic, torneos/logic y seguimiento/lichess (que se quedan por correr en la ventana).
const d = new Date(2026, 10, 29, 0, 30);
for (const m of ['../src/tools/crm/logic', '../src/tools/torneos/logic', '../src/tools/seguimiento/lichess']) assert.strictEqual(require(m).todayISO(d), U.todayISO(d), m);

assert.strictEqual(U.slug('Ána  Pérez Núñez!'), 'ana-perez-nunez');
assert.strictEqual(U.slug('¡¡¡'), '', 'sin alternativa → vacío');
assert.strictEqual(U.slug('¡¡¡', 'alumno'), 'alumno');
assert.strictEqual(U.slug('x'.repeat(50)).length, 40);
assert.throws(() => U.slug(5), TypeError, 'no convierte: quien acepta otros tipos pasa String()');

// Las envolturas de cada herramienta conservan su alternativa y su conversión.
const ej = require('../src/tools/ejercicios/documents');
assert.strictEqual(ej.slug('!!'), 'ficha');
assert.strictEqual(ej.slug(12), '12');
const to = require('../src/tools/torneos/documents');
assert.strictEqual(to.slug('Open de Otoño'), 'open-de-otono');
assert.strictEqual(to.slug('?'), 'torneo');

console.log('util OK');

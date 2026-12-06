// Lógica pura del launcher (src/launcher/logic.js) y forma de las novedades empaquetadas.
const assert = require('assert');
const L = require('../src/launcher/logic');
const NOVEDADES = require('../src/launcher/novedades');

// Botón principal: sin acceso, abriendo, error con reintento e inicio normal.
assert.deepStrictEqual(L.cta({ locked: true, reason: 'revoked' }), { label: 'Vincular cuenta', arrow: false, tone: 'bad', action: 'link', line: 'Sin acceso: tu acceso ya no está activo' });
assert.strictEqual(L.cta({ locked: true, reason: 'raro' }).line, 'Sin acceso: vincula tu cuenta de Chedex');
assert.strictEqual(L.cta({ locked: true, phase: 'busy' }).action, 'link', 'sin acceso manda aunque esté ocupado');
assert.deepStrictEqual(L.cta({ phase: 'busy', version: '1.7.5' }).label, 'Abriendo…');
assert.strictEqual(L.cta({ phase: 'busy' }).action, 'none');
const err = L.cta({ phase: 'error', error: 'Ya está abierta' });
assert.deepStrictEqual([err.label, err.action, err.tone, err.line], ['Reintentar', 'launch', 'bad', 'Ya está abierta']);
assert.strictEqual(L.cta({ phase: 'error' }).line, 'No se ha podido abrir la herramienta.');
const ok = L.cta({ phase: 'idle', version: '1.7.5', upd: 'none' });
assert.deepStrictEqual([ok.label, ok.arrow, ok.action, ok.line], ['Iniciar', true, 'launch', 'v1.7.5 · al día']);

// Pie: la versión no se pierde si falla la actualización; «al día» solo si el updater lo ha dicho.
assert.strictEqual(L.verLine('1.7.5', 'error'), 'v1.7.5');
assert.strictEqual(L.verLine('1.7.5', ''), 'v1.7.5');
assert.strictEqual(L.verLine('', 'none'), '');
assert.strictEqual(L.updLine('downloading'), 'Actualización pendiente');
assert.strictEqual(L.updLine('error'), 'Error al actualizar · se reintentará');
assert.strictEqual(L.updLine('none'), '');

// MB y velocidad; sin total no se inventa nada.
const MB = 1048576;
assert.strictEqual(L.sizeText(80.1 * MB), '80,1 MB');
assert.strictEqual(L.sizeText(undefined), '');
assert.strictEqual(L.progressText({ transferred: 12.3 * MB, total: 80.1 * MB, bytesPerSecond: 2.4 * MB }), '12,3 / 80,1 MB · 2,4 MB/s');
assert.strictEqual(L.progressText({ transferred: 0, total: MB }), '0,0 / 1,0 MB');
assert.strictEqual(L.progressText({ percent: 3 }), '');
assert.strictEqual(L.progressText(), '');

// «hace X».
const M = 60000;
assert.strictEqual(L.ago(30 * 1000), 'hace un momento');
assert.strictEqual(L.ago(-5000), 'hace un momento', 'reloj desfasado');
assert.strictEqual(L.ago(3 * M), 'hace 3 min');
assert.strictEqual(L.ago(125 * M), 'hace 2 h');
assert.strictEqual(L.ago(24 * 60 * M), 'hace 1 día');
assert.strictEqual(L.ago(72 * 60 * M), 'hace 3 días');

// Indicador de acceso.
const NOW = 1e12;
assert.deepStrictEqual(L.accessView({ state: 'ok', lastCheck: NOW - 3 * M }, NOW), { tone: 'ok', text: 'Acceso activo', when: 'comprobado hace 3 min' });
assert.strictEqual(L.accessView({ state: 'ok', offline: true }, NOW).text, 'Sin conexión: se comprobará');
assert.strictEqual(L.accessView({ state: 'locked', reason: 'revoked', lastCheck: NOW }, NOW).text, 'Acceso retirado');
assert.strictEqual(L.accessView({ state: 'locked', reason: 'offline' }, NOW).tone, 'bad');
assert.deepStrictEqual(L.accessView({ state: 'locked', reason: 'none', lastCheck: NOW }, NOW), { tone: 'bad', text: 'Sin vincular', when: '' });

// Novedades: una vez por versión.
assert.strictEqual(L.shouldShowNews(null, '1.7.5', NOVEDADES), true, 'primera vez (o actualización desde una versión sin novedades)');
assert.strictEqual(L.shouldShowNews('1.7.4', '1.7.5', NOVEDADES), true);
assert.strictEqual(L.shouldShowNews('1.7.5', '1.7.5', NOVEDADES), false);
assert.strictEqual(L.shouldShowNews(null, '', NOVEDADES), false, 'sin versión aún');
assert.strictEqual(L.shouldShowNews(null, '1.7.5', []), false);
assert.ok(NOVEDADES.length > 0);
for (const n of NOVEDADES) {
  assert.ok(n.version && n.etiqueta && n.titulo && /^\d{4}-\d{2}-\d{2}$/.test(n.fecha), JSON.stringify(n));
  assert.ok(!/carn[eé]/i.test(n.titulo), 'Carné aún no está publicada');
}

// Grupos de la barra lateral: Contenido, Profesores y, al final, Herramientas (solo admin) con los manifiestos reales.
const tools = require('../src/tools');
const groups = (role) => [...new Set(tools.list(role).map((m) => L.GROUPS[L.groupOf(m)].label))];
assert.deepStrictEqual(groups('admin'), ['Contenido', 'Profesores', 'Herramientas']);
assert.deepStrictEqual(groups('profesor'), ['Profesores']);
assert.deepStrictEqual(groups('cliente'), ['Contenido']);
assert.strictEqual(L.GROUPS[L.groupOf(tools.list('admin').find((m) => m.id === 'carne'))].label, 'Herramientas', 'Carné fuera de Profesores');
assert.strictEqual(L.groupOf({}), 2, 'sin roles: grupo final');

// Novedades 1.8.1: la primera (destacada) es de la versión actual del paquete y se muestra a quien venía de 1.8.0.
const pkg = require('../package.json');
assert.strictEqual(NOVEDADES[0].version, pkg.version);
assert.strictEqual(L.shouldShowNews('1.8.0', pkg.version, NOVEDADES), true);
assert.strictEqual(L.shouldShowNews(pkg.version, pkg.version, NOVEDADES), false);
assert.ok(NOVEDADES.some((n) => n.version === '1.8.0'), 'se conservan las de 1.8.0');

console.log('launcher-logic: OK');

// ChedexUI.busy y viewIn (src/shared/ui.js, idéntico al del móvil). Sin DOM real: elemento mínimo simulado.
const assert = require('assert');

function fakeEl() {
  const attrs = new Map(), classes = new Set();
  return {
    disabled: false, isConnected: true, offsetWidth: 0,
    setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k),
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    focus() {},
  };
}
global.window = {};
global.document = { activeElement: null, body: {} };
require('../src/shared/ui.js');
const { busy, viewIn } = global.window.ChedexUI;
const idle = (b) => !b.disabled && !b.hasAttribute('aria-busy') && !b.classList.contains('is-busy');

(async () => {
  // Ocupado mientras corre fn; restaura y devuelve su resultado.
  const b = fakeEl();
  let release;
  const p = busy(b, () => new Promise((r) => { release = r; }));
  assert.ok(b.disabled && b.getAttribute('aria-busy') === 'true' && b.classList.contains('is-busy'));
  // Segunda llamada mientras está ocupado: no ejecuta fn.
  let second = 0;
  assert.strictEqual(await busy(b, () => { second++; }), undefined);
  assert.strictEqual(second, 0);
  release(7);
  assert.strictEqual(await p, 7);
  assert.ok(idle(b));

  // fn que lanza (síncrona o asíncrona): restaura y propaga el error.
  await assert.rejects(busy(b, () => { throw new Error('falla'); }), /falla/);
  assert.ok(idle(b));
  await assert.rejects(busy(b, async () => { throw new Error('falla2'); }), /falla2/);
  assert.ok(idle(b));

  // Botón desconectado durante fn: no falla. Disabled previo: se conserva.
  await busy(b, () => { b.isConnected = false; });
  assert.ok(idle(b));
  const d = fakeEl(); d.disabled = true;
  await busy(d, () => {});
  assert.ok(d.disabled && !d.classList.contains('is-busy'));

  // viewIn pone la clase de entrada.
  const v = fakeEl();
  assert.strictEqual(viewIn(v), v);
  assert.ok(v.classList.contains('view-in'));
  assert.strictEqual(viewIn(null), null);

  console.log('ui-busy: OK');
})().catch((e) => { console.error(e); process.exit(1); });

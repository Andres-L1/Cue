// Arnés de interfaz de Seguimiento. Uso: node_modules\.bin\electron test/ui/seguimiento.ui.js [--update]
// Sin red: fetch del proceso principal queda bloqueado y el recorrido no pulsa «Actualizar».
const T = require('./lib.js').setup('seguimiento');
const path = require('path'), fs = require('fs');

let netCalls = 0;
globalThis.fetch = async () => { netCalls++; throw new Error('sin red en el arnés'); };

// Fechas relativas a hoy (misma regla que SeguimientoLogic.todayISO: fecha local).
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const TODAY = ago(0);
const cache = (username, pts) => ({
  username, fetchedAt: new Date().toISOString(),
  history: { blitz: pts.map(([n, rating]) => ({ date: ago(n), rating })) },
  user: { username, closed: false, perfs: { blitz: { rating: pts[pts.length - 1][1], games: 200, prov: false } } },
});

fs.mkdirSync(path.join(T.userData, 'crm'));
fs.writeFileSync(path.join(T.userData, 'crm', 'crm.json'), JSON.stringify({ version: 1, students: [
  { id: 'a', name: 'Ana Activa', lichess: 'ana_activa' },
  { id: 'b', name: 'Bruno Inactivo', lichess: 'bruno_x' },
  { id: 'c', name: 'Carla Cae', lichess: 'carla_c' },
  { id: 'd', name: 'Diego Sincaché', lichess: 'diego_d' },
  { id: 'e', name: 'Eva Sinusuario' }] }));
fs.mkdirSync(path.join(T.userData, 'seguimiento'));
fs.writeFileSync(path.join(T.userData, 'seguimiento', 'seguimiento.json'), JSON.stringify({
  version: 1, manual: [], lichess: {},
  cache: {
    'crm:a': cache('ana_activa', [[90, 1400], [60, 1430], [30, 1460], [2, 1500]]), // sube +40 en 30 días
    'crm:b': cache('bruno_x', [[120, 1300], [30, 1300]]), // 30 días sin jugar
    'crm:c': cache('carla_c', [[40, 1700], [10, 1660], [1, 1640]]), // cae −60
  },
  goals: { 'crm:a': { perf: 'blitz', target: 1600, by: ago(-60), start: 1400, setAt: ago(10) } },
}));

T.run(async () => {
  const { ok, wait, until, H } = T;
  const win = await T.openTool('src/tools/seguimiento/index.js');
  const u = T.ui(win);
  const order = () => u.js(`[...document.querySelectorAll('.people tbody tr')].map((tr) => tr.dataset.id).join(',')`);
  const noToasts = () => u.js(`document.querySelectorAll('.toast').forEach((e) => e.remove())`);

  ok(await u.js(`typeof window.require === 'undefined' && typeof window.SeguimientoLogic === 'object'`), 'sin require en la página y SeguimientoLogic cargado');
  ok(await until(async () => (await u.count('.people tbody tr')) === 5), 'lista: 5 alumnos');

  // Columnas nuevas.
  const heads = await u.texts('.people thead th');
  ok(heads.includes('Última partida') && heads.includes('Objetivo'), 'columnas Última partida y Objetivo');
  ok(await u.js(`document.querySelector('tr[data-id="crm:b"] td.last').textContent === 'hace 30 días' && document.querySelector('tr[data-id="crm:a"] td.last').textContent === 'hace 2 días'`), 'última partida: «hace N días»');
  ok(await u.js(`document.querySelector('tr[data-id="crm:a"] .goal-mini').textContent.includes('50 %')`), 'objetivo: mini barra al 50 %');
  ok(!(await u.has('tr[data-id="crm:b"] .goal-mini')), 'objetivo vacío si no hay');

  // Alertas.
  ok((await u.texts('tr[data-id="crm:b"] .pill.alert'))[0] === 'Sin jugar 30 días', 'alerta: sin jugar');
  ok((await u.texts('tr[data-id="crm:c"] .pill.alert'))[0] === '−60 en 30 días · Blitz', 'alerta: caída');
  ok(!(await u.has('tr[data-id="crm:a"] .pill.alert')), 'sin alerta para quien sube');
  ok(await u.js(`(() => { const b = document.querySelector('.brand'), t = document.querySelector('.brand .tag').getBoundingClientRect(); return t.right <= b.getBoundingClientRect().right + 0.5; })()`), 'la etiqueta SEGUIMIENTO cabe en la barra lateral');
  if (process.env.SHOT) fs.writeFileSync(path.join(process.env.SHOT, 'lista.png'), (await require('electron').BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG());
  ok((await u.texts('[data-k="only-alerts"]'))[0] === '2 alumnos con alertas', 'resumen: 2 alumnos con alertas');
  await u.k('only-alerts');
  ok((await order()) === 'crm:b,crm:c', 'filtro de alertas: ' + await order());
  await u.k('only-alerts');
  ok(await u.count('.people tbody tr') === 5, 'filtro quitado');

  // Orden.
  for (const [k, want] of [['elo', 'crm:c,crm:a,crm:b,crm:d,crm:e'], ['up', 'crm:a,crm:b,crm:c,crm:d,crm:e'], ['down', 'crm:c,crm:b,crm:a,crm:d,crm:e'],
    ['idle', 'crm:b,crm:a,crm:c,crm:d,crm:e'], ['name', 'crm:a,crm:b,crm:c,crm:d,crm:e']]) {
    await u.k('sort-' + k);
    ok((await order()) === want, `orden ${k}: ${await order()}`);
  }

  // Modalidad General (primera opción): solo blitz → mismo ELO; las alertas no se duplican.
  ok((await u.texts('[data-k^="perf-"]'))[0] === 'General', 'lista: General es la primera modalidad');
  await u.k('perf-general');
  ok(await u.js(`document.querySelector('tr[data-id="crm:a"] .elo').textContent === '1500'`), 'lista General: ELO de Ana');
  ok((await u.texts('tr[data-id="crm:c"] .pill.alert')).length === 1, 'lista General: una sola alerta de caída');
  await u.k('perf-blitz');

  // Informe de clase.
  ok(await u.js(`!document.querySelector('[data-k="class-pdf"]').disabled`), 'informe de clase: habilitado');
  H.nextSave = path.join(T.out, 'clase.pdf');
  await u.k('class-pdf'); await u.clickText('dialog[open] button', 'Guardar PDF');
  await until(() => fs.existsSync(H.nextSave) && fs.statSync(H.nextSave).size > 1000, 15000);
  ok(fs.existsSync(H.nextSave) && fs.readFileSync(H.nextSave).slice(0, 4).toString() === '%PDF', 'informe de clase: PDF guardado');
  H.nextSave = null;
  await wait(300); await noToasts();

  // Detalle: objetivo existente, comparar.
  await u.k('open-crm:a');
  ok((await u.texts('#viewTitle'))[0] === 'Ana Activa', 'detalle de Ana');
  // Progreso mensual (blitz): meses desde el del primer punto (hace 90 días) hasta el actual, el actual «en curso» con 1500.
  const ym = (n) => ago(n).slice(0, 7);
  const months = [...new Set([0, 2, 30, 60, 90].map(ym))];
  if (process.env.SHOT) { await wait(300); fs.writeFileSync(path.join(process.env.SHOT, 'detalle.png'), (await require('electron').BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG()); }
  ok(!(await u.has('[data-k="monthly"]')), 'mensual: no hay panel aparte debajo');
  await u.k('range--1');
  ok((await u.texts('[data-k="monthly"] h2'))[0] === 'Blitz · progreso mensual', 'progreso mensual: título con la modalidad');
  ok((await u.js(`[...document.querySelectorAll('[data-k^="month-"]')].map((tr) => tr.dataset.k.slice(6)).join(',')`)) === months.join(','), 'progreso mensual: meses ' + months.join(','));
  ok(await u.js(`(() => { const td = document.querySelectorAll('[data-k="month-${ym(0)}"] td'); return td[0].textContent.includes('en curso') && td[1].textContent === '1500'; })()`), 'progreso mensual: mes en curso con ELO 1500');
  ok(!T.errs.length, 'progreso mensual: sin errores de consola');
  await u.k('perf-rapid');
  ok((await u.texts('[data-k="monthly"] p'))[0] === 'Todavía no hay partidas de rápidas.' && !(await u.has('[data-k^="month-"]')), 'progreso mensual: sin datos → mensaje');
  await u.k('perf-blitz');
  ok(!(await u.has('[data-k="compare"]')) && (await u.has('.stats')), 'mensual: sin comparar y con tarjetas');
  await u.k('range-182');
  ok((await u.has('.chart svg')) && !(await u.has('[data-k="monthly"]')), 'volver a 6 meses: gráfica y sin tabla mensual');
  ok((await u.texts('[data-k="goal-status"]'))[0].startsWith('Faltan 100 puntos'), 'panel de objetivo: ' + (await u.texts('[data-k="goal-status"]'))[0]);
  const paths = () => u.count('.chart svg path');
  const base = await paths();
  await u.setVal('[data-k="compare"]', 'avg'); await wait(200);
  ok((await paths()) > base && (await u.texts('[data-k="legend"] span')).includes('Media de la clase'), 'comparar con la media: trazo extra y leyenda');
  await u.setVal('[data-k="compare"]', 'crm:c'); await wait(200);
  ok((await paths()) > base && (await u.texts('[data-k="legend"] span')).includes('Carla Cae'), 'comparar con otro alumno: trazo extra y leyenda');
  ok(!(await u.js(`[...document.querySelectorAll('[data-k="compare"] option')].some((o) => o.value === 'crm:a' || o.value === 'crm:d')`)), 'comparar: ni él mismo ni alumnos sin datos');
  ok(!(await u.has('[data-k="general-hint"]')), 'detalle: sin nota de General en blitz');
  await u.k('perf-general');
  ok((await u.texts('[data-k="general-hint"]'))[0] === 'Media de bala, blitz, rápidas y clásicas; no incluye problemas.', 'detalle General: nota');
  ok((await u.texts('.stat.accent b'))[0] === '1500' && (await u.texts('.chart-panel h2'))[0].startsWith('General'), 'detalle General: ELO y gráfica');
  ok(await u.js(`document.querySelector('[data-k="compare"]').value === 'crm:c'`), 'detalle General: comparar sigue con Carla');
  await u.k('perf-blitz');

  // Cambiar de alumno restablece «Nadie»; poner y quitar objetivo.
  await u.k('back'); await u.k('open-crm:b');
  ok(await u.js(`document.querySelector('[data-k="compare"]').value === 'none'`) && !(await u.has('[data-k="legend"]')), 'comparar vuelve a «Nadie» al cambiar de alumno');
  ok(!(await u.has('[data-k="goal-status"]')) && (await u.texts('[data-k="goal-set"]'))[0] === 'Poner objetivo', 'sin objetivo: botón Poner objetivo');
  await u.k('goal-set');
  await u.setVal('dialog[open] input[type="number"]', '50');
  await u.setVal('dialog[open] input[type="date"]', ago(-30));
  await u.clickText('dialog[open] button', 'Guardar');
  ok(await u.dlg() && (await u.texts('dialog[open] .field-msg')).includes('Un número entero de 100 a 3500.'), 'objetivo: valida el ELO');
  await u.setVal('dialog[open] input[type="number"]', '1400');
  await u.clickText('dialog[open] button', 'Guardar');
  ok(await until(async () => !(await u.dlg()) && await u.has('[data-k="goal-status"]')), 'objetivo puesto');
  ok(await u.has('[data-k="goal-clear"]') && (await u.texts('.goal-panel dd')).includes('1400'), 'panel muestra el objetivo nuevo');
  await noToasts();
  await u.k('goal-clear'); await u.clickText('dialog[open] button', 'Quitar'); await wait(400);
  ok(!(await u.has('[data-k="goal-status"]')) && !(await u.has('[data-k="goal-clear"]')), 'objetivo quitado');
  const saved = JSON.parse(fs.readFileSync(path.join(T.userData, 'seguimiento', 'seguimiento.json'), 'utf8'));
  ok(saved.goals && !saved.goals['crm:b'] && saved.goals['crm:a'] && saved.goals['crm:a'].target === 1600, 'archivo: objetivo de Bruno quitado, el de Ana intacto');

  ok(netCalls === 0, 'sin llamadas a Lichess');
  ok(TODAY === (await u.js('window.SeguimientoLogic.todayISO()')), 'misma fecha de hoy en arnés e interfaz');
  T.snapshot({ 'window.seguimiento': await u.apiKeys('seguimiento'), 'window.SeguimientoLogic': await u.apiKeys('SeguimientoLogic') });
});

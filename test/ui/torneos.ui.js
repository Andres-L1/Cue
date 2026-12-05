// Arnés de interfaz de Torneos. Uso: node_modules\.bin\electron test/ui/torneos.ui.js [--update]
const T = require('./lib.js').setup('torneos');
const path = require('path'), fs = require('fs');
const { BrowserWindow } = require('electron');

// CRM de ejemplo en el userData temporal (para «Añadir alumnos del CRM»).
fs.mkdirSync(path.join(T.userData, 'crm'));
fs.writeFileSync(path.join(T.userData, 'crm', 'crm.json'), JSON.stringify({ version: 1, students: [
  { id: 'a', name: 'Irene Gómez', level: '1200' }, { id: 'b', name: 'Pablo Núñez', level: 'Principiante' }] }));

T.run(async () => {
  const { ok, wait, until, H } = T;
  const win = await T.openTool('src/tools/torneos/index.js');
  const u = T.ui(win);
  const title = async () => (await u.texts('#viewTitle'))[0];
  const results = async (n, picks) => { await u.k(`mesa-${n}-1`); for (const p of picks) await u.key(p); };

  ok(await u.js(`typeof window.require === 'undefined' && typeof window.TorneosLogic === 'object'`), 'sin require en la página y TorneosLogic cargado');
  ok(await u.has('[data-k="nav-inicio"]') && await u.has('[data-k="nav-asistente"]'), 'inicio: navegación');

  // Asistente: los 4 pasos.
  const wizard = async (name, format) => {
    await u.k('nav-asistente');
    ok(await u.has('[data-k="wz-s0"]') && await u.has('[data-k="wz-name"]'), `asistente «${name}» paso 1: nombre`);
    await u.k('wz-name'); await u.type(name);
    await u.k('wz-next');
    ok(await u.has('[data-k="wz-date"]') && await u.has('[data-k="wz-place"]'), 'paso 2: cuándo y dónde');
    await u.setVal('[data-k="wz-date"]', '2026-12-20'); await u.setVal('[data-k="wz-time"]', '17:30'); await u.setVal('[data-k="wz-place"]', 'Club de prueba');
    await u.k('wz-next');
    ok(await u.has('[data-k="format-suizo"]') && await u.has('[data-k="pace-blitz"]'), 'paso 3: formato y ritmo');
    await u.k('format-' + format); await u.k('pace-blitz');
    await u.k('wz-next');
    ok((await u.texts('[data-k="wz-step-title"]'))[0].startsWith('4.'), 'paso 4: duración');
    if (format === 'suizo') await u.setVal('[data-k="wz-rounds"]', '3');
    if (format === 'liga') ok(await u.has('[data-k="wz-two"]'), 'liga: opción a dos partidas');
    ok((await u.texts('.poster-title'))[0] === name, 'cartel en vivo con el nombre');
    await u.k('wz-next');
    ok(await until(async () => (await title()) === name), 'torneo creado: ' + await title());
  };
  const addPlayers = async (people) => {
    for (const [n, r] of people) { await u.k('np-name'); await u.type(n); if (r) { await u.k('np-rating'); await u.type(r); } await u.key('Return'); await wait(200); }
  };

  const noToasts = () => u.js(`document.querySelectorAll('.toast').forEach((e) => e.remove())`);

  // Validaciones del asistente y cancelar.
  await u.k('nav-asistente');
  await u.k('wz-next');
  ok((await u.texts('#wzError'))[0] === 'Ponle un nombre al torneo.' && await u.js(`document.querySelector('[data-k="wz-name"]').getAttribute('aria-invalid') === 'true'`), 'asistente: nombre obligatorio');
  await u.k('wz-name'); await u.type('Borrador'); await u.k('wz-next'); await u.k('wz-next');
  await u.k('pace-otro'); await u.setVal('[data-k="wz-min"]', '0');
  ok((await u.texts('#wzEst'))[0].startsWith('Cada ronda dura unos'), 'asistente: estimación con ritmo propio');
  await u.k('wz-next');
  ok((await u.texts('#wzError'))[0] === 'Los minutos van de 1 a 300.', 'asistente: minutos fuera de rango');
  await u.k('wz-back');
  ok((await u.texts('[data-k="wz-step-title"]'))[0].startsWith('2.'), 'asistente: atrás');
  await u.k('wz-cancel'); await u.clickText('dialog[open] button', 'Salir'); await wait(300);
  ok((await title()) === 'Mis torneos', 'asistente: cancelar con confirmación');

  // ---- Suizo de 6 jugadores, 3 rondas ----
  await wizard('Abierto de prueba Ñandú', 'suizo');
  await u.k('tab-jugadores');
  await addPlayers([['José Pérez', '1850'], ['Lucía Muñoz', '1720'], ['Álvaro Núñez', '1600'], ['Sofía García', '1550'], ['Hugo Ruiz', ''], ['Noemí Sáez', '1450']]);
  ok(await u.count('.tbl tbody tr') === 6, 'jugadores: 6 en la tabla');
  await u.k('np-crm'); await wait(500);
  ok(await u.count('dialog[open].crm-dlg .crm-st') === 2, 'diálogo de alumnos del CRM con 2 alumnos');
  await u.key('Escape'); await wait(300);
  ok(!(await u.dlg()), 'Esc cierra el diálogo del CRM');

  await u.k('act-gen');
  ok(await until(async () => (await u.count('.mesa')) >= 3), 'rondas: ronda 1 generada');
  await results(1, ['1', 'x', '2']);
  for (const n of [2, 3]) {
    if (n === 2) { // los dos botones de generar a la vez (cabecera y «Generar ronda 2»): una sola ronda, sin diálogo de pendientes
      await u.js(`(() => { const a = document.querySelector('[data-k="act-gen"]'), b = document.querySelector('[data-k="r-next"]'); a.click(); b.click(); })(), 0`);
      await wait(800);
      ok(await until(async () => (await u.count('[data-k^="mesa-2-"]')) >= 3) && !(await u.count('[data-k^="mesa-3-"]')) && !(await u.dlg()), 'generar con los dos botones a la vez: una sola ronda');
    } else await u.k('r-next');
    await wait(400);
    ok(await until(async () => (await u.count(`[data-k^="mesa-${n}-"]`)) >= 3), `rondas: ronda ${n} generada`);
    await results(n, ['1', '2', 'x']);
  }
  // Deshacer la ronda 3 y volver a generarla.
  await noToasts();
  await u.k('r-undo'); await u.clickText('dialog[open] button', 'Deshacer ronda'); await wait(500);
  ok(await u.count('[data-k^="rs-"]') === 2 && await u.has('[data-k="r-next"]'), 'rondas: ronda 3 deshecha');
  await u.k('r-next'); await wait(400);
  ok(await until(async () => (await u.count('[data-k^="mesa-3-"]')) >= 3), 'rondas: ronda 3 generada de nuevo');
  await results(3, ['1', '2', 'x']);
  ok(await u.count('[data-k^="rs-"]') === 3, 'rondas: selector con 3 rondas');
  // Editar datos con rondas: formato bloqueado.
  await u.k('act-edit');
  ok((await title()) === 'Editar torneo', 'editar: asistente en modo edición');
  await u.k('wz-s2');
  ok(await u.js(`document.querySelectorAll('input[name="format"]:disabled').length === 3`), 'editar: formato bloqueado con rondas');
  await u.k('wz-s3');
  ok((await u.texts('[data-k="wz-next"]'))[0] === 'Guardar cambios', 'editar: botón Guardar cambios');
  await u.k('wz-next');
  ok(await until(async () => (await title()) === 'Abierto de prueba Ñandú'), 'editar: datos guardados');
  await u.k('tab-clasificacion');
  ok(await u.count('table.standings tbody tr') === 6, 'clasificación: 6 filas');
  ok(!(await u.has('[data-k="tab-cuadro"]')), 'suizo: sin pestaña Cuadro');

  // Proyección (sin cuenta atrás).
  await u.k('tab-proyeccion');
  ok(await u.has('[data-k="pj-open"]'), 'proyección: botón abrir');
  await u.k('pj-open');
  let proj;
  ok(await until(() => (proj = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('projection'))) && !proj.webContents.isLoading()), 'ventana de proyección abierta');
  await wait(800);
  const p = T.ui(proj);
  await u.k('pm-ronda'); await wait(500);
  ok(await until(async () => (await p.texts('#name'))[0] === 'Abierto de prueba Ñandú' && (await p.count('#stage *')) > 3), 'proyección: nombre y ronda en pantalla');
  await u.k('pm-clasificacion'); await u.k('pt-claro'); await wait(500);
  await u.k('pt-oscuro');
  // Cuenta atrás: empezar, pausar, reiniciar.
  await u.k('tm-start'); await wait(1500);
  ok(await u.has('[data-k="tm-pause"]') && /^\d+:\d\d$/.test((await u.texts('[data-timer]'))[0]), 'cuenta atrás: en marcha');
  await u.k('tm-pause'); await wait(300);
  ok((await u.texts('[data-k="tm-start"]'))[0] === 'Seguir', 'cuenta atrás: pausada');
  await u.k('tm-reset'); await wait(300);
  ok((await u.texts('[data-k="tm-start"]'))[0] === 'Empezar', 'cuenta atrás: reiniciada');
  const projKeys = await p.apiKeys('proyeccion');
  proj.close(); await wait(400);

  // Exportar: PDF, CSV y copia.
  await u.k('tab-exportar');
  await u.js(`(() => { const e = document.querySelector('[data-k="x-open"]'); if (e.checked) e.click(); })()`);
  for (const [dk, file] of [['x-cartel', 'cartel.pdf'], ['x-mesas', 'mesas.pdf'], ['x-clas', 'clasificacion.pdf'], ['x-acta', 'acta.pdf']]) {
    H.nextSave = path.join(T.out, file); await u.k(dk);
    await until(() => fs.existsSync(H.nextSave) && fs.statSync(H.nextSave).size > 1000, 15000);
    ok(fs.existsSync(H.nextSave) && fs.readFileSync(H.nextSave).slice(0, 4).toString() === '%PDF', `exportar: ${file}`);
  }
  H.nextSave = path.join(T.out, 'clas.csv'); await u.k('x-csv'); await until(() => fs.existsSync(H.nextSave));
  ok(fs.existsSync(H.nextSave) && fs.readFileSync(H.nextSave, 'utf8').includes('José Pérez'), 'exportar: CSV');
  H.nextSave = path.join(T.out, 'copia.json'); await u.k('bk-exp'); await until(() => fs.existsSync(H.nextSave));
  ok(fs.existsSync(H.nextSave), 'copias: exportar copia');
  H.nextSave = null;
  await u.js(`document.querySelectorAll('.toast').forEach((e) => e.remove())`); // los avisos pueden tapar el botón del diálogo
  await u.k('act-close'); await u.clickText('dialog[open] button', 'Cerrar torneo'); await wait(500);
  ok(await u.has('[data-k="act-reopen"]'), 'torneo cerrado (botón Reabrir)');

  // Inicio: tarjeta y copias; importar la copia exportada.
  await u.k('nav-inicio'); await wait(300);
  ok(await u.count('.tcard') === 1, 'inicio: 1 tarjeta de torneo');
  ok(await u.count('[data-k^="bk-previa"], [data-k^="bk-diaria"], [data-k^="bkd-"]') > 0, 'inicio: lista de copias');
  H.nextOpen = path.join(T.out, 'copia.json');
  await u.k('bk-imp'); await u.clickText('dialog[open] button', 'Elegir archivo'); await wait(800);
  ok(await u.count('.tcard') === 1, 'copia importada');
  H.nextOpen = null;

  // ---- Eliminatoria: pestaña Cuadro ----
  await wizard('Eliminatoria de prueba', 'eliminatoria');
  await addPlayers([['Ana Uno', '1500'], ['Bea Dos', '1400'], ['Carla Tres', '1300'], ['Dani Cuatro', '1200']]);
  await u.k('act-gen');
  ok(await until(async () => (await u.count('.mesa')) >= 2), 'eliminatoria: ronda 1 generada');
  await noToasts();
  await u.k('mesa-1-1'); await u.key('x'); await wait(200);
  ok((await u.texts('.toast')).some((x) => x.includes('cada mesa necesita un ganador')), 'eliminatoria: sin tablas');
  await results(1, ['1', '1']);
  await u.k('tab-cuadro');
  ok(await u.has('.bracket'), 'cuadro visible');

  // ---- Liga de 3 y doble eliminatoria de 4 ----
  await wizard('Liga de prueba', 'liga');
  await addPlayers([['Eva Uno', '1500'], ['Fran Dos', '1400'], ['Gema Tres', '1300']]);
  await u.k('act-gen');
  ok(await until(async () => (await u.count('.mesa')) >= 2), 'liga: ronda 1 generada (con descanso)');
  ok(!(await u.has('[data-k="tab-cuadro"]')) && !(await u.has('[data-k="np-name"]')), 'liga: sin Cuadro y sin altas tras empezar');
  await wizard('Doble de prueba', 'doble-ko');
  await addPlayers([['Ana Uno', '1500'], ['Bea Dos', '1400'], ['Carla Tres', '1300'], ['Dani Cuatro', '1200']]);
  await u.k('act-gen');
  ok(await until(async () => (await u.count('.mesa')) >= 2), 'doble eliminatoria: ronda 1 generada');
  await results(1, ['1', '1']);
  await u.k('tab-cuadro');
  ok(await u.has('.bracket') && (await u.texts('.panel h2')).includes('Cuadro de ganadores'), 'doble eliminatoria: cuadro de ganadores');

  T.snapshot({ 'window.torneos': await u.apiKeys('torneos'), 'window.proyeccion': projKeys, 'window.TorneosLogic': await u.apiKeys('TorneosLogic') });
});

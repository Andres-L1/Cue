// Arnés del selector de fecha y hora (src/shared/picker.js) dentro de un form() de ChedexUI.
// Uso: node_modules\.bin\electron test/ui/picker.ui.js   (SHOT=<carpeta> guarda capturas del popup de fecha y de hora)
const T = require('./lib.js').setup('picker');
const path = require('path'), fs = require('fs');

T.run(async () => {
  const { ok, wait } = T;
  const win = await T.openTool('src/tools/seguimiento/index.js'); // carga ui.js, select.js y picker.js
  win.focus();
  const u = T.ui(win);
  const shot = async (name) => { if (process.env.SHOT) fs.writeFileSync(path.join(process.env.SHOT, name), (await win.webContents.capturePage()).toPNG()); };
  const val = (i) => u.js(`document.querySelectorAll('dialog[open] input')[${i}].value`);
  const isOpen = () => u.js(`!!document.querySelector('.cp-pop:not([hidden])')`);
  const focused = () => u.js(`document.activeElement && document.activeElement.classList.contains('cp-button') ? document.activeElement.textContent : ''`);

  await u.js(`window.__v = null; window.ChedexUI.form({ title: 'Prueba de fecha y hora', fields: [
    { name: 'd', label: 'Fecha', type: 'date', half: true, min: '2026-11-10', required: 'Elige la fecha.' },
    { name: 't', label: 'Hora', type: 'time', half: true, required: 'Elige la hora.' }],
    values: { d: '2026-11-15', t: '10:32' }, preview: (v) => v.d + ' ' + v.t,
    onSubmit: (v) => { window.__v = v; return { ok: true }; } })`);
  await wait(300);
  ok(await u.dlg(), 'formulario abierto');
  ok(await u.js(`[...document.querySelectorAll('dialog[open] input')].every((i) => i.hidden)`), 'inputs nativos ocultos');
  ok(JSON.stringify(await u.texts('dialog[open] .cp-button')) === '["15/11/2026","10:32"]', 'botones muestran dd/mm/aaaa y HH:MM');
  ok(await u.js(`(() => { const b = document.querySelectorAll('dialog[open] .cp-button'); return b[0].getAttribute('aria-label') === 'Fecha' && b[1].getAttribute('aria-label') === 'Hora' && b[0].getAttribute('role') === 'combobox'; })()`), 'aria-label y role del botón');

  // ---------- Fecha con ratón ----------
  await u.click('dialog[open] .cp-button', 0);
  ok(await isOpen(), 'fecha: abre con clic');
  ok(await u.js(`(() => { const p = document.querySelector('.cp-pop:not([hidden])'), r = p.getBoundingClientRect();
    const inView = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return inView && p.closest('dialog[open]') && p.contains(top); })()`), 'fecha: popup visible dentro del diálogo, sin recortes ni tapado');
  ok((await u.texts('.cp-title'))[0] === 'Noviembre de 2026', 'fecha: mes en español');
  ok(JSON.stringify(await u.texts('.cp-grid th')) === '["L","M","X","J","V","S","D"]', 'fecha: semana desde lunes');
  ok(await u.js(`document.querySelector('.cp-day[aria-selected="true"]').id.endsWith('-2026-11-15')`), 'fecha: día seleccionado marcado');
  ok(await u.js(`document.querySelector('[id$="-2026-11-05"]').getAttribute('aria-disabled') === 'true'`), 'fecha: días antes de min deshabilitados');
  await shot('picker-fecha.png');
  await u.click('[id$="-2026-11-05"]');
  ok((await val(0)) === '2026-11-15' && await isOpen(), 'fecha: clic en día < min no cambia nada');
  await u.click('[id$="-2026-11-20"]');
  ok((await val(0)) === '2026-11-20' && !(await isOpen()), 'fecha: clic elige 2026-11-20 y cierra');
  ok((await u.texts('dialog[open] .preview'))[0] === '2026-11-20 10:32', 'fecha: input/change llegan a form() (vista previa)');
  ok((await u.texts('dialog[open] .cp-button'))[0] === '20/11/2026', 'fecha: botón actualizado');

  // ---------- Fecha con teclado ----------
  await u.js(`document.querySelectorAll('dialog[open] .cp-button')[0].focus()`);
  await u.key('Down');
  ok(await isOpen(), 'fecha: ↓ abre');
  await u.key('Escape');
  ok(!(await isOpen()) && await u.dlg() && (await focused()) === '20/11/2026', 'fecha: Esc cierra el popup, no el diálogo, y el foco sigue en el botón');
  await u.key('Down'); await u.key('Right'); await u.key('Down'); await u.key('PageDown');
  ok(await u.js(`document.querySelector('.cp-day.active').id.endsWith('-2026-12-28')`), 'fecha: → ↓ AvPág mueven el día (28/12/2026)');
  await u.key('Return');
  ok((await val(0)) === '2026-12-28' && !(await isOpen()), 'fecha: Enter elige 2026-12-28');
  await u.key('Down'); await u.key('PageUp'); await u.key('PageUp');
  ok(await u.js(`document.querySelector('.cp-day.active').id.endsWith('-2026-11-10')`), 'fecha: el teclado no baja de min');
  await u.key('Escape');

  // ---------- Hora con ratón ----------
  await u.click('dialog[open] .cp-button', 1);
  ok(await isOpen(), 'hora: abre con clic');
  ok(await u.js(`[...document.querySelectorAll('.cp-col')[1].children].map((l) => l.textContent).join() === '00,05,10,15,20,25,30,32,35,40,45,50,55'`), 'hora: minutos de 5 en 5 + el 32 actual conservado');
  ok(await u.js(`document.querySelectorAll('.cp-col')[0].children.length === 24`), 'hora: 24 horas');
  ok(await u.js(`(() => { const p = document.querySelector('.cp-pop:not([hidden])'), r = p.getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0 && p.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 20)); })()`), 'hora: popup visible dentro del diálogo');
  await shot('picker-hora.png');
  await u.click('[id$="-h14"]');
  ok((await val(1)) === '14:32' && await isOpen(), 'hora: clic en hora → 14:32, sigue abierto');
  await u.click('[id$="-m45"]');
  ok((await val(1)) === '14:45' && !(await isOpen()), 'hora: clic en minuto → 14:45 y cierra');

  // ---------- Hora con teclado ----------
  await u.js(`document.querySelectorAll('dialog[open] .cp-button')[1].focus()`);
  await u.key('Down'); await u.key('Down'); await u.key('Right'); await u.key('Down'); await u.key('Return');
  ok((await val(1)) === '15:50' && !(await isOpen()), 'hora: ↓ ↓ → ↓ Enter → 15:50');
  await u.key('Down');
  await u.key('Escape');
  ok(!(await isOpen()) && await u.dlg() && (await focused()) === '15:50', 'hora: Esc cierra y devuelve el foco');

  // ---------- Cierre por clic fuera y scroll ----------
  await u.click('dialog[open] .cp-button', 0);
  await u.click('dialog[open] h2');
  ok(!(await isOpen()), 'clic fuera cierra');
  await u.click('dialog[open] .cp-button', 0);
  await u.js(`document.querySelector('dialog[open]').dispatchEvent(new Event('scroll'))`); await wait(100);
  ok(!(await isOpen()), 'scroll cierra');

  // ---------- Validación: aria-invalid y foco en el botón ----------
  await u.setVal('dialog[open] input[type=time]', '');
  ok((await u.texts('dialog[open] .cp-button'))[1] === '--:--', 'hora vacía: marcador');
  await u.js(`document.querySelector('dialog[open] button[type=submit]').click()`); await wait(200);
  ok(await u.js(`(() => { const b = document.querySelectorAll('dialog[open] .cp-button')[1]; return b.getAttribute('aria-invalid') === 'true' && document.activeElement === b; })()`), 'validación: aria-invalid y foco en el botón de hora');
  ok((await u.texts('dialog[open] .field-msg')).includes('Elige la hora.'), 'validación: mensaje');
  await u.key('Down'); await u.key('Return');
  ok(/^\d\d:\d\d$/.test(await val(1)), 'hora vacía: Enter elige la hora actual redondeada');
  await u.setVal('dialog[open] input[type=time]', '09:05');
  await u.js(`document.querySelector('dialog[open] button[type=submit]').click()`); await wait(300);
  ok(!(await u.dlg()) && JSON.stringify(await u.js('window.__v')) === '{"d":"2026-12-28","t":"09:05"}', 'guardar: valores ISO en onSubmit');
});

// Ejercicios: interfaz. La base, la selección y el PDF viven en el proceso principal (window.ejercicios, preload.js).
// Los datos se insertan siempre como texto (ChedexUI.h nunca usa innerHTML).
(function () {
  const { h, add, fmt, notify, ask, busy, viewIn } = window.ChedexUI;
  const $ = (id) => document.getElementById(id);
  const api = window.ejercicios;

  let S = null; // Estado del núcleo
  let view = 'ficha';
  let students = [];
  let prev = null; // última vista previa { items, shortage, available }
  const f = { themes: new Set(['mateIn2']), level: '1000', min: 1000, max: 1399, count: 9, title: 'Ficha de ejercicios', student: '', solutions: true, noRepeat: true };

  const btn = (text, onclick, cls = 'btn small', k, extra) => h('button', { class: cls, type: 'button', text, onclick, 'data-k': k, ...extra });
  const panel = (title, ...kids) => h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: title })), kids);
  const isoDate = (d) => (d ? fmt.date(d.slice(0, 10)) : '—');
  const num = (n) => n.toLocaleString('es-ES');

  async function call(promise, okMsg) {
    let r;
    try { r = await promise; } catch (e) { r = { ok: false, error: 'No se pudo comunicar con Ejercicios: ' + e.message }; }
    if (!r || typeof r !== 'object') r = { ok: false, error: 'Respuesta no válida de Ejercicios.' };
    if (r.ok && r.status) { S = r; render(); }
    if (!r.ok && !r.canceled && r.code !== 'cancelada') notify(r.error || 'Error desconocido.', 'error');
    if (!r.ok && r.code === 'cancelada') notify('Descarga cancelada. No se ha cambiado nada.');
    if (r.ok && okMsg) notify(okMsg);
    return r;
  }

  // ---------- Render ----------
  function render() {
    if (!S) return;
    const installed = S.status === 'installed';
    document.querySelectorAll('#nav [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $('navDot').hidden = !S.update;
    $('footBase').textContent = S.meta ? `Base del ${isoDate(S.meta.date)}` : 'Sin base de problemas';
    $('viewEyebrow').textContent = view === 'ficha' ? 'Nueva ficha' : 'Base de problemas';
    $('viewTitle').textContent = view === 'ficha' && installed ? 'Genera una ficha' : view === 'ficha' ? 'Empieza por la base' : 'Base de problemas';
    $('viewActions').replaceChildren();
    const box = $('view');
    box.replaceChildren();
    if (S.status === 'downloading') return add(box, [downloading()]);
    if (view === 'base') return add(box, [baseView()]);
    if (!installed) return add(box, [welcome()]);
    add($('viewActions'), [btn(prev ? 'Otra selección' : 'Generar vista previa', (e) => busy(e.currentTarget, generate), 'btn small ghost', 'generate-top')]);
    add(box, [h('div', { class: 'gen' }, formPanel(), previewPanel())]);
  }

  function welcome() {
    const r = S.remote;
    return h('section', { class: 'panel hero' },
      h('div', { class: 'hero-art', 'aria-hidden': 'true' }, miniBoard()),
      h('div', { class: 'hero-text' },
        h('h2', { text: 'Descarga la base de problemas' }),
        h('p', { text: 'Ejercicios usa una selección de problemas de Lichess filtrados por calidad. Se descarga una sola vez en este equipo y desde entonces las fichas se hacen sin conexión.' }),
        r ? h('div', { class: 'facts' }, fact('Problemas', num(r.count)), fact('Tamaño', fmt.size(r.bytes)), fact('Publicada', isoDate(r.date)))
          : h('p', { class: 'warnbox', text: S.remoteError || 'Ahora mismo no se puede consultar la base publicada (¿sin conexión?). Puedes intentar la descarga igualmente cuando tengas internet.' }),
        h('div', { class: 'row' }, btn(r ? `Descargar base · ${fmt.size(r.bytes)}` : 'Descargar base', download, 'btn small', 'download')),
        h('p', { class: 'field-hint', text: 'Es opcional. Puedes quitarla cuando quieras desde «Base de problemas».' })));
  }
  const fact = (k, v) => h('div', { class: 'fact' }, h('small', { text: k }), h('b', { text: v }));
  function miniBoard() {
    const g = h('div', { class: 'mb' });
    for (let i = 0; i < 16; i++) g.append(h('i', { class: (Math.floor(i / 4) + i) % 2 ? 'd' : '' }));
    return g;
  }

  function downloading() {
    const p = S.progress || { got: 0, total: 0 };
    const pct = p.total ? Math.min(100, Math.round((p.got / p.total) * 100)) : 0;
    return h('section', { class: 'panel dl-panel' },
      h('h2', { text: 'Descargando la base de problemas…' }),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': 'Progreso de la descarga' }, h('i', { style: `width:${pct}%` })),
      h('p', { class: 'sub', text: p.total ? `${pct} % · ${fmt.size(p.got)} de ${fmt.size(p.total)}` : 'Preparando la descarga…' }),
      h('p', { class: 'field-hint', text: 'Si cancelas o falla la conexión, no se cambia nada: la base que tuvieras sigue igual.' }),
      h('div', { class: 'row' }, btn('Cancelar', () => api.cancel(), 'btn small ghost', 'cancel')));
  }

  function baseView() {
    const m = S.meta;
    const kids = [];
    if (S.remoteError) kids.push(h('p', { class: 'warnbox', text: S.remoteError }));
    if (!m) return [...kids, welcome()];
    kids.push(h('div', { class: 'stats' }, stat('Publicada', isoDate(m.date)), stat('Problemas', num(m.count)), stat('Tamaño', fmt.size(m.bytes)), stat('Instalada', isoDate(m.installedAt))));
    kids.push(panel('Actualizaciones',
      S.update ? h('p', { class: 'preview', text: `Hay una base más nueva (del ${isoDate(S.remote.date)}, ${num(S.remote.count)} problemas, ${fmt.size(S.remote.bytes)}).` })
        : h('p', { class: 'sub', text: S.remote ? 'Tienes la base más reciente.' : 'No se pudo comprobar si hay una base más nueva (¿sin conexión?). La tuya sigue funcionando.' }),
      h('div', { class: 'row' },
        S.update ? btn('Actualizar base', download, 'btn small', 'update') : null,
        btn('Quitar base', removeBase, 'btn small ghost danger-text', 'remove'))));
    kids.push(panel('Problemas ya usados',
      h('p', { class: 'sub', text: S.used ? `${fmt.count(S.used, 'problema usado', 'problemas usados')} en fichas anteriores. Con «No repetir» no vuelven a salir.` : 'Todavía no has guardado ninguna ficha.' }),
      h('div', { class: 'row' }, btn('Reiniciar historial', clearHistory, 'btn small ghost', 'clear-history', { disabled: !S.used }))));
    return kids;
  }
  const stat = (k, v) => h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: k }), h('b', { text: v }));

  // ---------- Formulario ----------
  function formPanel() {
    const groups = [...new Set(S.themes.map((t) => t.group))];
    const themeBox = h('fieldset', null, h('legend', { text: 'Temas' }),
      groups.map((g) => h('div', { class: 'tgroup' }, h('span', { class: 'flabel', text: g }),
        h('div', { class: 'tchips' }, S.themes.filter((t) => t.group === g).map((t) => h('button', {
          class: 'tchip', type: 'button', text: t.label, 'aria-pressed': String(f.themes.has(t.id)), 'data-k': 'theme-' + t.id,
          onclick: (e) => { f.themes.has(t.id) ? f.themes.delete(t.id) : f.themes.add(t.id); e.currentTarget.setAttribute('aria-pressed', String(f.themes.has(t.id))); themeHint(); },
        }))))),
      h('p', { class: 'field-hint', id: 'themeHint' }));

    const range = h('div', { class: 'fields', hidden: f.level !== 'libre' },
      numField('ELO mínimo', 'min'), numField('ELO máximo', 'max'));
    const levels = h('div', { class: 'levels' }, [...S.levels, { id: 'libre', label: 'Rango libre', hint: 'tú decides' }].map((l) => h('button', {
      class: 'level', type: 'button', 'aria-pressed': String(f.level === l.id), 'data-k': 'level-' + l.id,
      onclick: () => {
        f.level = l.id;
        if (l.id !== 'libre') { f.min = l.min; f.max = l.max; }
        levels.querySelectorAll('.level').forEach((b) => b.setAttribute('aria-pressed', String(b === levels.querySelector(`[data-k="level-${l.id}"]`))));
        range.hidden = l.id !== 'libre';
      },
    }, h('b', { text: l.label }), h('small', { text: l.hint }))));

    const counts = h('div', { class: 'seg', role: 'group', 'aria-label': 'Cantidad de ejercicios' }, S.counts.map((n) => h('button', {
      type: 'button', text: String(n), 'aria-pressed': String(f.count === n), 'data-k': 'count-' + n,
      onclick: (e) => { f.count = n; counts.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); },
    })));

    const list = h('datalist', { id: 'crmStudents' }, students.map((n) => h('option', { value: n })));
    const p = h('section', { class: 'panel form' },
      h('div', { class: 'panel-head' }, h('h2', { text: 'Qué quieres practicar' })),
      themeBox,
      h('fieldset', null, h('legend', { text: 'Nivel' }), levels, range),
      h('div', { class: 'fields' },
        h('div', { class: 'field' }, h('label', { for: 'fTitle', text: 'Título de la ficha' }),
          h('input', { id: 'fTitle', 'data-k': 'title', maxlength: 80, value: f.title, oninput: (e) => { f.title = e.target.value; } })),
        h('div', { class: 'field' }, h('label', { for: 'fStudent', text: 'Alumno (opcional)' }),
          h('input', { id: 'fStudent', 'data-k': 'student', maxlength: 80, list: 'crmStudents', autocomplete: 'off', placeholder: students.length ? 'Elige del CRM o escribe un nombre' : 'Escribe un nombre', value: f.student, oninput: (e) => { f.student = e.target.value; } }), list),
        h('div', { class: 'field' }, h('span', { class: 'flabel', text: 'Cantidad' }), counts)),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.solutions, 'data-k': 'solutions', onchange: (e) => { f.solutions = e.target.checked; } }),
        h('span', null, 'Añadir página de soluciones', h('small', { text: 'Al final, aparte, para que el alumno no la vea al resolver.' }))),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.noRepeat, 'data-k': 'norepeat', onchange: (e) => { f.noRepeat = e.target.checked; } }),
        h('span', null, 'No repetir problemas ya usados', h('small', { text: S.used ? `${fmt.count(S.used, 'usado', 'usados')} hasta ahora · se reinicia en «Base de problemas».` : 'Se apuntan al guardar cada ficha.' }))),
      h('div', { class: 'row' }, btn(prev ? 'Otra selección' : 'Generar vista previa', (e) => busy(e.currentTarget, generate), 'btn small', 'generate')));
    setTimeout(themeHint);
    return p;
  }
  function numField(label, key) {
    const id = 'f-' + key;
    return h('div', { class: 'field half' }, h('label', { for: id, text: label }),
      h('input', { id, type: 'number', min: 0, max: 4000, step: 50, value: f[key], 'data-k': key, oninput: (e) => { f[key] = Number(e.target.value); } }));
  }
  function themeHint() {
    const el = $('themeHint');
    if (el) el.textContent = f.themes.size ? `${fmt.count(f.themes.size, 'tema elegido', 'temas elegidos')}: sale cualquier problema de alguno de ellos.` : 'Sin temas elegidos: problemas de cualquier tema.';
  }

  // ---------- Vista previa ----------
  function previewPanel() {
    if (!prev) {
      return h('section', { class: 'panel pv-empty' },
        h('div', { class: 'empty' }, h('p', { text: 'Elige temas y nivel y pulsa «Generar vista previa». Verás aquí los tableros tal y como saldrán en la ficha.' })));
    }
    return h('section', { class: 'panel pv' },
      h('div', { class: 'panel-head' },
        h('h2', { text: `${fmt.count(prev.items.length, 'ejercicio', 'ejercicios')}` }),
        h('div', { class: 'row tight' },
          btn('Guardar PDF', (e) => busy(e.currentTarget, () => savePdf(false)), 'btn small', 'pdf'),
          btn('Guardar y abrir', (e) => busy(e.currentTarget, () => savePdf(true)), 'btn small ghost', 'pdf-open'))),
      prev.shortage > 0 ? h('p', { class: 'warnbox', 'data-k': 'shortage' }, h('b', { text: `Solo hay ${prev.items.length} de ${prev.items.length + prev.shortage}. ` }),
        'No quedan más problemas con estos filtros' + (f.noRepeat ? ' sin repetir' : '') + '. Añade temas, amplía el nivel o reinicia el historial.') : null,
      h('div', { class: 'pgrid' }, prev.items.map((p) => h('figure', { class: 'pcard' },
        h('figcaption', null, h('span', { class: 'n', text: String(p.n) }), h('span', { text: p.prompt }), h('span', { class: 'elo', text: String(p.rating) })),
        h('img', { src: p.img, alt: `Ejercicio ${p.n}: ${p.prompt}` }),
        f.solutions ? h('details', null, h('summary', { text: 'Solución' }), h('p', { text: p.solution })) : null))));
  }

  async function generate() {
    const o = { themes: [...f.themes], minRating: f.min, maxRating: f.max, count: f.count, title: f.title, student: f.student, solutions: f.solutions, noRepeat: f.noRepeat };
    const r = await call(api.preview(o));
    if (r.ok) { prev = r; render(); }
  }
  async function savePdf(open) {
    const r = await call(api.pdf({ open }));
    if (r.ok) { prev = null; render(); notify('Ficha guardada en ' + r.file); }
  }
  async function download() {
    const r = await call(api.download());
    if (r.ok) { prev = null; notify('Base de problemas instalada. Ya puedes hacer fichas sin conexión.'); view = 'ficha'; call(api.state()); }
  }
  async function removeBase() {
    if (!(await ask({ title: '¿Quitar la base de problemas?', text: 'Se borra de este equipo. Las fichas ya guardadas no cambian y podrás volver a descargarla.', ok: 'Quitar base' }))) return;
    prev = null;
    call(api.remove(), 'Base de problemas quitada.');
  }
  async function clearHistory() {
    if (!(await ask({ title: '¿Reiniciar el historial?', text: 'Los problemas ya usados podrán volver a salir en fichas nuevas.', ok: 'Reiniciar', danger: false }))) return;
    call(api.clearHistory(), 'Historial reiniciado.');
  }

  // ---------- Arranque ----------
  $('nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) { view = b.dataset.view; render(); viewIn($('view')); $('viewTitle').focus(); }
  });
  api.onChange((s) => { S = s; render(); });
  Promise.resolve(api.students()).then((r) => { if (r && r.ok) { students = r.students; render(); } }).catch(() => {});
  call(api.state());
})();

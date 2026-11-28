// CRM: interfaz. Todo informativo: nada cobra ni envía. Datos vía window.crm (preload.js).
(function () {
  const L = window.CrmLogic;
  const { h, add, fmt, norm, notify, ask, choose, form } = window.ChedexUI;
  const $ = (id) => document.getElementById(id);
  const api = window.crm;

  let S = null; // Estado del núcleo: { data, stats, reminders, balances, today, warning }
  let view = 'inicio';
  const ui = {
    agenda: { mode: 'mes', date: null, student: '' },
    alumnos: { q: '', filter: 'activos', sel: null, tab: 'ficha' },
    planes: { sel: null },
    cobros: { q: '', low: false, limit: 100 },
    tareas: { q: '' },
    hoja: { title: 'Hoja de ejercicios', studentId: '', solutions: true, open: true, taskIds: [] },
    ics: { range: '90', from: '', to: '' },
    informe: { kind: 'gestion', studentId: '', period: 'mes', from: '', to: '', includePayments: false, includeNotes: false, open: true },
  };
  const STATUS = { programada: 'Programada', hecha: 'Hecha', cancelada: 'Cancelada' };
  const KIND = { posicion: 'Posición', partida: 'Partida' };
  const TITLES = {
    inicio: 'Cuadro de mando', agenda: 'Agenda', alumnos: 'Alumnos', cobros: 'Cobros', tareas: 'Tareas', planes: 'Plan de estudio',
    recordatorios: 'Recordatorios', informes: 'Informes', ajustes: 'Ajustes',
  };
  // Plan de estudio: un clic pasa al estado siguiente.
  const TSTATUS = { pendiente: 'Pendiente', 'en curso': 'En curso', dominado: 'Dominado' };
  const TNEXT = { pendiente: 'en curso', 'en curso': 'dominado', dominado: 'pendiente' };

  // ---------- Índices (se recalculan una vez por estado) ----------
  let IX = null;
  function ix() {
    if (IX && IX.S === S) return IX;
    const d = S.data, byId = new Map(), lessons = new Map(), payments = new Map();
    for (const s of d.students) { byId.set(s.id, s); lessons.set(s.id, []); payments.set(s.id, []); }
    for (const l of d.lessons) if (lessons.has(l.studentId)) lessons.get(l.studentId).push(l);
    for (const p of d.payments) if (payments.has(p.studentId)) payments.get(p.studentId).push(p);
    const sorted = d.students.slice().sort((a, b) => a.name.localeCompare(b.name, 'es'));
    IX = { S, byId, lessons, payments, sorted };
    return IX;
  }
  const nameOf = (sid) => (ix().byId.get(sid) || { name: 'Alumno borrado' }).name;
  const money = (c) => L.formatEuros(c, S.data.settings.currency);
  const isLow = (sid) => { const b = S.balances[sid], s = ix().byId.get(sid); return s && s.active && b && b.done > 0 && b.balance <= S.data.settings.lowBalance; };
  const desc = (a, b) => (a.date + (a.time || '') < b.date + (b.time || '') ? 1 : -1);

  // ---------- Llamadas al núcleo ----------
  // Errores visibles: aviso en pantalla (o, con quiet, el llamador los muestra en su formulario).
  async function call(promise, okMsg, quiet) {
    let r;
    try { r = await promise; } catch (e) { r = { ok: false, error: 'No se pudo comunicar con el CRM: ' + e.message }; }
    if (!r || typeof r !== 'object') r = { ok: false, error: 'Respuesta no válida del CRM.' };
    if (r.ok && r.data) { S = r; render(); }
    if (!r.ok && !r.canceled && !quiet) notify(r.error || 'Error desconocido.', 'error');
    if (r.ok && okMsg) notify(okMsg);
    return r;
  }
  const save = (m, okMsg, quiet) => call(api.save(m), okMsg, quiet);
  const remove = async (kind, id, title, text) => (await ask({ title, text })) && (await save({ kind, op: 'delete', id }, 'Borrado.')).ok;

  // ---------- Render ----------
  function go(v, opts) {
    view = v;
    Object.assign(ui[v === 'alumnos' ? 'alumnos' : v] || {}, opts || {});
    render(true);
  }
  function render(fresh) {
    if (!S) return;
    const main = $('main'), active = document.activeElement, key = active && active.dataset ? active.dataset.k : '';
    const top = fresh ? 0 : main.scrollTop;
    document.querySelectorAll('#nav button').forEach((b) => {
      const on = b.dataset.view === view;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    const n = S.reminders.length;
    $('remCount').hidden = !n; $('remCount').textContent = n; $('remCount').setAttribute('aria-label', fmt.count(n, 'recordatorio', 'recordatorios'));
    $('teacher').textContent = S.data.settings.teacher || 'Profesor sin nombre';
    $('banner').hidden = !S.warning; $('banner').textContent = S.warning || '';
    $('viewTitle').textContent = TITLES[view];
    $('viewEyebrow').textContent = fmt.long(S.today);
    $('viewActions').replaceChildren();
    $('view').replaceChildren();
    $('view').className = 'view v-' + view;
    VIEWS[view]($('view'), $('viewActions'));
    main.scrollTop = top;
    if (fresh) $('viewTitle').focus({ preventScroll: true });
    else if (key && !document.activeElement.closest('dialog')) {
      const el = document.querySelector(`[data-k="${CSS.escape(key)}"]`);
      if (el) el.focus({ preventScroll: true }); else if (!document.querySelector('dialog[open]')) $('viewTitle').focus({ preventScroll: true });
    }
  }
  const btn = (text, onclick, cls = 'btn small', k) => h('button', { type: 'button', class: cls, text, onclick, 'data-k': k });
  const panel = (title, actions, ...body) => h('section', { class: 'panel' },
    h('header', { class: 'panel-head' }, h('h2', { text: title }), actions || null), ...body);
  const empty = (text, action) => h('div', { class: 'empty' }, h('p', { text }), action || null);
  const pill = (status) => h('span', { class: 'pill s-' + status, text: STATUS[status] });
  const studentLink = (sid) => h('button', { type: 'button', class: 'link', text: nameOf(sid), 'data-k': 'st-' + sid, onclick: () => go('alumnos', { sel: sid, q: '' }) });
  function studentOptions(withBlank) {
    const o = ix().sorted.map((s) => [s.id, s.active ? s.name : `${s.name} (inactivo)`]);
    return withBlank ? [[withBlank[0], withBlank[1]], ...o] : o;
  }
  function selectEl(label, options, value, onchange, cls) {
    const id = 'sel-' + label.replace(/\W+/g, '');
    const sel = h('select', { id }, options.map(([v, t]) => h('option', { value: v, text: t })));
    sel.value = value;
    if (sel.selectedIndex < 0) sel.selectedIndex = 0;
    sel.addEventListener('change', () => onchange(sel.value));
    const wrap = h('label', { class: 'inline ' + (cls || ''), for: id }, h('span', { text: label }), sel);
    window.chedexSelect(sel);
    return wrap;
  }

  // ---------- Diálogos de edición ----------
  function needStudents() {
    if (S.data.students.length) return false;
    notify('Primero crea un alumno en la sección Alumnos.', 'error');
    return true;
  }

  function editStudent(s) {
    const isNew = !s;
    s = s || { name: '', level: '', lichess: '', contact: '', goals: '', active: true };
    form({
      title: isNew ? 'Nuevo alumno' : 'Editar alumno',
      values: s,
      fields: [
        { name: 'name', label: 'Nombre', required: 'Escribe el nombre del alumno.', validate: (v) => (v.length > 120 ? 'Máximo 120 caracteres.' : '') },
        { name: 'level', label: 'Nivel o ELO', half: true, placeholder: 'p. ej. 1450 o Principiante', validate: (v) => (v.length > 40 ? 'Máximo 40 caracteres.' : '') },
        { name: 'lichess', label: 'Usuario de Lichess', half: true, placeholder: 'Opcional', validate: (v) => {
          const u = v.replace(/^https?:\/\/(www\.)?lichess\.org\/@\//i, '').replace(/^@/, '');
          return u && !/^[A-Za-z0-9_-]{2,30}$/.test(u) ? 'Solo letras, números, guion y guion bajo (2 a 30).' : '';
        } },
        { name: 'contact', label: 'Contacto', placeholder: 'Opcional: nombre y teléfono del padre o la madre', validate: (v) => (v.length > 200 ? 'Máximo 200 caracteres.' : '') },
        { name: 'goals', label: 'Objetivos', type: 'textarea', rows: 3 },
        { name: 'active', label: 'Alumno activo (cuenta en el cuadro de mando y en los recordatorios)', type: 'checkbox' },
      ],
      onSubmit: async (v) => {
        const r = await save({ kind: 'students', op: 'upsert', item: isNew ? v : { ...v, id: s.id } }, isNew ? 'Alumno creado.' : 'Alumno guardado.', true);
        if (r.ok && isNew) { view = 'alumnos'; ui.alumnos.sel = r.id; ui.alumnos.q = ''; if (ui.alumnos.filter === 'inactivos') ui.alumnos.filter = 'todos'; render(); }
        return r;
      },
      onDelete: isNew ? null : () => deleteStudent(s),
    });
  }
  async function deleteStudent(s) {
    const nl = (ix().lessons.get(s.id) || []).length, np = (ix().payments.get(s.id) || []).length;
    const ok = await ask({
      title: `¿Borrar a ${s.name}?`,
      text: `Se borrarán también sus ${fmt.count(nl, 'clase', 'clases')}, ${fmt.count(np, 'cobro', 'cobros')}, notas y asignaciones de tareas. No se puede deshacer (salvo restableciendo una copia en Ajustes). Si solo ha dejado las clases, mejor márcalo como inactivo.`,
    });
    if (!ok) return false;
    const r = await save({ kind: 'students', op: 'delete', id: s.id }, 'Alumno borrado.');
    if (r.ok && ui.alumnos.sel === s.id) { ui.alumnos.sel = null; render(); }
    return r.ok;
  }

  function editLesson(l, preset) {
    if (!l && needStudents()) return;
    const isNew = !l;
    l = l || { studentId: (preset && preset.studentId) || ui.agenda.student || ix().sorted[0].id, date: (preset && preset.date) || S.today, time: '17:00', minutes: 60, status: 'programada', note: '' };
    form({
      title: isNew ? 'Nueva clase' : 'Editar clase',
      intro: l.seriesId ? 'Esta clase es de una serie semanal. Al guardar o borrar podrás elegir si el cambio se aplica también a las siguientes.' : null,
      values: { ...l, minutes: String(l.minutes) },
      fields: [
        { name: 'studentId', label: 'Alumno', type: 'select', options: studentOptions() },
        { name: 'date', label: 'Fecha', type: 'date', half: true, required: 'Elige la fecha.', validate: (v) => (L.isDate(v) ? '' : 'Fecha no válida.') },
        { name: 'time', label: 'Hora', type: 'time', half: true, required: 'Elige la hora.', validate: (v) => (L.isTime(v) ? '' : 'Hora no válida (HH:MM).') },
        { name: 'minutes', label: 'Duración (minutos)', type: 'number', half: true, min: 1, max: 600, required: 'Escribe la duración.', validate: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 600 ? '' : 'Entre 1 y 600 minutos.') },
        { name: 'status', label: 'Estado', type: 'select', half: true, options: Object.entries(STATUS) },
        { name: 'note', label: 'Nota de la clase', type: 'textarea', rows: 2, placeholder: 'Opcional: qué se vio, qué repasar…' },
      ],
      onSubmit: async (v) => {
        const item = { ...v, minutes: +v.minutes, ...(isNew ? {} : { id: l.id }) };
        let scope = 'this';
        if (!isNew && seriesRest(l) > 0) {
          scope = await choose({ title: '¿Aplicar el cambio a la serie?', text: `Puedes cambiar solo esta clase o también las ${fmt.count(seriesRest(l), 'siguiente', 'siguientes')} de la serie que no están hechas (hora, duración, estado y nota; la fecha solo cambia en esta).`,
            options: [['this', 'Solo esta'], ['following', 'Esta y las siguientes']] });
          if (!scope) return { ok: false, canceled: true };
        }
        return save({ kind: 'lessons', op: 'upsert', item, scope }, isNew ? 'Clase creada.' : scope === 'following' ? 'Clase y siguientes de la serie guardadas.' : 'Clase guardada.', true);
      },
      onDelete: isNew ? null : () => deleteLesson(l),
    });
  }
  // Clases de la misma serie posteriores a esta que no están hechas (las que cambiaría «esta y las siguientes»).
  const seriesRest = (l) => L.seriesFollowing(S.data, l).filter((x) => x.id !== l.id && x.status !== 'hecha').length;
  async function deleteLesson(l) {
    const what = `${nameOf(l.studentId)} · ${fmt.long(l.date)} a las ${l.time}.`;
    if (l.status === 'hecha' || !seriesRest(l)) return remove('lessons', l.id, '¿Borrar la clase?', `${what} Si no se dio, también puedes marcarla como cancelada.`);
    const n = seriesRest(l) + 1;
    const scope = await choose({ title: '¿Borrar la clase de la serie?', text: `${what} «Esta y las siguientes» borra ${fmt.count(n, 'clase', 'clases')} de la serie; las ya hechas se conservan. No se puede deshacer (salvo restableciendo una copia).`,
      options: [['this', 'Solo esta', 'danger'], ['following', 'Esta y las siguientes', 'danger']] });
    if (!scope) return false;
    return (await save({ kind: 'lessons', op: 'delete', id: l.id, scope }, scope === 'following' ? `${fmt.count(n, 'clase borrada', 'clases borradas')}.` : 'Borrado.')).ok;
  }

  // Serie semanal: genera clases concretas (máx. 52) con vista previa antes de crear.
  const WEEKDAYS = [['1', 'Lun'], ['2', 'Mar'], ['3', 'Mié'], ['4', 'Jue'], ['5', 'Vie'], ['6', 'Sáb'], ['7', 'Dom']];
  function newSeries() {
    if (needStudents()) return;
    const start = S.today;
    const spec = (v) => ({ studentId: v.studentId, weekdays: v.weekdays.map(Number), time: v.time, minutes: +v.minutes, start: v.start,
      ...(v.end === 'until' ? { until: v.until } : { count: +v.count }) });
    const plan = (v) => { try { return L.planSeries(S.data, spec(v)); } catch (e) { return { error: e.message }; } };
    form({
      title: 'Nueva serie de clases',
      intro: 'Crea clases semanales concretas; después puedes cambiar o borrar cada una por separado.',
      values: { studentId: ui.agenda.student || ix().sorted[0].id, weekdays: [String(L.isoWeekday(start))], time: '17:00', minutes: '60', start, end: 'count', count: '10', until: L.addDays(start, 90) },
      fields: [
        { name: 'studentId', label: 'Alumno', type: 'select', options: studentOptions() },
        { name: 'weekdays', label: 'Días de la semana', type: 'checks', inline: true, options: WEEKDAYS, required: 'Elige al menos un día.' },
        { name: 'time', label: 'Hora', type: 'time', half: true, required: 'Elige la hora.', validate: (v) => (L.isTime(v) ? '' : 'Hora no válida (HH:MM).') },
        { name: 'minutes', label: 'Duración (minutos)', type: 'number', half: true, min: 1, max: 600, required: 'Escribe la duración.', validate: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 600 ? '' : 'Entre 1 y 600 minutos.') },
        { name: 'start', label: 'Desde', type: 'date', half: true, required: 'Elige la fecha de inicio.', validate: (v) => (L.isDate(v) ? '' : 'Fecha no válida.') },
        { name: 'end', label: 'Termina', type: 'select', half: true, options: [['count', 'Tras un número de clases'], ['until', 'En una fecha']] },
        { name: 'count', label: `Número de clases (máx. ${L.SERIES_MAX})`, type: 'number', half: true, min: 1, max: L.SERIES_MAX, show: (v) => v.end === 'count', required: 'Escribe cuántas clases.', validate: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= L.SERIES_MAX ? '' : `Entre 1 y ${L.SERIES_MAX}.`) },
        { name: 'until', label: 'Hasta (incluido)', type: 'date', half: true, show: (v) => v.end === 'until', required: 'Elige la fecha de fin.', validate: (v, all) => (!L.isDate(v) ? 'Fecha no válida.' : v < all.start ? 'Es anterior a «Desde».' : '') },
      ],
      preview: (v) => {
        if (!v.weekdays.length) return 'Elige al menos un día de la semana.';
        const p = plan(v);
        if (p.error) return p.error;
        if (!p.dates.length) return p.skipped.length ? `Ya existen las ${p.skipped.length} clases de esa serie: no se creará ninguna.` : 'Ese periodo no incluye ninguno de los días elegidos.';
        return `Se crearán ${fmt.count(p.dates.length, 'clase', 'clases')}: del ${fmt.date(p.dates[0])} al ${fmt.date(p.dates[p.dates.length - 1])}.`
          + (p.skipped.length ? ` ${fmt.count(p.skipped.length, 'ya existía y no se duplica', 'ya existían y no se duplican')}.` : '')
          + (p.truncated ? ` Se ha limitado a ${L.SERIES_MAX} clases; para más, crea otra serie después.` : '');
      },
      submit: 'Crear clases',
      onSubmit: async (v) => {
        const r = await save({ kind: 'lessons', op: 'series', item: spec(v) }, null, true);
        if (r.ok) notify(`Serie creada: ${fmt.count(r.created, 'clase', 'clases')}${r.skipped ? ` (${r.skipped} ya existían)` : ''}.`);
        return r;
      },
    });
  }

  // Exportar la agenda a un archivo de calendario (.ics) para Google Calendar, Outlook, etc.
  function exportIcs() {
    const o = ui.ics, sid = ui.agenda.student;
    form({
      title: 'Exportar agenda a calendario',
      intro: `Crea un archivo .ics${sid ? ` solo con las clases de ${nameOf(sid)} (filtro de la agenda)` : ' con las clases de todos los alumnos'}. Lleva la hora, la duración y el nombre del alumno; no lleva contactos ni notas.`,
      values: { range: o.range, from: o.from || S.today, to: o.to || L.addDays(S.today, 30) },
      fields: [
        { name: 'range', label: 'Periodo', type: 'select', options: [['90', 'Próximos 90 días'], ['otro', 'Elegir fechas']] },
        { name: 'from', label: 'Desde', type: 'date', half: true, show: (v) => v.range === 'otro', required: 'Elige la fecha de inicio.', validate: (v) => (L.isDate(v) ? '' : 'Fecha no válida.') },
        { name: 'to', label: 'Hasta (incluido)', type: 'date', half: true, show: (v) => v.range === 'otro', required: 'Elige la fecha de fin.', validate: (v, all) => (!L.isDate(v) ? 'Fecha no válida.' : v < all.from ? 'Es anterior a «Desde».' : '') },
      ],
      submit: 'Exportar .ics',
      onSubmit: async (v) => {
        Object.assign(o, v);
        const r = await call(api.ics(v.range === 'otro' ? { from: v.from, to: v.to, studentId: sid } : { studentId: sid }), null, true);
        if (r.ok) notify(`Calendario guardado (${fmt.count(r.count, 'clase', 'clases')}) en ${r.file}`);
        return r;
      },
    });
  }
  const setStatus = (l, status) => save({ kind: 'lessons', op: 'upsert', item: { id: l.id, status } }, `Clase marcada como ${STATUS[status].toLowerCase()}.`);

  function editPayment(p, preset) {
    if (!p && needStudents()) return;
    const isNew = !p;
    p = p || { studentId: (preset && preset.studentId) || ix().sorted[0].id, date: S.today, amount: null, lessons: 4, note: '' };
    form({
      title: isNew ? 'Nuevo cobro o bono' : 'Editar cobro',
      intro: 'Solo es un registro: el CRM no cobra ni envía nada.',
      values: { ...p, amount: p.amount == null ? '' : fmt.euroInput(p.amount), lessons: String(p.lessons) },
      fields: [
        { name: 'studentId', label: 'Alumno', type: 'select', options: studentOptions() },
        { name: 'date', label: 'Fecha', type: 'date', half: true, required: 'Elige la fecha.', validate: (v) => (L.isDate(v) ? '' : 'Fecha no válida.') },
        { name: 'amount', label: `Importe (${S.data.settings.currency})`, type: 'money', half: true, placeholder: '45,00', required: 'Escribe el importe.', validate: (v) => (L.parseEuros(v) == null ? 'Importe no válido. Ejemplos: 45, 45,50 o 1.200,00' : '') },
        { name: 'lessons', label: 'Clases que incluye', type: 'number', half: true, min: 0, max: 1000, required: 'Escribe cuántas clases incluye (0 si ninguna).', validate: (v) => (/^\d+$/.test(v) && +v <= 1000 ? '' : 'Número entero entre 0 y 1000.') },
        { name: 'note', label: 'Nota', half: true, placeholder: 'Opcional: bono de 4, Bizum…', validate: (v) => (v.length > 500 ? 'Máximo 500 caracteres.' : '') },
      ],
      onSubmit: (v) => save({ kind: 'payments', op: 'upsert', item: { ...v, amount: L.parseEuros(v.amount), lessons: +v.lessons, ...(isNew ? {} : { id: p.id }) } }, isNew ? 'Cobro registrado.' : 'Cobro guardado.', true),
      onDelete: isNew ? null : () => deletePayment(p),
    });
  }
  const deletePayment = (p) => remove('payments', p.id, '¿Borrar el cobro?', `${nameOf(p.studentId)} · ${money(p.amount)} (${fmt.count(p.lessons, 'clase', 'clases')}) del ${fmt.date(p.date)}. Cambiará su saldo.`);

  function editTask(t) {
    const isNew = !t;
    t = t || { title: '', kind: 'posicion', fen: '', pgn: '', link: '', note: '' };
    form({
      title: isNew ? 'Nueva tarea' : 'Editar tarea',
      values: t,
      fields: [
        { name: 'title', label: 'Título', required: 'Escribe un título.', validate: (v) => (v.length > 200 ? 'Máximo 200 caracteres.' : '') },
        { name: 'kind', label: 'Tipo', type: 'select', options: [['posicion', 'Posición (FEN)'], ['partida', 'Partida (PGN o enlace)']] },
        { name: 'fen', label: 'FEN', mono: true, placeholder: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', show: (v) => v.kind === 'posicion', required: 'Escribe la FEN de la posición.' },
        { name: 'pgn', label: 'PGN', type: 'textarea', mono: true, rows: 4, show: (v) => v.kind === 'partida', placeholder: '1. e4 e5 2. Nf3 Nc6 …' },
        { name: 'link', label: 'Enlace', placeholder: 'https://lichess.org/…', show: (v) => v.kind === 'partida', validate: (v, all) => (v && !/^https?:\/\/\S+$/i.test(v) ? 'El enlace debe empezar por https://' : !v && !all.pgn.trim() ? 'Escribe un PGN o un enlace.' : '') },
        { name: 'note', label: 'Indicaciones para el alumno', type: 'textarea', rows: 2, placeholder: 'Opcional: juegan blancas y ganan…' },
      ],
      onSubmit: async (v) => {
        const item = { ...v, fen: v.kind === 'posicion' ? v.fen : '', pgn: v.kind === 'partida' ? v.pgn.trim() : '', link: v.kind === 'partida' ? v.link : '' };
        const src = item.fen || item.pgn;
        if (src) {
          const p = await window.CrmBoard.resolve(src);
          if (!p || !p.ok) return { ok: false, field: item.fen ? 'fen' : 'pgn', error: (p && p.error) || 'La posición no es válida.' };
        }
        return save({ kind: 'tasks', op: 'upsert', item: isNew ? item : { ...item, id: t.id } }, isNew ? 'Tarea creada.' : 'Tarea guardada.', true);
      },
      onDelete: isNew ? null : () => deleteTask(t),
    });
  }
  const deleteTask = (t) => remove('tasks', t.id, '¿Borrar la tarea?', `«${t.title}» se quitará de la biblioteca y de ${fmt.count(t.assigned.length, 'alumno asignado', 'alumnos asignados')}.`);
  function assignTask(t, sid) {
    if (needStudents()) return;
    const taken = new Set(t.assigned.map((a) => a.studentId));
    const free = studentOptions().filter(([id]) => !taken.has(id));
    if (!free.length) { notify('La tarea ya está asignada a todos los alumnos.'); return; }
    form({
      title: 'Asignar tarea',
      intro: `«${t.title}»`,
      values: { studentId: sid && !taken.has(sid) ? sid : free[0][0], date: S.today },
      fields: [
        { name: 'studentId', label: 'Alumno', type: 'select', options: free },
        { name: 'date', label: 'Fecha de asignación', type: 'date', required: 'Elige la fecha.', validate: (v) => (L.isDate(v) ? '' : 'Fecha no válida.') },
      ],
      submit: 'Asignar',
      onSubmit: (v) => save({ kind: 'tasks', op: 'upsert', item: { id: t.id, assigned: [...t.assigned, { studentId: v.studentId, date: v.date, done: false }] } }, `Asignada a ${nameOf(v.studentId)}.`, true),
    });
  }
  const setAssigned = (t, sid, patch) => save({ kind: 'tasks', op: 'upsert', item: { id: t.id, assigned: t.assigned.map((a) => (a.studentId === sid ? { ...a, ...patch } : a)) } });
  const unassign = async (t, sid) => (await ask({ title: '¿Quitar la asignación?', text: `«${t.title}» dejará de estar asignada a ${nameOf(sid)}.`, ok: 'Quitar' }))
    && save({ kind: 'tasks', op: 'upsert', item: { id: t.id, assigned: t.assigned.filter((a) => a.studentId !== sid) } }, 'Asignación quitada.');

  // ---------- Piezas comunes ----------
  function lessonRow(l, { showStudent = true, showDate = true } = {}) {
    return h('li', { class: 'lrow s-' + l.status },
      h('span', { class: 'when' }, showDate ? h('b', { text: fmt.wdm(l.date) }) : null, h('span', { text: `${l.time} · ${fmt.minutes(l.minutes)}` })),
      h('span', { class: 'who' }, showStudent ? studentLink(l.studentId) : null, l.note ? h('small', { text: l.note }) : null),
      pill(l.status),
      h('span', { class: 'acts' },
        l.status === 'programada' ? btn('Hecha', () => setStatus(l, 'hecha'), 'mini-btn ok', 'done-' + l.id) : null,
        btn('Editar', () => editLesson(l), 'mini-btn', 'edl-' + l.id)));
  }
  function reminderItem(r) {
    const lesson = r.lessonId && S.data.lessons.find((l) => l.id === r.lessonId);
    // El texto de «sin marcar» se compone aquí para mostrar la fecha en formato español.
    const text = lesson ? `${nameOf(lesson.studentId)}: la clase del ${fmt.date(lesson.date)} a las ${lesson.time} sigue sin marcar.` : r.text;
    const acts = r.type === 'sin-marcar' && lesson
      ? [btn('Hecha', () => setStatus(lesson, 'hecha'), 'mini-btn ok', 'rh-' + lesson.id), btn('Cancelada', () => setStatus(lesson, 'cancelada'), 'mini-btn', 'rc-' + lesson.id)]
      : r.type === 'saldo-bajo' ? [btn('Registrar cobro', () => editPayment(null, { studentId: r.studentId }), 'mini-btn', 'rp-' + r.studentId)]
      : r.type === 'estancado' ? [btn('Ver plan', () => go('alumnos', { sel: r.studentId, q: '', tab: 'plan' }), 'mini-btn', 'rpl-' + r.studentId)]
        : [btn('Programar clase', () => editLesson(null, { studentId: r.studentId }), 'mini-btn', 'rl-' + r.studentId)];
    return h('li', { class: 'rem t-' + r.type },
      h('span', { class: 'dot', 'aria-hidden': 'true' }),
      h('span', { class: 'rem-text', text }),
      h('span', { class: 'acts' }, ...acts, btn('Ficha', () => go('alumnos', { sel: r.studentId, q: '' }), 'mini-btn ghost', 'rf-' + r.type + r.studentId + (r.lessonId || ''))));
  }
  const REM_GROUP = { 'sin-marcar': 'Clases pasadas sin marcar', 'saldo-bajo': 'Saldo bajo', estancado: 'Plan de estudio estancado', 'sin-clase': 'Sin clases recientes' };

  // ---------- Secciones ----------
  const VIEWS = {};

  VIEWS.inicio = (root, actions) => {
    const st = S.stats;
    add(actions, [btn('Nueva clase', () => editLesson(), 'btn small', 'a-lesson'), btn('Nuevo alumno', () => editStudent(), 'btn small ghost', 'a-student')]);
    if (!S.data.students.length) {
      root.append(h('div', { class: 'welcome panel' },
        h('h2', { text: 'Empieza por tus alumnos' }),
        h('p', { text: 'Crea la ficha de cada alumno; después podrás programar clases, registrar bonos y asignar tareas. Todo se guarda solo en este equipo.' }),
        btn('Crear el primer alumno', () => editStudent(), 'btn small', 'w-student')));
    }
    const card = (label, value, sub, cls, onclick) => h(onclick ? 'button' : 'div', { class: 'stat ' + (cls || ''), type: onclick ? 'button' : null, onclick, 'data-k': onclick ? 'stat-' + label : null },
      h('span', { class: 'stat-label', text: label }), h('b', { text: value }), h('small', { text: sub }));
    root.append(h('div', { class: 'stats' },
      card('Alumnos activos', String(st.activeStudents), fmt.count(S.data.students.length, 'en total', 'en total'), '', () => go('alumnos', { filter: 'activos' })),
      card('Ingresos del mes', money(st.monthIncome), fmt.month(S.today), 'accent', () => go('cobros')),
      card('Horas del mes', fmt.hours(st.monthMinutes), 'clases hechas', ''),
      card('Clases hoy', String(st.lessonsToday.length), fmt.count(st.lessonsWeek, 'esta semana', 'esta semana'), '', () => go('agenda', { mode: 'semana', date: S.today })),
      card('Saldo bajo', String(st.lowBalance.length), st.lowBalance.length ? 'alumnos por renovar bono' : 'todo en orden', st.lowBalance.length ? 'warn' : '', () => go('cobros', { low: true }))));

    const rem = S.reminders;
    const today = st.lessonsToday;
    root.append(h('div', { class: 'cols' },
      panel('Próximas clases', btn('Ver agenda', () => go('agenda'), 'mini-btn ghost', 'p-agenda'),
        today.length ? h('p', { class: 'sub', text: `Hoy: ${fmt.count(today.length, 'clase', 'clases')}` }) : null,
        st.upcoming.length ? h('ul', { class: 'lrows' }, st.upcoming.map((l) => lessonRow(l))) : empty('No hay clases programadas desde hoy.', btn('Programar una clase', () => editLesson(), 'mini-btn', 'e-lesson'))),
      panel(`Recordatorios (${rem.length})`, rem.length > 6 ? btn('Ver todos', () => go('recordatorios'), 'mini-btn ghost', 'p-rem') : null,
        rem.length ? h('ul', { class: 'rems' }, rem.slice(0, 6).map(reminderItem)) : empty('Nada pendiente. Aquí aparecerán alumnos sin clases, saldos bajos y clases sin marcar.'))));

    // Plan de estudio: solo si algún alumno activo tiene plan.
    if (!S.data.students.some((s) => s.active && s.plan)) return;
    const seePlan = (sid, k) => btn('Ver plan', () => go('alumnos', { sel: sid, q: '', tab: 'plan' }), 'mini-btn ghost', k + sid);
    root.append(h('div', { class: 'cols' },
      panel('Próximo tema', btn('Planes', () => go('planes'), 'mini-btn ghost', 'p-planes'),
        st.nextTopics.length ? h('ul', { class: 'rems' }, st.nextTopics.slice(0, 8).map((x) => h('li', { class: 'rem t-plan' },
          h('span', { class: 'dot', 'aria-hidden': 'true' }),
          h('span', { class: 'rem-text' }, studentLink(x.studentId), ': ', x.topic.title, h('small', { class: 'muted', text: ` · ${x.topic.block} · ${TSTATUS[x.topic.status].toLowerCase()}` })),
          h('span', { class: 'acts' }, seePlan(x.studentId, 'nt-')))))
          : empty('Los alumnos activos con plan lo tienen todo dominado.'),
        st.nextTopics.length > 8 ? h('p', { class: 'sub', text: `Y ${fmt.count(st.nextTopics.length - 8, 'alumno más', 'alumnos más')}.` }) : null),
      panel(`Alumnos estancados (${st.stalled.length})`, null,
        st.stalled.length ? h('ul', { class: 'rems' }, st.stalled.slice(0, 8).map((x) => h('li', { class: 'rem t-estancado' },
          h('span', { class: 'dot', 'aria-hidden': 'true' }),
          h('span', { class: 'rem-text' }, studentLink(x.studentId), `: sin cambios en el plan desde hace ${fmt.count(x.days, 'día', 'días')}.`),
          h('span', { class: 'acts' }, seePlan(x.studentId, 'sp-')))))
          : empty(`Ningún alumno lleva ${S.data.settings.stallDays} días o más sin avanzar en su plan.`),
        st.stalled.length > 8 ? btn('Ver todos en Recordatorios', () => go('recordatorios'), 'mini-btn ghost', 'p-stalled') : null)));
  };

  VIEWS.agenda = (root, actions) => {
    const a = ui.agenda;
    a.date = a.date || S.today;
    if (a.student && !ix().byId.has(a.student)) a.student = '';
    actions.append(btn('Nueva clase', () => editLesson(null, { date: a.mode === 'mes' && a.date.slice(0, 7) !== S.today.slice(0, 7) ? a.date.slice(0, 7) + '-01' : S.today }), 'btn small', 'a-lesson'),
      btn('Nueva serie', newSeries, 'btn small ghost', 'a-series'), btn('Exportar .ics', exportIcs, 'btn small ghost', 'a-ics'));
    const step = (n) => {
      if (a.mode === 'semana') a.date = L.addDays(a.date, 7 * n);
      else { const y = +a.date.slice(0, 4), m = +a.date.slice(5, 7) - 1 + n; a.date = `${y + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, '0')}-01`; }
      render();
    };
    const days = a.mode === 'semana' ? L.weekDays(a.date) : null;
    const label = a.mode === 'semana' ? `${fmt.dm(days[0])} – ${fmt.date(days[6])}` : fmt.month(a.date);
    root.append(h('div', { class: 'toolbar' },
      h('div', { class: 'row tight' },
        btn('‹', () => step(-1), 'icon-btn', 'ag-prev'), btn('Hoy', () => { a.date = S.today; render(); }, 'mini-btn ghost', 'ag-today'), btn('›', () => step(1), 'icon-btn', 'ag-next'),
        h('h2', { class: 'cal-label', text: label, 'aria-live': 'polite' })),
      h('div', { class: 'row tight' },
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Vista' },
          ...[['mes', 'Mes'], ['semana', 'Semana']].map(([m, t]) => h('button', { type: 'button', text: t, 'aria-pressed': String(a.mode === m), 'data-k': 'ag-' + m, onclick: () => { a.mode = m; render(); } }))),
        selectEl('Alumno', studentOptions(['', 'Todos los alumnos']), a.student, (v) => { a.student = v; render(); }, 'filter'))));
    root.querySelector('.icon-btn').setAttribute('aria-label', a.mode === 'semana' ? 'Semana anterior' : 'Mes anterior');
    root.querySelectorAll('.icon-btn')[1].setAttribute('aria-label', a.mode === 'semana' ? 'Semana siguiente' : 'Mes siguiente');

    const byDate = new Map();
    for (const l of S.data.lessons) {
      if (a.student && l.studentId !== a.student) continue;
      if (!byDate.has(l.date)) byDate.set(l.date, []);
      byDate.get(l.date).push(l);
    }
    for (const list of byDate.values()) list.sort((x, y) => (x.time < y.time ? -1 : 1));
    const chip = (l) => h('button', {
      type: 'button', class: 'chip s-' + l.status, 'data-k': 'chip-' + l.id, title: `${l.time} · ${nameOf(l.studentId)} · ${STATUS[l.status]}`,
      'aria-label': `${l.time}, ${nameOf(l.studentId)}, ${STATUS[l.status]}. Editar clase`, onclick: () => editLesson(l),
    }, h('b', { text: l.time }), ' ', h('span', { text: nameOf(l.studentId) }));
    const addBtn = (date) => h('button', { type: 'button', class: 'add-day', text: '+', 'data-k': 'add-' + date, 'aria-label': `Añadir clase el ${fmt.long(date)}`, title: 'Añadir clase', onclick: () => editLesson(null, { date, studentId: a.student }) });
    const weekHead = L.weekDays(S.today).map((d) => h('div', { class: 'wd', text: fmt.wd(d) }));

    if (a.mode === 'mes') {
      const grid = h('div', { class: 'month', role: 'grid', 'aria-label': label }, h('div', { class: 'week head', role: 'row' }, weekHead));
      for (const week of L.monthGrid(a.date)) {
        grid.append(h('div', { class: 'week', role: 'row' }, week.map(({ date, inMonth }) => {
          const list = byDate.get(date) || [];
          const shown = list.slice(0, 3);
          return h('div', { class: 'day' + (inMonth ? '' : ' out') + (date === S.today ? ' today' : ''), role: 'gridcell' },
            h('div', { class: 'day-head' }, h('span', { class: 'num', text: String(+date.slice(8)) }), addBtn(date)),
            shown.map(chip),
            list.length > 3 ? h('button', { type: 'button', class: 'more', text: `+${list.length - 3} más`, 'data-k': 'more-' + date, onclick: () => { a.mode = 'semana'; a.date = date; render(); } }) : null);
        })));
      }
      root.append(grid);
    } else {
      root.append(h('div', { class: 'weekview' }, days.map((date) => {
        const list = byDate.get(date) || [];
        return h('section', { class: 'wcol' + (date === S.today ? ' today' : ''), 'aria-label': fmt.long(date) },
          h('header', {}, h('span', { text: fmt.wd(date) }), h('b', { text: String(+date.slice(8)) }), addBtn(date)),
          list.length ? list.map((l) => h('div', { class: 'wcard s-' + l.status },
            h('button', { type: 'button', class: 'wcard-main', 'data-k': 'chip-' + l.id, 'aria-label': `${l.time}, ${nameOf(l.studentId)}, ${STATUS[l.status]}. Editar clase`, onclick: () => editLesson(l) },
              h('b', { text: l.time }), h('span', { class: 'nm', text: nameOf(l.studentId) }), h('small', { text: `${fmt.minutes(l.minutes)} · ${STATUS[l.status]}` })),
            l.status === 'programada' ? btn('Hecha', () => setStatus(l, 'hecha'), 'mini-btn ok', 'done-' + l.id) : null))
            : h('p', { class: 'free', text: 'Libre' }));
      })));
    }
    if (!S.data.lessons.length) root.append(empty('Aún no hay clases. Pulsa «+» en un día o «Nueva clase» para programar la primera.'));
  };

  VIEWS.alumnos = (root, actions) => {
    const u = ui.alumnos;
    actions.append(btn('Nuevo alumno', () => editStudent(), 'btn small', 'a-student'));
    if (u.sel && !ix().byId.has(u.sel)) u.sel = null;
    const listBox = h('ul', { class: 'slist', 'aria-label': 'Alumnos' });
    const count = h('p', { class: 'sub', role: 'status' });
    const fill = () => {
      const q = norm(u.q);
      const rows = ix().sorted.filter((s) => (u.filter === 'todos' || (u.filter === 'activos') === s.active)
        && (!q || norm(`${s.name} ${s.lichess} ${s.level} ${s.contact}`).includes(q)));
      count.textContent = fmt.count(rows.length, 'alumno', 'alumnos');
      listBox.replaceChildren(...rows.map((s) => {
        const b = S.balances[s.id];
        return h('li', {}, h('button', {
          type: 'button', class: 'srow' + (s.id === u.sel ? ' sel' : ''), 'aria-current': s.id === u.sel ? 'true' : null, 'data-k': 'srow-' + s.id,
          onclick: () => { u.sel = s.id; render(); },
        }, h('span', { class: 'nm', text: s.name }), h('small', { text: [s.level, s.active ? '' : 'inactivo'].filter(Boolean).join(' · ') || 'Sin nivel' }),
        h('span', { class: 'bal' + (isLow(s.id) ? ' low' : ''), text: String(b.balance), title: 'Saldo de clases', 'aria-label': `saldo ${b.balance}` })));
      }));
      if (!rows.length) listBox.append(h('li', { class: 'none', text: S.data.students.length ? 'Ningún alumno coincide.' : 'Todavía no hay alumnos.' }));
    };
    const search = h('input', { type: 'search', class: 'search', placeholder: 'Buscar alumno', value: u.q, 'aria-label': 'Buscar alumnos', 'data-k': 'al-search', oninput: (e) => { u.q = e.target.value; fill(); } });
    fill();
    root.append(h('div', { class: 'split' },
      h('div', { class: 'list-pane panel' },
        search,
        h('div', { class: 'seg small', role: 'group', 'aria-label': 'Mostrar' }, ...[['activos', 'Activos'], ['inactivos', 'Inactivos'], ['todos', 'Todos']]
          .map(([f, t]) => h('button', { type: 'button', text: t, 'aria-pressed': String(u.filter === f), 'data-k': 'al-' + f, onclick: () => { u.filter = f; render(); } }))),
        count, listBox),
      h('div', { class: 'detail-pane' }, u.sel ? ficha(ix().byId.get(u.sel)) : empty(S.data.students.length ? 'Elige un alumno de la lista para ver su ficha.' : 'Crea tu primer alumno para empezar.', S.data.students.length ? null : btn('Nuevo alumno', () => editStudent(), 'btn small', 'e-student')))));
  };

  function ficha(s) {
    const b = S.balances[s.id];
    const lessons = (ix().lessons.get(s.id) || []).slice().sort(desc);
    const pays = (ix().payments.get(s.id) || []).slice().sort(desc);
    const tasks = S.data.tasks.flatMap((t) => t.assigned.filter((a) => a.studentId === s.id).map((a) => ({ t, a }))).sort((x, y) => (x.a.date < y.a.date ? 1 : -1));
    const notes = s.notes.slice().sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
    const facts = h('dl', { class: 'facts' },
      h('div', {}, h('dt', { text: 'Nivel / ELO' }), h('dd', { text: s.level || '—' })),
      h('div', {}, h('dt', { text: 'Lichess' }), h('dd', {}, s.lichess
        ? h('button', { type: 'button', class: 'link', text: `@${s.lichess} ↗`, title: 'Abrir el perfil en el navegador', onclick: () => call(api.openLink('https://lichess.org/@/' + encodeURIComponent(s.lichess))) })
        : '—')),
      h('div', {}, h('dt', { text: 'Contacto' }), h('dd', { text: s.contact || '—' })),
      h('div', {}, h('dt', { text: 'Alta' }), h('dd', { text: fmt.date(s.createdAt) })));

    // Nota nueva: fecha + texto en línea.
    const nDate = h('input', { type: 'date', value: S.today, 'aria-label': 'Fecha de la nota' });
    const nText = h('textarea', { rows: 2, placeholder: 'Qué ha mejorado, qué hay que trabajar…', 'aria-label': 'Texto de la nota', 'data-k': 'note-text' });
    const nMsg = h('p', { class: 'field-msg', role: 'alert' });
    const addNote = async (e) => {
      e.preventDefault();
      const text = nText.value.trim();
      nMsg.textContent = !L.isDate(nDate.value) ? 'Elige una fecha válida.' : !text ? 'Escribe la nota.' : text.length > 5000 ? 'Máximo 5000 caracteres.' : '';
      if (nMsg.textContent) { (L.isDate(nDate.value) ? nText : nDate).focus(); return; }
      await save({ kind: 'students', op: 'upsert', item: { id: s.id, notes: [...s.notes, { date: nDate.value, text }] } }, 'Nota añadida.');
    };
    const delNote = async (n) => (await ask({ title: '¿Borrar la nota?', text: `Nota del ${fmt.date(n.date)}.` }))
      && save({ kind: 'students', op: 'upsert', item: { id: s.id, notes: s.notes.filter((x) => x.id !== n.id) } }, 'Nota borrada.');

    return h('article', { class: 'ficha', 'aria-label': `Ficha de ${s.name}` },
      h('header', { class: 'ficha-head panel' },
        h('div', { class: 'ficha-id' },
          h('h2', { text: s.name }),
          h('p', { class: 'sub' }, s.active ? 'Activo' : 'Inactivo', ' · ', fmt.count(b.done, 'clase hecha', 'clases hechas'), ' · cobrado ', money(b.charged))),
        h('div', { class: 'saldo' + (isLow(s.id) ? ' low' : '') }, h('small', { text: 'Saldo' }), h('b', { text: String(b.balance) }), h('small', { text: `${b.paid} pagadas · ${b.done} dadas` })),
        h('div', { class: 'row tight ficha-acts' },
          btn('Nueva clase', () => editLesson(null, { studentId: s.id }), 'mini-btn', 'f-lesson'),
          btn('Nuevo cobro', () => editPayment(null, { studentId: s.id }), 'mini-btn', 'f-pay'),
          btn('Editar', () => editStudent(s), 'mini-btn ghost', 'f-edit'),
          btn('Borrar', () => deleteStudent(s), 'mini-btn ghost danger-text', 'f-del'))),
      isLow(s.id) ? h('p', { class: 'warnline', text: `Saldo bajo: ${b.balance < 0 ? `ha dado ${fmt.count(-b.balance, 'clase', 'clases')} más de las pagadas` : b.balance === 0 ? 'no le quedan clases pagadas' : `le ${b.balance === 1 ? 'queda 1 clase pagada' : `quedan ${b.balance} clases pagadas`}`}. Conviene renovar el bono.` }) : null,
      fichaTabs(s),
      h('div', { class: 'tabpanel', role: 'tabpanel', id: 'fichaPanel', 'aria-labelledby': 'tab-' + ui.alumnos.tab }, ui.alumnos.tab === 'plan' ? planTab(s) : [
      h('div', { class: 'cols' },
        panel('Datos', null, facts, h('h3', { text: 'Objetivos' }), h('p', { class: 'pre', text: s.goals || 'Sin objetivos anotados.' })),
        panel(`Notas de progreso (${notes.length})`, null,
          h('form', { class: 'note-form', onsubmit: addNote }, h('div', { class: 'row tight' }, nDate, h('button', { type: 'submit', class: 'mini-btn', text: 'Añadir nota' })), nText, nMsg),
          notes.length ? h('ul', { class: 'notes' }, notes.map((n) => h('li', {},
            h('div', { class: 'note-head' }, h('b', { text: fmt.date(n.date) }), btn('Borrar', () => delNote(n), 'mini-btn ghost danger-text', 'dn-' + n.id)),
            h('p', { class: 'pre', text: n.text }))))
            : empty('Sin notas todavía.'))),
      panel(`Clases (${lessons.length})`, btn('Nueva clase', () => editLesson(null, { studentId: s.id }), 'mini-btn ghost', 'f-lesson2'),
        lessons.length ? h('ul', { class: 'lrows' }, lessons.slice(0, 50).map((l) => lessonRow(l, { showStudent: false }))) : empty('Sin clases.'),
        lessons.length > 50 ? h('p', { class: 'sub', text: `Se muestran las 50 más recientes de ${lessons.length}. El resto, en la Agenda filtrando por este alumno.` }) : null),
      h('div', { class: 'cols' },
        panel(`Cobros (${pays.length})`, btn('Nuevo cobro', () => editPayment(null, { studentId: s.id }), 'mini-btn ghost', 'f-pay2'),
          pays.length ? paymentTable(pays, false) : empty('Sin cobros registrados.')),
        panel(`Tareas (${tasks.length})`, S.data.tasks.length ? btn('Asignar', () => pickTaskFor(s), 'mini-btn ghost', 'f-task') : null,
          tasks.length ? h('ul', { class: 'tasklist' }, tasks.map(({ t, a }) => h('li', { class: a.done ? 'done' : '' },
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.done, 'data-k': `tk-${t.id}-${s.id}`, onchange: (e) => setAssigned(t, s.id, { done: e.target.checked }) }),
              h('span', {}, h('b', { text: t.title }), h('small', { text: `${KIND[t.kind]} · asignada el ${fmt.date(a.date)}` }))))))
            : empty(S.data.tasks.length ? 'Sin tareas asignadas.' : 'Crea tareas en la sección Tareas para asignarlas.')))]));
  }
  function pickTaskFor(s) {
    const free = S.data.tasks.filter((t) => !t.assigned.some((a) => a.studentId === s.id));
    if (!free.length) { notify('Ya tiene asignadas todas las tareas de la biblioteca.'); return; }
    form({
      title: `Asignar tarea a ${s.name}`,
      values: { taskId: free[0].id, date: S.today },
      fields: [
        { name: 'taskId', label: 'Tarea', type: 'select', options: free.map((t) => [t.id, `${t.title} (${KIND[t.kind]})`]) },
        { name: 'date', label: 'Fecha de asignación', type: 'date', required: 'Elige la fecha.', validate: (v) => (L.isDate(v) ? '' : 'Fecha no válida.') },
      ],
      submit: 'Asignar',
      onSubmit: (v) => { const t = free.find((x) => x.id === v.taskId); return save({ kind: 'tasks', op: 'upsert', item: { id: t.id, assigned: [...t.assigned, { studentId: s.id, date: v.date, done: false }] } }, 'Tarea asignada.', true); },
    });
  }
  // ---------- Plan de estudio (v1.5.2) ----------
  // Pestañas de la ficha (patrón WAI-ARIA: flechas, Inicio y Fin cambian de pestaña).
  function fichaTabs(s) {
    const TABS = [['ficha', 'Ficha'], ['plan', s.plan ? `Plan · ${L.planProgress(s.plan).pct} %` : 'Plan']];
    const pick = (k, focus) => {
      ui.alumnos.tab = k; render();
      if (focus) { const t = document.querySelector(`[data-k="tab-${k}"]`); if (t) t.focus(); }
    };
    return h('div', {
      class: 'tabs', role: 'tablist', 'aria-label': `Secciones de la ficha de ${s.name}`,
      onkeydown: (e) => {
        const i = TABS.findIndex(([k]) => k === ui.alumnos.tab);
        const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
        if (j == null) return;
        e.preventDefault();
        pick(TABS[(j + TABS.length) % TABS.length][0], true);
      },
    }, TABS.map(([k, t]) => h('button', {
      type: 'button', role: 'tab', id: 'tab-' + k, text: t, 'aria-selected': String(ui.alumnos.tab === k), 'aria-controls': 'fichaPanel',
      tabIndex: ui.alumnos.tab === k ? 0 : -1, 'data-k': 'tab-' + k, onclick: () => pick(k),
    })));
  }
  const pbar = (c) => h('div', { class: 'pbar', 'aria-hidden': 'true' },
    h('i', { style: `width:${c.total ? (c.dominado / c.total) * 100 : 0}%` }), h('i', { class: 'cur', style: `width:${c.total ? (c.enCurso / c.total) * 100 : 0}%` }));
  const countText = (c) => `${c.dominado} de ${c.total} dominados (${c.pct} %) · ${c.enCurso} en curso`;
  const planOp = (s, m, msg) => save({ kind: 'students', id: s.id, ...m }, msg, true);
  const setTopic = (s, t, item, msg) => save({ kind: 'students', op: 'topic', id: s.id, topicId: t.id, item }, msg);

  function planTab(s) {
    const plans = S.data.plans;
    if (!s.plan) {
      return empty(plans.length ? 'Este alumno no tiene plan de estudio. Al asignarle uno se copia a su ficha: después podrás marcar cada tema sin que cambie el plan general.'
        : 'Todavía no hay planes. Crea uno en «Plan de estudio» (hay plantillas por nivel) y asígnalo desde allí o desde aquí.',
      plans.length ? btn('Asignar plan', () => assignPlan({ studentId: s.id }), 'btn small', 'pl-assign') : btn('Ir a Plan de estudio', () => go('planes'), 'btn small', 'pl-go'));
    }
    const pr = L.planProgress(s.plan), fresh = L.newPlanTopics(S.data, s), next = L.nextTopic(s.plan);
    const orphan = !plans.some((p) => p.id === s.plan.planId);
    const stalled = S.stats.stalled.find((x) => x.studentId === s.id);
    const titles = new Map(S.data.tasks.map((t) => [t.id, t.title]));
    const topicRow = (t) => {
      const free = S.data.tasks.filter((x) => !t.taskIds.includes(x.id));
      return h('li', { class: 'topic st-' + t.status.replace(' ', '-') },
        h('button', {
          type: 'button', class: 'tstat st-' + t.status.replace(' ', '-'), text: TSTATUS[t.status], 'data-k': 'ts-' + t.id,
          'aria-label': `${t.title}: ${TSTATUS[t.status].toLowerCase()}. Pulsa para marcar como ${TSTATUS[TNEXT[t.status]].toLowerCase()}`,
          title: `Pulsa para marcar como ${TSTATUS[TNEXT[t.status]].toLowerCase()}`,
          onclick: () => setTopic(s, t, { status: TNEXT[t.status] }, `«${t.title}»: ${TSTATUS[TNEXT[t.status]].toLowerCase()}.`),
        }),
        h('div', { class: 'topic-main' },
          h('b', { text: t.title }),
          h('small', { text: `Último cambio: ${fmt.date(t.updated)}` }),
          t.note ? h('p', { class: 'pre small', text: t.note }) : null,
          t.taskIds.length ? h('ul', { class: 'links', 'aria-label': 'Tareas vinculadas' }, t.taskIds.map((id) => h('li', {},
            h('span', { text: titles.get(id) || 'Tarea' }),
            h('button', { type: 'button', class: 'x', text: '×', 'data-k': `ul-${t.id}-${id}`, 'aria-label': `Quitar el vínculo con ${titles.get(id) || 'la tarea'}`,
              onclick: () => setTopic(s, t, { taskIds: t.taskIds.filter((x) => x !== id) }, 'Vínculo quitado.') })))) : null),
        h('span', { class: 'acts' },
          btn(t.note ? 'Editar nota' : 'Nota', () => topicNote(s, t), 'mini-btn ghost', 'tn-' + t.id),
          free.length ? btn('Vincular tarea', () => linkTask(s, t, free), 'mini-btn ghost', 'tl-' + t.id) : null));
    };
    return [
      h('section', { class: 'panel' },
        h('header', { class: 'panel-head' }, h('h2', { text: s.plan.name }),
          h('div', { class: 'row tight' },
            fresh.length ? btn(`Añadir los temas nuevos del plan (${fresh.length})`, () => planOp(s, { op: 'addNewTopics' }, `${fmt.count(fresh.length, 'tema añadido', 'temas añadidos')}.`), 'mini-btn', 'pl-fresh') : null,
            btn('PDF de progreso', () => planPdf(s), 'mini-btn', 'pl-pdf'),
            plans.length ? btn('Cambiar plan', () => assignPlan({ studentId: s.id }), 'mini-btn ghost', 'pl-change') : null,
            btn('Quitar plan', async () => (await ask({ title: '¿Quitar el plan?', text: `${s.name} dejará de tener «${s.plan.name}» y se perderán el estado y las notas de sus ${fmt.count(pr.total, 'tema', 'temas')}. No se puede deshacer (salvo restableciendo una copia).`, ok: 'Quitar' }))
              && save({ kind: 'students', op: 'upsert', item: { id: s.id, plan: null } }, 'Plan quitado.'), 'mini-btn ghost danger-text', 'pl-remove'))),
        h('p', { class: 'sub', text: countText(pr) }), pbar(pr),
        next ? h('p', { class: 'sub' }, 'Próximo tema: ', h('b', { text: next.title }), ` (${next.block})`) : h('p', { class: 'sub', text: 'Todos los temas dominados.' }),
        orphan ? h('p', { class: 'note-info', text: 'El plan general del que salió ya no existe; la copia del alumno se conserva.' }) : null,
        stalled ? h('p', { class: 'warnline', text: `Estancado: ningún cambio de tema en ${fmt.count(stalled.days, 'día', 'días')} (aviso a partir de ${S.data.settings.stallDays}, se cambia en Ajustes).` }) : null),
      ...pr.blocks.map((b) => panel(b.block, h('span', { class: 'sub', text: countText(b) }), pbar(b), h('ul', { class: 'topics' }, b.topics.map(topicRow)))),
    ];
  }
  function topicNote(s, t) {
    form({
      title: 'Nota del tema', intro: `«${t.title}» · ${s.name}`, values: { note: t.note },
      fields: [{ name: 'note', label: 'Nota', type: 'textarea', rows: 4, placeholder: 'Qué domina, qué falta…', validate: (v) => (v.trim().length > 2000 ? 'Máximo 2000 caracteres.' : '') }],
      onSubmit: (v) => save({ kind: 'students', op: 'topic', id: s.id, topicId: t.id, item: { note: v.note.trim() } }, 'Nota guardada.', true),
    });
  }
  function linkTask(s, t, free) {
    form({
      title: 'Vincular tarea', intro: `«${t.title}» · ${s.name}. La tarea sigue en la biblioteca; asignarla al alumno se hace aparte.`, values: { taskId: free[0].id },
      fields: [{ name: 'taskId', label: 'Tarea de la biblioteca', type: 'select', options: free.slice().sort((a, b) => a.title.localeCompare(b.title, 'es')).map((x) => [x.id, `${x.title} (${KIND[x.kind]})`]) }],
      submit: 'Vincular',
      onSubmit: (v) => save({ kind: 'students', op: 'topic', id: s.id, topicId: t.id, item: { taskIds: [...t.taskIds, v.taskId] } }, 'Tarea vinculada.', true),
    });
  }
  function planPdf(s) {
    form({
      title: 'PDF de progreso', intro: `Informe de ${s.name} con su plan de estudio (estado actual), notas de progreso, clases y tareas de todo el historial. No incluye el contacto.`,
      values: { includeNotes: false, includePayments: false, open: true },
      fields: [
        { name: 'includeNotes', label: 'Incluir notas de los temas del plan', type: 'checkbox' },
        { name: 'includePayments', label: 'Incluir cobros (importes y saldo)', type: 'checkbox' },
        { name: 'open', label: 'Abrir el PDF al terminar', type: 'checkbox' },
      ],
      submit: 'Generar PDF',
      onSubmit: async (v) => {
        const r = await call(api.report({ kind: 'progreso', studentId: s.id, from: '', to: '', ...v }), null, true);
        if (r.ok) notify(`PDF guardado en ${r.file}`);
        return r;
      },
    });
  }
  // Asignar un plan a un alumno (copia). Si ya tenía uno, se pide confirmación porque se pierde su progreso.
  function assignPlan({ studentId, planId }) {
    if (needStudents()) return;
    const plans = S.data.plans.filter((p) => p.topics.length).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    if (!plans.length) { notify('Añade temas al plan antes de asignarlo.', 'error'); return; }
    const current = (sid) => { const x = ix().byId.get(sid); return x && x.plan; };
    form({
      title: 'Asignar plan de estudio',
      intro: 'Se copia el plan a la ficha del alumno con todos los temas pendientes. Cambiar después el plan general no altera esta copia.',
      values: { studentId: studentId || ix().sorted[0].id, planId: planId && plans.some((p) => p.id === planId) ? planId : plans[0].id },
      fields: [
        { name: 'studentId', label: 'Alumno', type: 'select', options: studentOptions() },
        { name: 'planId', label: 'Plan', type: 'select', options: plans.map((p) => [p.id, `${p.name} (${fmt.count(p.topics.length, 'tema', 'temas')})`]) },
      ],
      preview: (v) => { const c = current(v.studentId); return c ? `Ya tiene «${c.name}» (${countText(L.planProgress(c))}). Al asignar se sustituye y se pierde ese progreso.` : ''; },
      submit: 'Asignar',
      onSubmit: async (v) => {
        const c = current(v.studentId);
        if (c && !(await ask({ title: '¿Sustituir el plan?', text: `${nameOf(v.studentId)} perderá el estado y las notas de «${c.name}».`, ok: 'Sustituir' }))) return { ok: false, canceled: true };
        return save({ kind: 'students', op: 'assignPlan', id: v.studentId, planId: v.planId }, `Plan asignado a ${nameOf(v.studentId)}.`, true);
      },
    });
  }

  // Editor de planes: lista a la izquierda, detalle a la derecha.
  const savePlan = (item, msg) => save({ kind: 'plans', op: 'upsert', item }, msg, true);
  function newPlan() {
    form({
      title: 'Nuevo plan de estudio',
      intro: 'Parte de una plantilla de fábrica (tácticas, finales, aperturas y estrategia) o de un plan vacío. Después puedes editar bloques y temas.',
      values: { source: 'principiante', name: '', level: '' },
      fields: [
        { name: 'source', label: 'Empezar desde', type: 'select', options: [...L.PLAN_TEMPLATES.map((t) => [t.key, `Plantilla: ${t.name.toLowerCase()} (${fmt.count(t.topics.length, 'tema', 'temas')})`]), ['vacio', 'Plan vacío']] },
        { name: 'name', label: 'Nombre', placeholder: 'Si lo dejas vacío, el de la plantilla', validate: (v, all) => (all.source === 'vacio' && !v ? 'Escribe un nombre.' : v.length > 120 ? 'Máximo 120 caracteres.' : '') },
        { name: 'level', label: 'Nivel', placeholder: 'Opcional, p. ej. 1200-1500', validate: (v) => (v.length > 40 ? 'Máximo 40 caracteres.' : '') },
      ],
      submit: 'Crear plan',
      onSubmit: async (v) => {
        const base = v.source === 'vacio' ? { name: v.name, level: v.level, topics: [] } : L.planFromTemplate(v.source);
        const r = await savePlan({ ...base, ...(v.name ? { name: v.name } : {}), ...(v.level ? { level: v.level } : {}) }, 'Plan creado.');
        if (r.ok) { view = 'planes'; ui.planes.sel = r.id; render(true); }
        return r;
      },
    });
  }
  function editPlanInfo(p) {
    form({
      title: 'Editar plan', values: { name: p.name, level: p.level },
      fields: [
        { name: 'name', label: 'Nombre', required: 'Escribe un nombre.', validate: (v) => (v.length > 120 ? 'Máximo 120 caracteres.' : '') },
        { name: 'level', label: 'Nivel', validate: (v) => (v.length > 40 ? 'Máximo 40 caracteres.' : '') },
      ],
      onSubmit: (v) => savePlan({ id: p.id, ...v }, 'Plan guardado.'),
    });
  }
  function editTopic(p, t, block) {
    const blocks = [...new Set(p.topics.map((x) => x.block))];
    const NEW = ''; // ningún bloque puede llamarse '' (es obligatorio)
    form({
      title: t ? 'Editar tema' : 'Nuevo tema', intro: `Plan «${p.name}». Los alumnos que ya lo tienen no cambian; los temas nuevos se les añaden con «Añadir los temas nuevos del plan».`,
      values: { block: (t && t.block) || block || blocks[0] || NEW, newBlock: '', title: t ? t.title : '', description: t ? t.description : '' },
      fields: [
        { name: 'block', label: 'Bloque', type: 'select', options: [...blocks.map((b) => [b, b]), [NEW, 'Otro bloque nuevo…']] },
        { name: 'newBlock', label: 'Nombre del bloque nuevo', show: (v) => v.block === NEW, required: 'Escribe el nombre del bloque.', validate: (v) => (v.length > 80 ? 'Máximo 80 caracteres.' : '') },
        { name: 'title', label: 'Tema', required: 'Escribe el tema.', validate: (v) => (v.length > 200 ? 'Máximo 200 caracteres.' : '') },
        { name: 'description', label: 'Descripción', type: 'textarea', rows: 3, validate: (v) => (v.trim().length > 2000 ? 'Máximo 2000 caracteres.' : '') },
      ],
      onSubmit: (v) => {
        const item = { block: v.block === NEW ? v.newBlock : v.block, title: v.title, description: v.description.trim() };
        const topics = t ? p.topics.map((x) => (x.id === t.id ? { ...x, ...item } : x)) : [...p.topics, item];
        return savePlan({ id: p.id, topics }, t ? 'Tema guardado.' : 'Tema añadido.');
      },
      onDelete: t ? () => deleteTopic(p, t) : null,
    });
  }
  async function deleteTopic(p, t) {
    if (!(await ask({ title: '¿Borrar el tema?', text: `«${t.title}» se quita del plan «${p.name}». Los alumnos que ya lo tienen lo conservan.` }))) return false;
    return (await savePlan({ id: p.id, topics: p.topics.filter((x) => x.id !== t.id) }, 'Tema borrado.')).ok;
  }
  // Sube o baja un tema dentro de su bloque.
  function moveTopic(p, t, dir) {
    const same = p.topics.filter((x) => x.block === t.block), j = same.indexOf(t) + dir;
    if (j < 0 || j >= same.length) return;
    const a = p.topics.indexOf(t), b = p.topics.indexOf(same[j]), topics = p.topics.slice();
    [topics[a], topics[b]] = [topics[b], topics[a]];
    savePlan({ id: p.id, topics });
  }
  function planDetail(p) {
    const users = ix().sorted.filter((s) => s.plan && s.plan.planId === p.id);
    const blocks = L.planProgress({ topics: p.topics.map((t) => ({ ...t, status: 'pendiente' })) }).blocks;
    return h('div', { class: 'ficha' },
      h('header', { class: 'panel' },
        h('div', { class: 'ficha-id' }, h('h2', { text: p.name }),
          h('p', { class: 'sub', text: [p.level, fmt.count(p.topics.length, 'tema', 'temas'), fmt.count(blocks.length, 'bloque', 'bloques')].filter(Boolean).join(' · ') })),
        h('div', { class: 'row tight' },
          btn('Asignar a un alumno', () => assignPlan({ planId: p.id }), 'mini-btn', 'pd-assign'),
          btn('Añadir tema', () => editTopic(p, null), 'mini-btn', 'pd-topic'),
          btn('Editar nombre y nivel', () => editPlanInfo(p), 'mini-btn ghost', 'pd-edit'),
          btn('Duplicar', async () => { const r = await savePlan({ ...p, id: undefined, name: `${p.name} (copia)`.slice(0, 120) }, 'Plan duplicado.'); if (r.ok) { ui.planes.sel = r.id; render(); } }, 'mini-btn ghost', 'pd-dup'),
          btn('Borrar', async () => {
            if (!(await ask({ title: `¿Borrar el plan «${p.name}»?`, text: users.length ? `${fmt.count(users.length, 'alumno lo tiene asignado y conserva', 'alumnos lo tienen asignado y conservan')} su copia y su progreso.` : 'Ningún alumno lo tiene asignado.' }))) return;
            await save({ kind: 'plans', op: 'delete', id: p.id }, 'Plan borrado.');
          }, 'mini-btn ghost danger-text', 'pd-del'))),
      panel(`Alumnos con este plan (${users.length})`, null,
        users.length ? h('ul', { class: 'ptopics' }, users.map((s) => {
          const fresh = L.newPlanTopics(S.data, s).length;
          return h('li', { class: 'ptopic' },
            h('span', {}, studentLink(s.id), h('small', { class: 'muted', text: ` · ${countText(L.planProgress(s.plan))}${fresh ? ` · ${fmt.count(fresh, 'tema nuevo', 'temas nuevos')} sin añadir` : ''}` })),
            h('span', { class: 'acts' }, fresh ? btn('Añadir temas nuevos', () => planOp(s, { op: 'addNewTopics' }, `${fmt.count(fresh, 'tema añadido', 'temas añadidos')} a ${s.name}.`), 'mini-btn', 'pf-' + s.id) : null,
              btn('Ver plan', () => go('alumnos', { sel: s.id, q: '', tab: 'plan' }), 'mini-btn ghost', 'pv-' + s.id)));
        })) : empty('Ningún alumno tiene este plan.', btn('Asignar a un alumno', () => assignPlan({ planId: p.id }), 'mini-btn', 'pd-assign2'))),
      blocks.length ? blocks.map((b) => panel(`${b.block} (${b.total})`, btn('Añadir tema', () => editTopic(p, null, b.block), 'mini-btn ghost', 'pb-' + b.block),
        h('ul', { class: 'ptopics' }, b.topics.map((x, i) => {
          const t = p.topics.find((y) => y.id === x.id);
          return h('li', { class: 'ptopic' },
            h('span', { class: 'topic-main' }, h('b', { text: t.title }), t.description ? h('small', { text: t.description }) : null),
            h('span', { class: 'acts' },
              h('button', { type: 'button', class: 'icon-btn', text: '↑', disabled: i === 0, 'aria-label': `Subir «${t.title}»`, 'data-k': 'up-' + t.id, onclick: () => moveTopic(p, t, -1) }),
              h('button', { type: 'button', class: 'icon-btn', text: '↓', disabled: i === b.topics.length - 1, 'aria-label': `Bajar «${t.title}»`, 'data-k': 'dn-' + t.id, onclick: () => moveTopic(p, t, 1) }),
              btn('Editar', () => editTopic(p, t), 'mini-btn ghost', 'pe-' + t.id)));
        }))))
        : empty('El plan no tiene temas. Añade el primero.', btn('Añadir tema', () => editTopic(p, null), 'btn small', 'pd-topic2')));
  }
  VIEWS.planes = (root, actions) => {
    const u = ui.planes, plans = S.data.plans.slice().sort((a, b) => a.name.localeCompare(b.name, 'es'));
    actions.append(btn('Nuevo plan', newPlan, 'btn small', 'a-plan'));
    root.append(h('p', { class: 'note-info', text: 'Cada alumno recibe una copia del plan con el estado de cada tema (pendiente, en curso o dominado). Editar o borrar un plan no cambia lo que ya tienen los alumnos.' }));
    if (!plans.length) { root.append(empty('Todavía no hay planes. Crea uno desde una plantilla (principiante, intermedio o avanzado) o vacío.', btn('Nuevo plan', newPlan, 'btn small', 'e-plan'))); return; }
    if (!plans.some((p) => p.id === u.sel)) u.sel = plans[0].id;
    const using = (pid) => S.data.students.filter((s) => s.plan && s.plan.planId === pid).length;
    root.append(h('div', { class: 'split' },
      h('div', { class: 'list-pane panel' },
        h('p', { class: 'sub', text: fmt.count(plans.length, 'plan', 'planes') }),
        h('ul', { class: 'slist', 'aria-label': 'Planes' }, plans.map((p) => h('li', {}, h('button', {
          type: 'button', class: 'srow' + (p.id === u.sel ? ' sel' : ''), 'aria-current': p.id === u.sel ? 'true' : null, 'data-k': 'prow-' + p.id,
          onclick: () => { u.sel = p.id; render(); },
        }, h('span', { class: 'nm', text: p.name }), h('small', { text: [p.level, fmt.count(p.topics.length, 'tema', 'temas')].filter(Boolean).join(' · ') }),
        h('span', { class: 'bal', text: String(using(p.id)), title: 'Alumnos con este plan', 'aria-label': fmt.count(using(p.id), 'alumno con este plan', 'alumnos con este plan') })))))),
      h('div', { class: 'detail-pane' }, planDetail(plans.find((p) => p.id === u.sel)))));
  };

  function paymentTable(pays, showStudent) {
    return h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Fecha' }), showStudent ? h('th', { text: 'Alumno' }) : null, h('th', { class: 'num', text: 'Importe' }), h('th', { class: 'num', text: 'Clases' }), h('th', { text: 'Nota' }), h('th', { text: '', 'aria-label': 'Acciones' }))),
      h('tbody', {}, pays.map((p) => h('tr', {},
        h('td', { text: fmt.date(p.date) }), showStudent ? h('td', {}, studentLink(p.studentId)) : null,
        h('td', { class: 'num', text: money(p.amount) }), h('td', { class: 'num', text: String(p.lessons) }), h('td', { class: 'note', text: p.note || '' }),
        h('td', { class: 'acts' }, btn('Recibo', () => receipt(p), 'mini-btn ghost', 'rc-' + p.id), btn('Editar', () => editPayment(p), 'mini-btn', 'ep-' + p.id), btn('Borrar', () => deletePayment(p), 'mini-btn ghost danger-text', 'dp-' + p.id))))));
  }

  // Recibo informativo en PDF (no es una factura). Se abre al guardarlo.
  async function receipt(p) {
    const r = await call(api.receipt({ paymentId: p.id, open: true }), null);
    if (r.ok) notify(`Recibo guardado en ${r.file}`);
  }

  // Hoja de ejercicios en PDF con varias posiciones (máx. 12) de la biblioteca.
  function sheetDialog() {
    const MAX = 12, o = ui.hoja;
    const pos = S.data.tasks.filter((t) => t.kind === 'posicion' && t.fen).sort((a, b) => a.title.localeCompare(b.title, 'es'));
    if (!pos.length) { notify('No hay posiciones (FEN) en la biblioteca. Crea una tarea de tipo «Posición».', 'error'); return; }
    const ids = new Set(pos.map((t) => t.id));
    form({
      title: 'Hoja de ejercicios (PDF)',
      intro: `Elige hasta ${MAX} posiciones. Cada una sale con su tablero y a quién le toca mover.`,
      values: { taskIds: o.taskIds.filter((id) => ids.has(id)), title: o.title, studentId: o.studentId && ix().byId.has(o.studentId) ? o.studentId : '', solutions: o.solutions, open: o.open },
      fields: [
        { name: 'taskIds', label: 'Posiciones', type: 'checks', options: pos.map((t) => [t.id, t.title]), required: 'Elige al menos una posición.', validate: (v) => (v.length > MAX ? `Máximo ${MAX} posiciones (has elegido ${v.length}).` : '') },
        { name: 'title', label: 'Título', required: 'Escribe un título.', validate: (v) => (v.length > 120 ? 'Máximo 120 caracteres.' : '') },
        { name: 'studentId', label: 'Alumno (opcional)', type: 'select', options: studentOptions(['', 'Sin nombre (línea en blanco)']) },
        { name: 'solutions', label: 'Añadir una página de soluciones con la nota de cada tarea', type: 'checkbox' },
        { name: 'open', label: 'Abrir el PDF al terminar', type: 'checkbox' },
      ],
      preview: (v) => (v.taskIds.length ? `${fmt.count(v.taskIds.length, 'posición elegida', 'posiciones elegidas')} de ${MAX} como máximo.` : ''),
      submit: 'Generar PDF',
      onSubmit: async (v) => {
        Object.assign(o, v);
        for (const id of v.taskIds) { // FEN no válida: se avisa antes de generar
          const t = pos.find((x) => x.id === id), r = await window.CrmBoard.resolve(t.fen);
          if (!r || !r.ok) return { ok: false, field: 'taskIds', error: `La FEN de «${t.title}» no es válida: ${(r && r.error) || 'revísala en la tarea'}` };
        }
        const r = await call(api.sheet(v), null, true);
        if (r.ok) notify(`Hoja guardada en ${r.file}`);
        return r;
      },
    });
  }

  VIEWS.cobros = (root, actions) => {
    const c = ui.cobros, lowN = S.stats.lowBalance.length;
    actions.append(btn('Nuevo cobro', () => editPayment(), 'btn small', 'a-pay'));
    root.append(h('p', { class: 'note-info', text: `Saldo = clases pagadas − clases hechas. Aviso cuando a un alumno activo con clases dadas le quedan ${S.data.settings.lowBalance} o menos (se cambia en Ajustes). Solo es un registro: no se cobra nada desde aquí.` }));
    const q = norm(c.q);
    const rows = ix().sorted.filter((s) => (!c.low || isLow(s.id)) && (!q || norm(s.name).includes(q)));
    const bal = h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ...['Alumno', 'Pagadas', 'Dadas', 'Saldo', 'Cobrado'].map((t, i) => h('th', { class: i ? 'num' : null, text: t })), h('th', { 'aria-label': 'Acciones' }))),
      h('tbody', {}, rows.map((s) => {
        const b = S.balances[s.id];
        return h('tr', { class: isLow(s.id) ? 'low' : '' },
          h('td', {}, studentLink(s.id), s.active ? null : h('small', { class: 'muted', text: ' (inactivo)' })),
          h('td', { class: 'num', text: String(b.paid) }), h('td', { class: 'num', text: String(b.done) }),
          h('td', { class: 'num' }, h('b', { class: 'bal' + (isLow(s.id) ? ' low' : ''), text: String(b.balance) }), isLow(s.id) ? h('span', { class: 'sr', text: ' saldo bajo' }) : null),
          h('td', { class: 'num', text: money(b.charged) }),
          h('td', { class: 'acts' }, btn('Cobro', () => editPayment(null, { studentId: s.id }), 'mini-btn', 'cp-' + s.id)));
      })));
    root.append(panel('Saldo por alumno', h('div', { class: 'row tight' },
      h('input', { type: 'search', class: 'search small', placeholder: 'Buscar alumno', value: c.q, 'aria-label': 'Buscar alumno en cobros', 'data-k': 'co-search', oninput: (e) => { c.q = e.target.value; render(); } }),
      h('button', { type: 'button', class: 'mini-btn ghost' + (c.low ? ' on' : ''), 'aria-pressed': String(c.low), 'data-k': 'co-low', text: `Solo saldo bajo (${lowN})`, onclick: () => { c.low = !c.low; render(); } })),
    rows.length ? bal : empty(S.data.students.length ? (c.low ? 'Ningún alumno tiene saldo bajo.' : 'Ningún alumno coincide.') : 'Todavía no hay alumnos.')));

    const pays = S.data.payments.slice().sort(desc);
    root.append(panel(`Cobros registrados (${pays.length})`, null,
      pays.length ? paymentTable(pays.slice(0, c.limit), true) : empty('No hay cobros. Registra el primer bono con «Nuevo cobro».'),
      pays.length > c.limit ? btn(`Mostrar ${Math.min(100, pays.length - c.limit)} más`, () => { c.limit += 100; render(); }, 'mini-btn ghost', 'co-more') : null));
  };

  VIEWS.tareas = (root, actions) => {
    const t = ui.tareas;
    actions.append(btn('Nueva tarea', () => editTask(), 'btn small', 'a-task'));
    if (S.data.tasks.some((x) => x.kind === 'posicion' && x.fen)) actions.append(btn('Hoja de ejercicios', sheetDialog, 'btn small ghost', 'a-sheet'));
    const q = norm(t.q);
    const tasks = S.data.tasks.filter((x) => !q || norm(`${x.title} ${x.note}`).includes(q)).sort((a, b) => a.title.localeCompare(b.title, 'es'));
    if (!S.data.tasks.length) { root.append(empty('La biblioteca está vacía. Añade posiciones (FEN) o partidas (PGN o enlace) para asignarlas a tus alumnos.', btn('Nueva tarea', () => editTask(), 'btn small', 'e-task'))); return; }
    root.append(h('div', { class: 'toolbar' }, h('input', { type: 'search', class: 'search', placeholder: 'Buscar tarea', value: t.q, 'aria-label': 'Buscar tarea', 'data-k': 'ta-search', oninput: (e) => { t.q = e.target.value; render(); } }),
      h('p', { class: 'sub', text: fmt.count(tasks.length, 'tarea', 'tareas') })));
    root.append(h('div', { class: 'tasks' }, tasks.map((x) => {
      const done = x.assigned.filter((a) => a.done).length;
      return h('article', { class: 'task panel' },
        window.CrmBoard.mini(x.kind === 'posicion' ? x.fen : x.pgn, `Tablero de ${x.title}`),
        h('div', { class: 'task-body' },
          h('h3', { text: x.title }),
          h('p', { class: 'sub', text: `${KIND[x.kind]} · ${x.assigned.length ? `${done}/${x.assigned.length} hechas` : 'sin asignar'}` }),
          x.note ? h('p', { class: 'pre small', text: x.note }) : null,
          x.link ? h('button', { type: 'button', class: 'link', text: 'Abrir enlace ↗', title: x.link, onclick: () => call(api.openLink(x.link)) }) : null,
          x.assigned.length ? h('ul', { class: 'assigned' }, x.assigned.map((a) => h('li', { class: a.done ? 'done' : '' },
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.done, 'data-k': `ta-${x.id}-${a.studentId}`, onchange: (e) => setAssigned(x, a.studentId, { done: e.target.checked }) }),
              h('span', { text: nameOf(a.studentId) })),
            h('small', { text: fmt.dm(a.date) }),
            h('button', { type: 'button', class: 'x', text: '×', 'aria-label': `Quitar asignación a ${nameOf(a.studentId)}`, 'data-k': `un-${x.id}-${a.studentId}`, onclick: () => unassign(x, a.studentId) })))) : null,
          h('div', { class: 'row tight' },
            btn('Asignar', () => assignTask(x), 'mini-btn', 'as-' + x.id), btn('Editar', () => editTask(x), 'mini-btn ghost', 'et-' + x.id),
            btn('Borrar', () => deleteTask(x), 'mini-btn ghost danger-text', 'dt-' + x.id))));
    })));
    if (!tasks.length) root.append(empty('Ninguna tarea coincide con la búsqueda.'));
  };

  VIEWS.recordatorios = (root) => {
    root.append(h('p', { class: 'note-info', text: `Se calculan solos cada vez que abres el CRM: alumnos activos sin clase hecha ni programada en ${S.data.settings.reminderDays} días, saldo bajo, planes de estudio sin cambios en ${S.data.settings.stallDays} días y clases pasadas sin marcar. No se envía nada a nadie.` }));
    if (!S.reminders.length) { root.append(empty('Todo al día. No hay recordatorios.')); return; }
    for (const type of ['sin-marcar', 'saldo-bajo', 'estancado', 'sin-clase']) {
      const list = S.reminders.filter((r) => r.type === type);
      if (list.length) root.append(panel(`${REM_GROUP[type]} (${list.length})`, null, h('ul', { class: 'rems' }, list.map(reminderItem))));
    }
  };

  VIEWS.informes = (root) => {
    const o = ui.informe;
    if (o.studentId && !ix().byId.has(o.studentId)) o.studentId = '';
    if (!o.studentId && S.data.students.length) o.studentId = ix().sorted[0].id;
    const t = S.today, y = +t.slice(0, 4), m = +t.slice(5, 7);
    const monthEnd = (yy, mm) => L.addDays(`${mm === 12 ? yy + 1 : yy}-${String(mm === 12 ? 1 : mm + 1).padStart(2, '0')}-01`, -1);
    const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
    const PERIODS = {
      mes: ['Este mes', t.slice(0, 7) + '-01', monthEnd(y, m)],
      anterior: ['Mes anterior', `${py}-${String(pm).padStart(2, '0')}-01`, monthEnd(py, pm)],
      anio: ['Este año', `${y}-01-01`, `${y}-12-31`],
      todo: ['Todo', '', ''],
      otro: ['Personalizado', o.from, o.to],
    };
    const err = h('p', { class: 'form-error', role: 'alert' });
    const res = h('p', { class: 'ok-line', role: 'status' });
    const from = h('input', { type: 'date', value: o.from, 'aria-label': 'Desde', onchange: (e) => { o.from = e.target.value; } });
    const to = h('input', { type: 'date', value: o.to, 'aria-label': 'Hasta', onchange: (e) => { o.to = e.target.value; } });
    const gen = h('button', { type: 'submit', class: 'btn', 'data-k': 'rep-go' }, 'Generar PDF ', h('span', { class: 'arrow', text: '↗' }));
    const radio = (k, title, text) => h('label', { class: 'choice' + (o.kind === k ? ' on' : '') },
      h('input', { type: 'radio', name: 'rk', value: k, checked: o.kind === k, onchange: () => { o.kind = k; render(); } }),
      h('b', { text: title }), h('small', { text }));
    const f = h('form', { class: 'report panel', novalidate: true },
      h('fieldset', {}, h('legend', { text: 'Informe' }), h('div', { class: 'choices' },
        radio('gestion', 'Gestión', 'Todos los alumnos: nivel, clases hechas, saldo, cobrado e ingresos del periodo.'),
        radio('progreso', 'Progreso por alumno', 'Para el alumno o sus padres: ficha, objetivos, notas, plan de estudio, clases y tareas.'))),
      o.kind === 'progreso' ? (S.data.students.length ? selectEl('Alumno', studentOptions(), o.studentId, (v) => { o.studentId = v; }, 'block') : h('p', { class: 'form-error', text: 'No hay alumnos todavía.' })) : null,
      h('fieldset', {}, h('legend', { text: 'Periodo' }),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Periodo' }, Object.entries(PERIODS).map(([k, [lab]]) => h('button', {
          type: 'button', text: lab, 'aria-pressed': String(o.period === k), 'data-k': 'per-' + k,
          onclick: () => { o.period = k; if (k !== 'otro') { o.from = PERIODS[k][1]; o.to = PERIODS[k][2]; } render(); },
        }))),
        o.period === 'otro' ? h('div', { class: 'row tight' }, h('label', { class: 'inline' }, h('span', { text: 'Desde' }), from), h('label', { class: 'inline' }, h('span', { text: 'Hasta' }), to))
          : h('p', { class: 'sub', text: o.period === 'todo' ? 'Sin límite de fechas.' : `${fmt.date(PERIODS[o.period][1])} – ${fmt.date(PERIODS[o.period][2])}` })),
      o.kind === 'progreso' ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o.includePayments, onchange: (e) => { o.includePayments = e.target.checked; } }),
        h('span', { text: 'Incluir cobros (importes y saldo). Desmárcalo si el informe es para el alumno o sus padres y no quieres mostrar dinero.' })) : null,
      o.kind === 'progreso' ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o.includeNotes, onchange: (e) => { o.includeNotes = e.target.checked; } }),
        h('span', { text: 'Incluir notas de los temas del plan de estudio (el plan sale con su estado actual si el alumno tiene uno).' })) : null,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: o.open, onchange: (e) => { o.open = e.target.checked; } }), h('span', { text: 'Abrir el PDF al terminar' })),
      err, h('div', { class: 'row' }, gen, res));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = ''; res.textContent = '';
      const [, pf, pt] = o.period === 'otro' ? [0, o.from, o.to] : PERIODS[o.period];
      if (o.period === 'otro' && ((pf && !L.isDate(pf)) || (pt && !L.isDate(pt)))) { err.textContent = 'Las fechas del periodo no son válidas.'; return; }
      if (pf && pt && pf > pt) { err.textContent = '«Desde» no puede ser posterior a «Hasta».'; return; }
      if (o.kind === 'progreso' && !o.studentId) { err.textContent = 'Elige un alumno.'; return; }
      gen.disabled = true; res.textContent = 'Generando…';
      const r = await call(api.report({ kind: o.kind, studentId: o.kind === 'progreso' ? o.studentId : undefined, from: pf || '', to: pt || '', includePayments: o.kind === 'progreso' && o.includePayments, includeNotes: o.kind === 'progreso' && o.includeNotes, open: o.open }), null, true);
      gen.disabled = false;
      res.textContent = r.ok ? `PDF guardado en ${r.file}` : '';
      if (!r.ok && !r.canceled) err.textContent = r.error || 'No se pudo generar el informe.';
    });
    root.append(f);
  };

  VIEWS.ajustes = (root) => {
    const st = S.data.settings;
    const prof = h('form', { class: 'panel', novalidate: true });
    const fTeacher = h('input', { id: 'setT', value: st.teacher, maxlength: 120, placeholder: 'Tu nombre (sale en los informes)' });
    const fDays = h('input', { id: 'setD', type: 'number', min: 1, max: 365, value: String(st.reminderDays) });
    const fLow = h('input', { id: 'setL', type: 'number', min: 0, max: 100, value: String(st.lowBalance) });
    const fNot = h('input', { id: 'setN', type: 'number', min: 0, max: 240, value: String(st.notifyMinutes) });
    const fStall = h('input', { id: 'setS', type: 'number', min: 1, max: 365, value: String(st.stallDays) });
    const msg = h('p', { class: 'form-error', role: 'alert' });
    add(prof, [
      h('h2', { text: 'Datos del profesor y avisos' }),
      h('div', { class: 'fields' },
        h('div', { class: 'field' }, h('label', { for: 'setT', text: 'Nombre del profesor' }), fTeacher),
        h('div', { class: 'field half' }, h('label', { for: 'setD', text: 'Días sin clase para recordar' }), fDays, h('p', { class: 'field-hint', text: 'Avisa si un alumno activo no tiene clase hecha ni programada en ese plazo.' })),
        h('div', { class: 'field half' }, h('label', { for: 'setL', text: 'Aviso de saldo bajo (clases)' }), fLow, h('p', { class: 'field-hint', text: 'Avisa cuando el saldo es igual o menor.' })),
        h('div', { class: 'field half' }, h('label', { for: 'setN', text: 'Aviso del sistema antes de cada clase (min)' }), fNot, h('p', { class: 'field-hint', text: 'Con el CRM abierto: resumen de las clases de hoy al abrirlo y aviso antes de cada una. 0 = sin avisos.' })),
        h('div', { class: 'field half' }, h('label', { for: 'setS', text: 'Días sin avanzar en el plan de estudio' }), fStall, h('p', { class: 'field-hint', text: 'Marca como estancado a un alumno activo con temas sin dominar y ningún cambio de tema en ese plazo.' }))),
      msg, h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn small', text: 'Guardar ajustes', 'data-k': 'set-save' })),
    ]);
    prof.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = fDays.value.trim(), l = fLow.value.trim(), nm = fNot.value.trim(), sd = fStall.value.trim();
      msg.textContent = !/^\d+$/.test(d) || +d < 1 || +d > 365 ? 'Los días de recordatorio deben ser un número entre 1 y 365.'
        : !/^\d+$/.test(l) || +l > 100 ? 'El aviso de saldo bajo debe ser un número entre 0 y 100.'
          : !/^\d+$/.test(nm) || +nm > 240 ? 'El aviso antes de cada clase debe ser un número entre 0 y 240 minutos.'
            : !/^\d+$/.test(sd) || +sd < 1 || +sd > 365 ? 'Los días sin avanzar en el plan deben ser un número entre 1 y 365.' : '';
      if (msg.textContent) return;
      const r = await save({ kind: 'settings', op: 'set', item: { teacher: fTeacher.value.trim(), reminderDays: +d, lowBalance: +l, notifyMinutes: +nm, stallDays: +sd } }, 'Ajustes guardados.', true);
      if (!r.ok) msg.textContent = r.error;
    });

    const backups = h('div', { class: 'backups' }, h('p', { class: 'sub', text: 'Cargando copias…' }));
    const loadBackups = async () => {
      const r = await call(api.backup.list(), null, true);
      if (!r.ok) { backups.replaceChildren(h('p', { class: 'form-error', text: r.error })); return; }
      if (!r.backups.length) { backups.replaceChildren(empty('Aún no hay copias automáticas. Se crea una al guardar el primer cambio de cada día (se guardan las 7 últimas de cada tipo).')); return; }
      backups.replaceChildren(h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Fecha' }), h('th', { text: 'Tipo' }), h('th', { class: 'num', text: 'Tamaño' }), h('th', { 'aria-label': 'Acciones' }))),
        h('tbody', {}, r.backups.map((b) => h('tr', {},
          h('td', { text: fmt.stamp(b.date) }),
          h('td', { text: b.kind === 'diaria' ? 'Diaria' : 'Previa a importar o restablecer' }),
          h('td', { class: 'num', text: fmt.size(b.size) }),
          h('td', { class: 'acts' }, btn('Restablecer', async () => {
            if (!(await ask({ title: '¿Restablecer esta copia?', text: `Se sustituirán todos los datos actuales por los de la copia del ${fmt.stamp(b.date)}. Antes se guarda una copia «previa» del estado actual, por si te arrepientes.`, ok: 'Restablecer' }))) return;
            const x = await call(api.backup.restore(b.name), 'Copia restablecida.');
            if (x.ok) loadBackups();
          }, 'mini-btn', 'rs-' + b.name)))))));
    };

    root.append(h('div', { class: 'cols' }, prof,
      h('section', { class: 'panel' },
        h('h2', { text: 'Copia de seguridad' }),
        h('p', { class: 'warnbox', role: 'note' }, h('b', { text: 'La copia no está cifrada y contiene datos personales ' }), 'de tus alumnos (nombres, contactos, notas y cobros). Guárdala en un lugar seguro y no la compartas.'),
        h('div', { class: 'row' },
          btn('Exportar copia', async () => { const r = await call(api.backup.export(), null); if (r.ok) notify(`Copia guardada en ${r.file}`); }, 'btn small', 'bk-exp'),
          btn('Importar copia…', async () => {
            if (!(await ask({ title: '¿Importar una copia?', text: 'Elegirás un archivo de copia del CRM. Sus datos sustituirán a todos los actuales; antes se guarda una copia «previa» del estado actual.', ok: 'Elegir archivo', danger: false }))) return;
            const r = await call(api.backup.import(), 'Copia importada.');
            if (r.ok) loadBackups();
          }, 'btn small ghost', 'bk-imp')))),
    panel('Copias automáticas', btn('Actualizar', loadBackups, 'mini-btn ghost', 'bk-ref'), h('p', { class: 'sub', text: 'Restablecer sustituye los datos actuales por los de la copia elegida.' }), backups));
    loadBackups();
  };

  // ---------- Arranque ----------
  document.querySelectorAll('#nav button').forEach((b) => { const t = b.querySelector('span').textContent; b.title = t; b.setAttribute('aria-label', t); });
  $('nav').addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (b) go(b.dataset.view); });
  async function start() {
    if (!api) { $('viewTitle').textContent = 'No se pudo iniciar el CRM'; $('view').append(empty('Falta la conexión con el Launcher. Ciérralo y vuelve a abrir el CRM.')); return; }
    const r = await call(api.get(), null, true);
    if (!r.ok) {
      $('viewTitle').textContent = 'No se pudieron cargar los datos';
      $('view').replaceChildren(empty(r.error || 'Error desconocido.', btn('Reintentar', start, 'btn small')));
      return;
    }
    render(true);
  }
  start();
})();

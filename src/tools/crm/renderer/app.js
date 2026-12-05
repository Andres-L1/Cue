// CRM: interfaz. Todo informativo: nada cobra ni envía. Datos vía window.crm (preload.js).
(function () {
  const L = window.CrmLogic;
  const { h, add, fmt, norm, notify, ask, choose, form } = window.ChedexUI;
  const $ = (id) => document.getElementById(id);
  const api = window.crm;

  let S = null; // Estado del núcleo: { data, stats, reminders, balances, today, warning }
  let view = 'inicio';
  // Contexto común con los demás archivos de la interfaz (edit.js, plan.js, sections.js, cargados después).
  // S y view se reasignan: se leen siempre por el getter (C.S, C.view), nunca copiados.
  const C = window.CrmApp = { get S() { return S; }, get view() { return view; }, set view(v) { view = v; } };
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
    $('banner').hidden = !S.warning;
    $('banner').replaceChildren(S.warning || '', S.warning && !S.readOnly ? h('button', { type: 'button', class: 'mini-btn', text: 'Entendido', 'data-k': 'banner-ok', onclick: () => call(api.dismissWarning()) }) : '');
    $('viewTitle').textContent = TITLES[view];
    $('viewEyebrow').textContent = fmt.long(S.today);
    $('viewActions').replaceChildren();
    $('view').replaceChildren();
    $('view').className = 'view v-' + view;
    VIEWS[view]($('view'), $('viewActions'));
    main.scrollTop = top;
    if (fresh) window.ChedexUI.viewIn($('view')); // solo al cambiar de vista, no al refrescar tras guardar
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

  // ---------- Piezas comunes ----------
  function lessonRow(l, { showStudent = true, showDate = true } = {}) {
    return h('li', { class: 'lrow s-' + l.status },
      h('span', { class: 'when' }, showDate ? h('b', { text: fmt.wdm(l.date) }) : null, h('span', { text: `${l.time} · ${fmt.minutes(l.minutes)}` })),
      h('span', { class: 'who' }, showStudent ? studentLink(l.studentId) : null, l.note ? h('small', { text: l.note }) : null),
      pill(l.status),
      h('span', { class: 'acts' },
        l.status === 'programada' ? btn('Hecha', () => C.setStatus(l, 'hecha'), 'mini-btn ok', 'done-' + l.id) : null,
        btn('Editar', () => C.editLesson(l), 'mini-btn', 'edl-' + l.id)));
  }
  function reminderItem(r) {
    const lesson = r.lessonId && S.data.lessons.find((l) => l.id === r.lessonId);
    // El texto de «sin marcar» se compone aquí para mostrar la fecha en formato español.
    const text = lesson ? `${nameOf(lesson.studentId)}: la clase del ${fmt.date(lesson.date)} a las ${lesson.time} sigue sin marcar.` : r.text;
    const acts = r.type === 'sin-marcar' && lesson
      ? [btn('Hecha', () => C.setStatus(lesson, 'hecha'), 'mini-btn ok', 'rh-' + lesson.id), btn('Cancelada', () => C.setStatus(lesson, 'cancelada'), 'mini-btn', 'rc-' + lesson.id)]
      : r.type === 'saldo-bajo' ? [btn('Registrar cobro', () => C.editPayment(null, { studentId: r.studentId }), 'mini-btn', 'rp-' + r.studentId)]
      : r.type === 'estancado' ? [btn('Ver plan', () => go('alumnos', { sel: r.studentId, q: '', tab: 'plan' }), 'mini-btn', 'rpl-' + r.studentId)]
        : [btn('Programar clase', () => C.editLesson(null, { studentId: r.studentId }), 'mini-btn', 'rl-' + r.studentId)];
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
    add(actions, [btn('Nueva clase', () => C.editLesson(), 'btn small', 'a-lesson'), btn('Nuevo alumno', () => C.editStudent(), 'btn small ghost', 'a-student')]);
    if (!S.data.students.length) {
      root.append(h('div', { class: 'welcome panel' },
        h('h2', { text: 'Empieza por tus alumnos' }),
        h('p', { text: 'Crea la ficha de cada alumno; después podrás programar clases, registrar bonos y asignar tareas. Todo se guarda solo en este equipo.' }),
        btn('Crear el primer alumno', () => C.editStudent(), 'btn small', 'w-student')));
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
        st.upcoming.length ? h('ul', { class: 'lrows' }, st.upcoming.map((l) => lessonRow(l))) : empty('No hay clases programadas desde hoy.', btn('Programar una clase', () => C.editLesson(), 'mini-btn', 'e-lesson'))),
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
    actions.append(btn('Nueva clase', () => C.editLesson(null, { date: a.mode === 'mes' && a.date.slice(0, 7) !== S.today.slice(0, 7) ? a.date.slice(0, 7) + '-01' : S.today }), 'btn small', 'a-lesson'),
      btn('Nueva serie', C.newSeries, 'btn small ghost', 'a-series'), btn('Exportar .ics', C.exportIcs, 'btn small ghost', 'a-ics'));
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
      'aria-label': `${l.time}, ${nameOf(l.studentId)}, ${STATUS[l.status]}. Editar clase`, onclick: () => C.editLesson(l),
    }, h('b', { text: l.time }), ' ', h('span', { text: nameOf(l.studentId) }));
    const addBtn = (date) => h('button', { type: 'button', class: 'add-day', text: '+', 'data-k': 'add-' + date, 'aria-label': `Añadir clase el ${fmt.long(date)}`, title: 'Añadir clase', onclick: () => C.editLesson(null, { date, studentId: a.student }) });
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
            h('button', { type: 'button', class: 'wcard-main', 'data-k': 'chip-' + l.id, 'aria-label': `${l.time}, ${nameOf(l.studentId)}, ${STATUS[l.status]}. Editar clase`, onclick: () => C.editLesson(l) },
              h('b', { text: l.time }), h('span', { class: 'nm', text: nameOf(l.studentId) }), h('small', { text: `${fmt.minutes(l.minutes)} · ${STATUS[l.status]}` })),
            l.status === 'programada' ? btn('Hecha', () => C.setStatus(l, 'hecha'), 'mini-btn ok', 'done-' + l.id) : null))
            : h('p', { class: 'free', text: 'Libre' }));
      })));
    }
    if (!S.data.lessons.length) root.append(empty('Aún no hay clases. Pulsa «+» en un día o «Nueva clase» para programar la primera.'));
  };

  VIEWS.alumnos = (root, actions) => {
    const u = ui.alumnos;
    actions.append(btn('Nuevo alumno', () => C.editStudent(), 'btn small', 'a-student'));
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
      h('div', { class: 'detail-pane' }, u.sel ? ficha(ix().byId.get(u.sel)) : empty(S.data.students.length ? 'Elige un alumno de la lista para ver su ficha.' : 'Crea tu primer alumno para empezar.', S.data.students.length ? null : btn('Nuevo alumno', () => C.editStudent(), 'btn small', 'e-student')))));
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
      await save({ kind: 'students', op: 'addNote', id: s.id, note: { date: nDate.value, text } }, 'Nota añadida.');
    };
    const delNote = async (n) => (await ask({ title: '¿Borrar la nota?', text: `Nota del ${fmt.date(n.date)}.` }))
      && save({ kind: 'students', op: 'delNote', id: s.id, noteId: n.id }, 'Nota borrada.');

    return h('article', { class: 'ficha', 'aria-label': `Ficha de ${s.name}` },
      h('header', { class: 'ficha-head panel' },
        h('div', { class: 'ficha-id' },
          h('h2', { text: s.name }),
          h('p', { class: 'sub' }, s.active ? 'Activo' : 'Inactivo', ' · ', fmt.count(b.done, 'clase hecha', 'clases hechas'), ' · cobrado ', money(b.charged))),
        h('div', { class: 'saldo' + (isLow(s.id) ? ' low' : '') }, h('small', { text: 'Saldo' }), h('b', { text: String(b.balance) }), h('small', { text: `${b.paid} pagadas · ${b.done} dadas` })),
        h('div', { class: 'row tight ficha-acts' },
          btn('Nueva clase', () => C.editLesson(null, { studentId: s.id }), 'mini-btn', 'f-lesson'),
          btn('Nuevo cobro', () => C.editPayment(null, { studentId: s.id }), 'mini-btn', 'f-pay'),
          btn('Editar', () => C.editStudent(s), 'mini-btn ghost', 'f-edit'),
          btn('Borrar', () => C.deleteStudent(s), 'mini-btn ghost danger-text', 'f-del'))),
      isLow(s.id) ? h('p', { class: 'warnline', text: `Saldo bajo: ${b.balance < 0 ? `ha dado ${fmt.count(-b.balance, 'clase', 'clases')} más de las pagadas` : b.balance === 0 ? 'no le quedan clases pagadas' : `le ${b.balance === 1 ? 'queda 1 clase pagada' : `quedan ${b.balance} clases pagadas`}`}. Conviene renovar el bono.` }) : null,
      C.fichaTabs(s),
      h('div', { class: 'tabpanel', role: 'tabpanel', id: 'fichaPanel', 'aria-labelledby': 'tab-' + ui.alumnos.tab }, ui.alumnos.tab === 'plan' ? C.planTab(s) : [
      h('div', { class: 'cols' },
        panel('Datos', null, facts, h('h3', { text: 'Objetivos' }), h('p', { class: 'pre', text: s.goals || 'Sin objetivos anotados.' })),
        panel(`Notas de progreso (${notes.length})`, null,
          h('form', { class: 'note-form', onsubmit: addNote }, h('div', { class: 'row tight' }, nDate, h('button', { type: 'submit', class: 'mini-btn', text: 'Añadir nota' })), nText, nMsg),
          notes.length ? h('ul', { class: 'notes' }, notes.map((n) => h('li', {},
            h('div', { class: 'note-head' }, h('b', { text: fmt.date(n.date) }), btn('Borrar', () => delNote(n), 'mini-btn ghost danger-text', 'dn-' + n.id)),
            h('p', { class: 'pre', text: n.text }))))
            : empty('Sin notas todavía.'))),
      panel(`Clases (${lessons.length})`, btn('Nueva clase', () => C.editLesson(null, { studentId: s.id }), 'mini-btn ghost', 'f-lesson2'),
        lessons.length ? h('ul', { class: 'lrows' }, lessons.slice(0, 50).map((l) => lessonRow(l, { showStudent: false }))) : empty('Sin clases.'),
        lessons.length > 50 ? h('p', { class: 'sub', text: `Se muestran las 50 más recientes de ${lessons.length}. El resto, en la Agenda filtrando por este alumno.` }) : null),
      h('div', { class: 'cols' },
        panel(`Cobros (${pays.length})`, btn('Nuevo cobro', () => C.editPayment(null, { studentId: s.id }), 'mini-btn ghost', 'f-pay2'),
          pays.length ? paymentTable(pays, false) : empty('Sin cobros registrados.')),
        panel(`Tareas (${tasks.length})`, S.data.tasks.length ? btn('Asignar', () => pickTaskFor(s), 'mini-btn ghost', 'f-task') : null,
          tasks.length ? h('ul', { class: 'tasklist' }, tasks.map(({ t, a }) => h('li', { class: a.done ? 'done' : '' },
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.done, 'data-k': `tk-${t.id}-${s.id}`, onchange: (e) => C.setAssigned(t, s.id, { done: e.target.checked }) }),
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
      onSubmit: (v) => { const t = free.find((x) => x.id === v.taskId); return save({ kind: 'tasks', op: 'assign', id: t.id, studentId: s.id, item: { date: v.date, done: false } }, 'Tarea asignada.', true); },
    });
  }

  function paymentTable(pays, showStudent) {
    return h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Fecha' }), showStudent ? h('th', { text: 'Alumno' }) : null, h('th', { class: 'num', text: 'Importe' }), h('th', { class: 'num', text: 'Clases' }), h('th', { text: 'Nota' }), h('th', { text: '', 'aria-label': 'Acciones' }))),
      h('tbody', {}, pays.map((p) => h('tr', {},
        h('td', { text: fmt.date(p.date) }), showStudent ? h('td', {}, studentLink(p.studentId)) : null,
        h('td', { class: 'num', text: money(p.amount) }), h('td', { class: 'num', text: String(p.lessons) }), h('td', { class: 'note', text: p.note || '' }),
        h('td', { class: 'acts' }, btn('Recibo', () => receipt(p), 'mini-btn ghost', 'rc-' + p.id), btn('Editar', () => C.editPayment(p), 'mini-btn', 'ep-' + p.id), btn('Borrar', () => C.deletePayment(p), 'mini-btn ghost danger-text', 'dp-' + p.id))))));
  }

  // Recibo informativo en PDF (no es una factura). Se abre al guardarlo.
  async function receipt(p) {
    const r = await call(api.receipt({ paymentId: p.id, open: true }), null);
    if (r.ok) notify(`Recibo guardado en ${r.file}`);
  }

  // Lo que usan los demás archivos (referencias que no se reasignan).
  Object.assign(C, {
    L, h, add, fmt, norm, notify, ask, choose, form, api, ui, STATUS, KIND, TSTATUS, TNEXT, REM_GROUP, VIEWS,
    ix, nameOf, money, isLow, desc, call, save, remove, go, render, btn, panel, empty, studentLink, studentOptions, selectEl, reminderItem, paymentTable,
  });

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
  // Tras cargar todos los <script> (las secciones y diálogos de los demás archivos ya están en C).
  document.addEventListener('DOMContentLoaded', start, { once: true });
})();

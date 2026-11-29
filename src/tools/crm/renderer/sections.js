// CRM · interfaz: hoja de ejercicios y secciones Cobros, Tareas, Recordatorios, Informes y Ajustes. Se carga después de app.js y usa su contexto (window.CrmApp): S y view siempre como C.S / C.view.
(function () {
  const C = window.CrmApp;
  const { L, h, add, fmt, norm, notify, ask, form, api, ui, KIND, REM_GROUP, VIEWS, ix, nameOf, money, isLow, desc, call, save, render, btn, panel, empty, studentLink, studentOptions, selectEl, reminderItem, paymentTable } = C;

  // Hoja de ejercicios en PDF con varias posiciones (máx. 12) de la biblioteca.
  function sheetDialog() {
    const MAX = 12, o = ui.hoja;
    const pos = C.S.data.tasks.filter((t) => t.kind === 'posicion' && t.fen).sort((a, b) => a.title.localeCompare(b.title, 'es'));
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
    const c = ui.cobros, lowN = C.S.stats.lowBalance.length;
    actions.append(btn('Nuevo cobro', () => C.editPayment(), 'btn small', 'a-pay'));
    root.append(h('p', { class: 'note-info', text: `Saldo = clases pagadas − clases hechas. Aviso cuando a un alumno activo con clases dadas le quedan ${C.S.data.settings.lowBalance} o menos (se cambia en Ajustes). Solo es un registro: no se cobra nada desde aquí.` }));
    const q = norm(c.q);
    const rows = ix().sorted.filter((s) => (!c.low || isLow(s.id)) && (!q || norm(s.name).includes(q)));
    const bal = h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ...['Alumno', 'Pagadas', 'Dadas', 'Saldo', 'Cobrado'].map((t, i) => h('th', { class: i ? 'num' : null, text: t })), h('th', { 'aria-label': 'Acciones' }))),
      h('tbody', {}, rows.map((s) => {
        const b = C.S.balances[s.id];
        return h('tr', { class: isLow(s.id) ? 'low' : '' },
          h('td', {}, studentLink(s.id), s.active ? null : h('small', { class: 'muted', text: ' (inactivo)' })),
          h('td', { class: 'num', text: String(b.paid) }), h('td', { class: 'num', text: String(b.done) }),
          h('td', { class: 'num' }, h('b', { class: 'bal' + (isLow(s.id) ? ' low' : ''), text: String(b.balance) }), isLow(s.id) ? h('span', { class: 'sr', text: ' saldo bajo' }) : null),
          h('td', { class: 'num', text: money(b.charged) }),
          h('td', { class: 'acts' }, btn('Cobro', () => C.editPayment(null, { studentId: s.id }), 'mini-btn', 'cp-' + s.id)));
      })));
    root.append(panel('Saldo por alumno', h('div', { class: 'row tight' },
      h('input', { type: 'search', class: 'search small', placeholder: 'Buscar alumno', value: c.q, 'aria-label': 'Buscar alumno en cobros', 'data-k': 'co-search', oninput: (e) => { c.q = e.target.value; render(); } }),
      h('button', { type: 'button', class: 'mini-btn ghost' + (c.low ? ' on' : ''), 'aria-pressed': String(c.low), 'data-k': 'co-low', text: `Solo saldo bajo (${lowN})`, onclick: () => { c.low = !c.low; render(); } })),
    rows.length ? bal : empty(C.S.data.students.length ? (c.low ? 'Ningún alumno tiene saldo bajo.' : 'Ningún alumno coincide.') : 'Todavía no hay alumnos.')));

    const pays = C.S.data.payments.slice().sort(desc);
    root.append(panel(`Cobros registrados (${pays.length})`, null,
      pays.length ? paymentTable(pays.slice(0, c.limit), true) : empty('No hay cobros. Registra el primer bono con «Nuevo cobro».'),
      pays.length > c.limit ? btn(`Mostrar ${Math.min(100, pays.length - c.limit)} más`, () => { c.limit += 100; render(); }, 'mini-btn ghost', 'co-more') : null));
  };

  VIEWS.tareas = (root, actions) => {
    const t = ui.tareas;
    actions.append(btn('Nueva tarea', () => C.editTask(), 'btn small', 'a-task'));
    if (C.S.data.tasks.some((x) => x.kind === 'posicion' && x.fen)) actions.append(btn('Hoja de ejercicios', sheetDialog, 'btn small ghost', 'a-sheet'));
    const q = norm(t.q);
    const tasks = C.S.data.tasks.filter((x) => !q || norm(`${x.title} ${x.note}`).includes(q)).sort((a, b) => a.title.localeCompare(b.title, 'es'));
    if (!C.S.data.tasks.length) { root.append(empty('La biblioteca está vacía. Añade posiciones (FEN) o partidas (PGN o enlace) para asignarlas a tus alumnos.', btn('Nueva tarea', () => C.editTask(), 'btn small', 'e-task'))); return; }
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
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: a.done, 'data-k': `ta-${x.id}-${a.studentId}`, onchange: (e) => C.setAssigned(x, a.studentId, { done: e.target.checked }) }),
              h('span', { text: nameOf(a.studentId) })),
            h('small', { text: fmt.dm(a.date) }),
            h('button', { type: 'button', class: 'x', text: '×', 'aria-label': `Quitar asignación a ${nameOf(a.studentId)}`, 'data-k': `un-${x.id}-${a.studentId}`, onclick: () => C.unassign(x, a.studentId) })))) : null,
          h('div', { class: 'row tight' },
            btn('Asignar', () => C.assignTask(x), 'mini-btn', 'as-' + x.id), btn('Editar', () => C.editTask(x), 'mini-btn ghost', 'et-' + x.id),
            btn('Borrar', () => C.deleteTask(x), 'mini-btn ghost danger-text', 'dt-' + x.id))));
    })));
    if (!tasks.length) root.append(empty('Ninguna tarea coincide con la búsqueda.'));
  };

  VIEWS.recordatorios = (root) => {
    root.append(h('p', { class: 'note-info', text: `Se calculan solos cada vez que abres el CRM: alumnos activos sin clase hecha ni programada en ${C.S.data.settings.reminderDays} días, saldo bajo, planes de estudio sin cambios en ${C.S.data.settings.stallDays} días y clases pasadas sin marcar. No se envía nada a nadie.` }));
    if (!C.S.reminders.length) { root.append(empty('Todo al día. No hay recordatorios.')); return; }
    for (const type of ['sin-marcar', 'saldo-bajo', 'estancado', 'sin-clase']) {
      const list = C.S.reminders.filter((r) => r.type === type);
      if (list.length) root.append(panel(`${REM_GROUP[type]} (${list.length})`, null, h('ul', { class: 'rems' }, list.map(reminderItem))));
    }
  };

  VIEWS.informes = (root) => {
    const o = ui.informe;
    if (o.studentId && !ix().byId.has(o.studentId)) o.studentId = '';
    if (!o.studentId && C.S.data.students.length) o.studentId = ix().sorted[0].id;
    const t = C.S.today, y = +t.slice(0, 4), m = +t.slice(5, 7);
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
      o.kind === 'progreso' ? (C.S.data.students.length ? selectEl('Alumno', studentOptions(), o.studentId, (v) => { o.studentId = v; }, 'block') : h('p', { class: 'form-error', text: 'No hay alumnos todavía.' })) : null,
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
    const st = C.S.data.settings;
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

})();

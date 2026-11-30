// CRM · interfaz: diálogos de alta y edición (alumnos, clases y series, .ics, cobros, tareas). Se carga después de app.js y usa su contexto (window.CrmApp): S y view siempre como C.S / C.view.
(function () {
  const C = window.CrmApp;
  const { L, fmt, notify, ask, choose, form, api, ui, STATUS, ix, nameOf, money, call, save, remove, render, studentOptions } = C;

  // ---------- Diálogos de edición ----------
  function needStudents() {
    if (C.S.data.students.length) return false;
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
        if (r.ok && isNew) { C.view = 'alumnos'; ui.alumnos.sel = r.id; ui.alumnos.q = ''; if (ui.alumnos.filter === 'inactivos') ui.alumnos.filter = 'todos'; render(); }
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

  // «Repetir cada semana» (v1.7.0): solo en clases sueltas; para alargar una serie existente se usa «Nueva serie».
  const DAYS_PL = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];
  const repeatOf = (v) => (v.end === 'until' ? { until: v.until } : { count: +v.count });
  function editLesson(l, preset) {
    if (!l && needStudents()) return;
    const isNew = !l;
    l = l || { studentId: (preset && preset.studentId) || ui.agenda.student || ix().sorted[0].id, date: (preset && preset.date) || C.S.today, time: '17:00', minutes: 60, status: 'programada', note: '' };
    const canRepeat = !l.seriesId;
    // Sin la propia clase: al editarla, su fecha y hora antiguas no deben contar como «ya existe».
    const repeatPlan = (v) => { try { return L.planRepeat({ ...C.S.data, lessons: C.S.data.lessons.filter((x) => x.id !== l.id) }, { studentId: v.studentId, date: v.date, time: v.time, minutes: +v.minutes }, repeatOf(v)); } catch (e) { return { error: e.message }; } };
    form({
      title: isNew ? 'Nueva clase' : 'Editar clase',
      intro: l.seriesId ? 'Esta clase es de una serie semanal. Al guardar o borrar podrás elegir si el cambio se aplica también a las siguientes.' : null,
      values: { ...l, minutes: String(l.minutes), repeat: false, end: 'count', count: '10', until: L.addDays(l.date, 90) },
      fields: [
        { name: 'studentId', label: 'Alumno', type: 'select', options: studentOptions() },
        { name: 'date', label: 'Fecha', type: 'date', half: true, required: 'Elige la fecha.', validate: (v) => (L.isDate(v) ? '' : 'Fecha no válida.') },
        { name: 'time', label: 'Hora', type: 'time', half: true, required: 'Elige la hora.', validate: (v) => (L.isTime(v) ? '' : 'Hora no válida (HH:MM).') },
        { name: 'minutes', label: 'Duración (minutos)', type: 'number', half: true, min: 1, max: 600, required: 'Escribe la duración.', validate: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 600 ? '' : 'Entre 1 y 600 minutos.') },
        { name: 'status', label: 'Estado', type: 'select', half: true, options: Object.entries(STATUS) },
        { name: 'note', label: 'Nota de la clase', type: 'textarea', rows: 2, placeholder: 'Opcional: qué se vio, qué repasar…' },
        ...(canRepeat ? [
          { name: 'repeat', label: 'Repetir cada semana', type: 'checkbox' },
          { name: 'end', label: 'Termina', type: 'select', half: true, show: (v) => v.repeat, options: [['count', 'Tras un número de clases'], ['until', 'En una fecha']] },
          { name: 'count', label: `Clases más (máx. ${L.SERIES_MAX - 1})`, type: 'number', half: true, min: 1, max: L.SERIES_MAX - 1, show: (v) => v.repeat && v.end === 'count', required: 'Escribe cuántas clases más.', validate: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= L.SERIES_MAX - 1 ? '' : `Entre 1 y ${L.SERIES_MAX - 1}.`) },
          { name: 'until', label: 'Hasta (incluido)', type: 'date', half: true, show: (v) => v.repeat && v.end === 'until', required: 'Elige la fecha de fin.', validate: (v, all) => (!L.isDate(v) ? 'Fecha no válida.' : v <= all.date ? 'Debe ser posterior a la fecha de la clase.' : '') },
        ] : []),
      ],
      preview: canRepeat ? (v) => {
        if (!v.repeat) return '';
        if (!L.isDate(v.date) || !L.isTime(v.time)) return 'Elige la fecha y la hora de la clase.';
        const head = `Todos los ${DAYS_PL[L.isoWeekday(v.date) - 1]} a las ${v.time}. `;
        const p = repeatPlan(v);
        if (p.error) return head + p.error;
        if (!p.dates.length) return head + (p.skipped.length ? `Ya existen esas ${p.skipped.length} clases: no se creará ninguna.` : 'Ese periodo no incluye ninguna semana más.');
        return head + `Se crearán ${fmt.count(p.dates.length, 'clase más', 'clases más')}: el mismo día de la semana a las ${v.time}, hasta ${fmt.date(p.dates[p.dates.length - 1])}.`
          + (p.skipped.length ? ` ${fmt.count(p.skipped.length, 'ya existía y no se duplica', 'ya existían y no se duplican')}.` : '')
          + (p.truncated ? ` Se ha limitado a ${L.SERIES_MAX} clases en total.` : '');
      } : null,
      onSubmit: async (v) => {
        const { repeat, end, count, until, ...rest } = v;
        const item = { ...rest, minutes: +v.minutes, ...(isNew ? {} : { id: l.id }), ...(repeat ? { repeat: repeatOf(v) } : {}) };
        let scope = 'this';
        if (!isNew && seriesRest(l) > 0) {
          scope = await choose({ title: '¿Aplicar el cambio a la serie?', text: `Puedes cambiar solo esta clase o también las ${fmt.count(seriesRest(l), 'siguiente', 'siguientes')} de la serie que no están hechas (hora, duración, estado y nota; la fecha solo cambia en esta).`,
            options: [['this', 'Solo esta'], ['following', 'Esta y las siguientes']] });
          if (!scope) return { ok: false, canceled: true };
        }
        if (item.repeat) {
          const r = await save({ kind: 'lessons', op: 'upsert', item, scope }, null, true);
          if (r.ok) notify(`${isNew ? 'Clase creada' : 'Clase guardada'} y ${fmt.count(r.created, 'clase más', 'clases más')} cada semana${r.skipped ? ` (${r.skipped} ya existían)` : ''}.`);
          return r;
        }
        return save({ kind: 'lessons', op: 'upsert', item, scope }, isNew ? 'Clase creada.' : scope === 'following' ? 'Clase y siguientes de la serie guardadas.' : 'Clase guardada.', true);
      },
      onDelete: isNew ? null : () => deleteLesson(l),
    });
  }
  // Clases de la misma serie posteriores a esta que no están hechas (las que cambiaría «esta y las siguientes»).
  const seriesRest = (l) => L.seriesFollowing(C.S.data, l).filter((x) => x.id !== l.id && x.status !== 'hecha').length;
  // Clases de la misma serie, anteriores o posteriores, que no están hechas, sin contar esta (las que borraría «toda la serie»).
  const seriesOthers = (l) => (l.seriesId ? C.S.data.lessons.filter((x) => x.seriesId === l.seriesId && x.id !== l.id && x.status !== 'hecha').length : 0);
  async function deleteLesson(l) {
    const what = `${nameOf(l.studentId)} · ${fmt.long(l.date)} a las ${l.time}.`;
    const rest = seriesRest(l), others = seriesOthers(l);
    if (l.status === 'hecha' || !others) return remove('lessons', l.id, '¿Borrar la clase?', `${what} Si no se dio, también puedes marcarla como cancelada.`);
    const nf = rest + 1, na = others + 1;
    // «Toda la serie» solo si borra más que «Esta y las siguientes» (hay clases anteriores sin hacer).
    const options = [['this', 'Solo esta', 'danger'], ...(rest ? [['following', 'Esta y las siguientes', 'danger']] : []), ...(others > rest ? [['all', 'Toda la serie', 'danger']] : [])];
    const scope = await choose({ title: '¿Borrar la clase de la serie?',
      text: `${what}${rest ? ` «Esta y las siguientes» borra ${fmt.count(nf, 'clase', 'clases')}.` : ''}${others > rest ? ` «Toda la serie» borra ${fmt.count(na, 'clase', 'clases')}, también las anteriores.` : ''} Las ya hechas se conservan. No se puede deshacer (salvo restableciendo una copia).`,
      options });
    if (!scope) return false;
    const n = scope === 'all' ? na : nf;
    return (await save({ kind: 'lessons', op: 'delete', id: l.id, scope }, scope === 'this' ? 'Borrado.' : `${fmt.count(n, 'clase borrada', 'clases borradas')}.`)).ok;
  }

  // Serie semanal: genera clases concretas (máx. 52) con vista previa antes de crear.
  const WEEKDAYS = [['1', 'Lun'], ['2', 'Mar'], ['3', 'Mié'], ['4', 'Jue'], ['5', 'Vie'], ['6', 'Sáb'], ['7', 'Dom']];
  function newSeries() {
    if (needStudents()) return;
    const start = C.S.today;
    const spec = (v) => ({ studentId: v.studentId, weekdays: v.weekdays.map(Number), time: v.time, minutes: +v.minutes, start: v.start,
      ...(v.end === 'until' ? { until: v.until } : { count: +v.count }) });
    const plan = (v) => { try { return L.planSeries(C.S.data, spec(v)); } catch (e) { return { error: e.message }; } };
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
      values: { range: o.range, from: o.from || C.S.today, to: o.to || L.addDays(C.S.today, 30) },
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
    p = p || { studentId: (preset && preset.studentId) || ix().sorted[0].id, date: C.S.today, amount: null, lessons: 4, note: '' };
    form({
      title: isNew ? 'Nuevo cobro o bono' : 'Editar cobro',
      intro: 'Solo es un registro: el CRM no cobra ni envía nada.',
      values: { ...p, amount: p.amount == null ? '' : fmt.euroInput(p.amount), lessons: String(p.lessons) },
      fields: [
        { name: 'studentId', label: 'Alumno', type: 'select', options: studentOptions() },
        { name: 'date', label: 'Fecha', type: 'date', half: true, required: 'Elige la fecha.', validate: (v) => (L.isDate(v) ? '' : 'Fecha no válida.') },
        { name: 'amount', label: `Importe (${C.S.data.settings.currency})`, type: 'money', half: true, placeholder: '45,00', required: 'Escribe el importe.', validate: (v) => (L.parseEuros(v) == null ? 'Importe no válido. Ejemplos: 45, 45,50 o 1.200,00' : '') },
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
      values: { studentId: sid && !taken.has(sid) ? sid : free[0][0], date: C.S.today },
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

  Object.assign(C, { needStudents, editStudent, deleteStudent, editLesson, newSeries, exportIcs, setStatus, editPayment, deletePayment, editTask, deleteTask, assignTask, setAssigned, unassign });
})();

// CRM · lógica: aplicar un cambio (alta, edición, borrado, series, plan del alumno). Parte de ../logic.js (ver core.js).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});
  const { KINDS, fail } = P ? P.core : require('./core');
  const { todayISO } = P ? P.dates : require('./dates');
  const { obj, cleanSettings, cleanStudent, cleanLesson, CLEAN } = P ? P.validate : require('./validate');
  const { planSeries, planRepeat, seriesFollowing } = P ? P.series : require('./series');
  const { PLAN_OPS } = P ? P.plans : require('./plans');

  // Aplica un cambio. m = { kind, op: 'upsert'|'delete'|'set'|'series', item?, id?, scope? }. Devuelve { data, id } sin tocar `data`.
  // upsert sin id crea (ctx.newId); con id fusiona con el existente (permite cambios parciales, p. ej. { id, status }).
  // Borrar un alumno borra también sus clases, cobros y asignaciones de tareas.
  // Clases: op 'series' crea una serie (item = spec de planSeries; devuelve también created y skipped).
  // scope 'following' en delete/upsert de una clase con serie: también las siguientes de la serie, nunca las ya hechas.
  // En upsert solo se copian a las siguientes los campos cambiados entre hora, duración, estado (salvo «hecha») y nota.
  // scope 'all' en delete de una clase: todas las de su serie (anteriores y posteriores) salvo las hechas.
  // upsert de una clase con item.repeat ({ count } | { until }, ver planRepeat; v1.7.0): guarda la clase y crea las semanas
  // siguientes en su serie (si no tenía, una nueva); devuelve también created y skipped. repeat nunca se guarda.
  // Operaciones sobre un solo elemento de la lista, aplicadas a los datos actuales del main: dos clics seguidos
  // (con la interfaz aún sin refrescar) no se pisan. { kind, op, id, ... }: notas del alumno y asignaciones de una tarea.
  const has = (t, m) => t.assigned.some((a) => a.studentId === m.studentId) || fail('Esa asignación ya no existe.');
  const ELEM = {
    addNote: ['students', (s, m) => ({ notes: [...s.notes, { ...obj(m.note), id: null }] })],
    delNote: ['students', (s, m) => ({ notes: s.notes.filter((n) => n.id !== m.noteId) })],
    assign: ['tasks', (t, m) => ({ assigned: [...t.assigned, { ...obj(m.item), studentId: m.studentId }] })],
    setAssigned: ['tasks', (t, m) => has(t, m) && ({ assigned: t.assigned.map((a) => (a.studentId === m.studentId ? { ...a, ...obj(m.patch), studentId: a.studentId } : a)) })],
    unassign: ['tasks', (t, m) => ({ assigned: t.assigned.filter((a) => a.studentId !== m.studentId) })],
  };

  function applyMutation(data, m, ctx) {
    obj(m);
    const today = ctx.today || todayISO();
    if (m.kind === 'settings') {
      if (m.op !== 'set') fail('Operación no válida.');
      return { data: { ...data, settings: cleanSettings({ ...data.settings, ...obj(m.item) }) } };
    }
    if (!KINDS.includes(m.kind)) fail('Tipo de dato no válido.');
    const items = data[m.kind];
    const cleanCtx = () => ({ today, newId: ctx.newId, studentIds: new Set(data.students.map((s) => s.id)), taskIds: new Set(data.tasks.map((t) => t.id)) });
    if (m.kind === 'students' && PLAN_OPS[m.op]) {
      const i = items.findIndex((x) => x.id === m.id);
      if (i < 0) fail('Ese elemento ya no existe.');
      const plan = PLAN_OPS[m.op](data, items[i], m, today);
      const next = items.slice();
      next[i] = cleanStudent({ ...items[i], plan }, cleanCtx());
      return { data: { ...data, students: next }, id: m.id };
    }
    if (m.op === 'series') {
      if (m.kind !== 'lessons') fail('Operación no válida.');
      const p = planSeries(data, m.item);
      if (!p.dates.length) fail('No hay clases nuevas que crear: ya existen todas o el periodo no incluye esos días.');
      const seriesId = ctx.newId ? ctx.newId() : fail('Falta el identificador.');
      const cctx = cleanCtx();
      const created = p.dates.map((d) => cleanLesson({ ...p.item, date: d, status: 'programada', seriesId }, cctx));
      return { data: { ...data, lessons: [...items, ...created] }, id: seriesId, created: created.length, skipped: p.skipped.length };
    }
    const following = m.kind === 'lessons' && m.scope === 'following';
    if (m.op === 'delete' && m.kind === 'lessons' && m.scope === 'all') {
      const l = items.find((x) => x.id === m.id) || fail('Ese elemento ya no existe.');
      const gone = new Set(items.filter((x) => (l.seriesId ? x.seriesId === l.seriesId : x.id === l.id) && x.status !== 'hecha').map((x) => x.id));
      if (!gone.size) fail('No hay clases que borrar: las ya hechas se conservan.');
      return { data: { ...data, lessons: items.filter((x) => !gone.has(x.id)) }, id: m.id, count: gone.size };
    }
    if (m.op === 'delete' && following) {
      const l = items.find((x) => x.id === m.id) || fail('Ese elemento ya no existe.');
      const gone = new Set(seriesFollowing(data, l).filter((x) => x.status !== 'hecha').map((x) => x.id));
      if (!gone.size) fail('No hay clases que borrar: las ya hechas se conservan.');
      return { data: { ...data, lessons: items.filter((x) => !gone.has(x.id)) }, id: m.id, count: gone.size };
    }
    if (m.op === 'delete') {
      if (!items.some((x) => x.id === m.id)) fail('Ese elemento ya no existe.');
      const next = { ...data, [m.kind]: items.filter((x) => x.id !== m.id) };
      if (m.kind === 'students') {
        next.lessons = data.lessons.filter((x) => x.studentId !== m.id);
        next.payments = data.payments.filter((x) => x.studentId !== m.id);
        next.tasks = data.tasks.map((t) => (t.assigned.some((a) => a.studentId === m.id)
          ? { ...t, assigned: t.assigned.filter((a) => a.studentId !== m.id) } : t));
      }
      if (m.kind === 'tasks') { // quita los vínculos de esa tarea en los planes de los alumnos
        next.students = data.students.map((s) => (s.plan && s.plan.topics.some((t) => t.taskIds.includes(m.id))
          ? { ...s, plan: { ...s.plan, topics: s.plan.topics.map((t) => (t.taskIds.includes(m.id) ? { ...t, taskIds: t.taskIds.filter((x) => x !== m.id) } : t)) } } : s));
      }
      return { data: next, id: m.id };
    }
    const elem = ELEM[m.op];
    if (elem) {
      if (elem[0] !== m.kind) fail('Operación no válida.');
      const i = items.findIndex((x) => x.id === m.id);
      if (i < 0) fail('Ese elemento ya no existe.');
      const next = items.slice();
      next[i] = CLEAN[m.kind]({ ...items[i], ...elem[1](items[i], m) }, cleanCtx());
      return { data: { ...data, [m.kind]: next }, id: m.id };
    }
    if (m.op !== 'upsert') fail('Operación no válida.');
    const item = { ...obj(m.item) };
    const repeat = m.kind === 'lessons' && item.repeat != null ? item.repeat : null;
    if (m.kind === 'lessons') delete item.repeat;
    const i = item.id ? items.findIndex((x) => x.id === item.id) : -1;
    if (item.id && i < 0) fail('Ese elemento ya no existe.');
    const cctx = cleanCtx();
    let clean = CLEAN[m.kind](i < 0 ? item : { ...items[i], ...item }, cctx);
    if (repeat && !clean.seriesId) clean = { ...clean, seriesId: ctx.newId ? ctx.newId() : fail('Falta el identificador.') };
    let nextItems = items.slice();
    if (i < 0) nextItems.push(clean); else nextItems[i] = clean;
    if (following && i >= 0 && items[i].seriesId) {
      const orig = items[i], patch = {};
      for (const k of ['time', 'minutes', 'status', 'note']) if (String(clean[k]) !== String(orig[k]) && !(k === 'status' && clean[k] === 'hecha')) patch[k] = clean[k];
      const others = new Set(seriesFollowing(data, orig).filter((x) => x.id !== orig.id && x.status !== 'hecha').map((x) => x.id));
      nextItems = nextItems.map((x) => (others.has(x.id) ? cleanLesson({ ...x, ...patch }, cctx) : x));
    }
    if (!repeat) return { data: { ...data, [m.kind]: nextItems }, id: clean.id };
    const p = planRepeat({ ...data, lessons: nextItems }, clean, repeat);
    if (!p.dates.length) fail('No hay clases nuevas que crear: ya existen todas o el periodo no incluye ninguna semana más.');
    const created = p.dates.map((d) => cleanLesson({ ...p.item, date: d, status: 'programada', seriesId: clean.seriesId }, cctx));
    return { data: { ...data, lessons: [...nextItems, ...created] }, id: clean.id, created: created.length, skipped: p.skipped.length };
  }

  const api = { applyMutation };
  if (P) P.mutations = api; else module.exports = api;
})(this);

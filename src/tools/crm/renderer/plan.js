// CRM · interfaz: plan de estudio (pestañas de la ficha, plan del alumno y editor de planes). Se carga después de app.js y usa su contexto (window.CrmApp): S y view siempre como C.S / C.view.
(function () {
  const C = window.CrmApp;
  const { L, h, fmt, notify, ask, form, api, ui, KIND, TSTATUS, TNEXT, VIEWS, ix, nameOf, call, save, go, render, btn, panel, empty, studentLink, studentOptions } = C;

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
    const plans = C.S.data.plans;
    if (!s.plan) {
      return empty(plans.length ? 'Este alumno no tiene plan de estudio. Al asignarle uno se copia a su ficha: después podrás marcar cada tema sin que cambie el plan general.'
        : 'Todavía no hay planes. Crea uno en «Plan de estudio» (hay plantillas por nivel) y asígnalo desde allí o desde aquí.',
      plans.length ? btn('Asignar plan', () => assignPlan({ studentId: s.id }), 'btn small', 'pl-assign') : btn('Ir a Plan de estudio', () => go('planes'), 'btn small', 'pl-go'));
    }
    const pr = L.planProgress(s.plan), fresh = L.newPlanTopics(C.S.data, s), next = L.nextTopic(s.plan);
    const orphan = !plans.some((p) => p.id === s.plan.planId);
    const stalled = C.S.stats.stalled.find((x) => x.studentId === s.id);
    const titles = new Map(C.S.data.tasks.map((t) => [t.id, t.title]));
    const topicRow = (t) => {
      const free = C.S.data.tasks.filter((x) => !t.taskIds.includes(x.id));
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
        stalled ? h('p', { class: 'warnline', text: `Estancado: ningún cambio de tema en ${fmt.count(stalled.days, 'día', 'días')} (aviso a partir de ${C.S.data.settings.stallDays}, se cambia en Ajustes).` }) : null),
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
    if (C.needStudents()) return;
    const plans = C.S.data.plans.filter((p) => p.topics.length).sort((a, b) => a.name.localeCompare(b.name, 'es'));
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
        if (r.ok) { C.view = 'planes'; ui.planes.sel = r.id; render(true); }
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
          const fresh = L.newPlanTopics(C.S.data, s).length;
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
    const u = ui.planes, plans = C.S.data.plans.slice().sort((a, b) => a.name.localeCompare(b.name, 'es'));
    actions.append(btn('Nuevo plan', newPlan, 'btn small', 'a-plan'));
    root.append(h('p', { class: 'note-info', text: 'Cada alumno recibe una copia del plan con el estado de cada tema (pendiente, en curso o dominado). Editar o borrar un plan no cambia lo que ya tienen los alumnos.' }));
    if (!plans.length) { root.append(empty('Todavía no hay planes. Crea uno desde una plantilla (principiante, intermedio o avanzado) o vacío.', btn('Nuevo plan', newPlan, 'btn small', 'e-plan'))); return; }
    if (!plans.some((p) => p.id === u.sel)) u.sel = plans[0].id;
    const using = (pid) => C.S.data.students.filter((s) => s.plan && s.plan.planId === pid).length;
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

  Object.assign(C, { fichaTabs, planTab });
})();

// Seguimiento: interfaz. Los datos del usuario se insertan siempre como texto; las gráficas son SVG con solo números y fechas.
(function () {
  const { h, notify, ask, form, viewIn } = window.ChedexUI;
  const S = window.SeguimientoLogic;
  const { chartSvg } = window.SeguimientoChart;
  const api = window.seguimiento;
  const $ = (id) => document.getElementById(id);
  const RANGES = [[-1, 'Mensual'], [90, '3 meses'], [182, '6 meses'], [365, '1 año'], [0, 'Todo']];
  const effRange = () => (st.range < 0 ? 365 : st.range); // «Mensual» muestra la tabla por meses; tarjetas y PDF usan el último año
  const SORTS = [['name', 'Nombre'], ['elo', 'ELO'], ['up', 'Sube más'], ['down', 'Baja más'], ['idle', 'Más tiempo sin jugar']];
  const MAIN = '#ee7b30', CMP = '#7aa2f7'; // mismos colores que chart.js (tema oscuro)

  const st = { people: [], today: S.todayISO(), warning: '', busy: false, errors: {}, view: 'list', sel: null, perf: 'blitz', range: 182,
    sort: 'name', onlyAlerts: false, compare: 'none', compareFor: null };

  // ---------- Ayudas ----------
  const svgEl = (txt, cls) => { const d = h('div', { class: cls }); d.innerHTML = txt; return d; }; // txt: SVG propio, solo números y fechas
  const signed = (n, cls = '') => (n == null ? h('span', { class: 'nodata', text: 'sin datos' })
    : h('span', { class: cls + ' ' + (n > 0 ? 'up' : n < 0 ? 'down' : 'flat'), text: n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0' }));
  const ageText = (c) => {
    if (!c) return 'Sin actualizar';
    const n = S.daysBetween(c.fetchedAt.slice(0, 10), st.today);
    return n <= 0 ? 'Datos de hoy' : n === 1 ? 'Datos de ayer' : `Datos de hace ${n} días`;
  };
  const current = (p, k = st.perf) => {
    const c = p.cache;
    if (!c) return null;
    const perf = c.user.perfs[k], hist = c.history[k];
    return perf ? perf : hist ? { rating: hist[hist.length - 1].rating, prov: false } : null;
  };
  const person = () => st.people.find((p) => p.id === st.sel);
  const dmy = (iso) => iso.split('-').reverse().join('/');
  const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
  const lastDays = (p) => { const d = p.cache && S.lastActivity(p.cache.history); return d ? S.daysBetween(d, st.today) : null; };
  const lastText = (n) => (n == null ? '—' : n <= 0 ? 'hoy' : n === 1 ? 'hace 1 día' : `hace ${n} días`);
  const alertsOf = (p) => S.alerts(p.cache, st.today);
  const alertText = (a) => (a.kind === 'inactive' ? `Sin jugar ${a.days} días` : `−${-a.change} en 30 días · ${S.LABEL[a.perf]}`);
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const monthName = (ym) => `${MES[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
  const bar = (pct) => h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct }, h('b', { style: `width:${pct}%` }));
  const goalOf = (p) => { const cur = current(p, p.goal.perf); const r = cur ? cur.rating : null; return { cur: r, pr: S.goalProgress(p.goal, r), status: S.goalStatus(p.goal, r, st.today) }; };

  // Clave de orden; null = sin datos (siempre al final). Empates por nombre.
  function sortKey(p) {
    if (!p.cache) return null;
    const cur = current(p), v = S.variation(p.cache.history[st.perf], 30, st.today), d = lastDays(p);
    return st.sort === 'elo' ? (cur ? -cur.rating : null) : st.sort === 'up' ? (v == null ? null : -v) : st.sort === 'down' ? v : st.sort === 'idle' ? (d == null ? null : -d) : 0;
  }
  function sorted(list) {
    const key = new Map(list.map((p) => [p, sortKey(p)]));
    return [...list].sort((a, b) => { const x = key.get(a), y = key.get(b); return (x == null) - (y == null) || (x != null && x - y) || a.name.localeCompare(b.name, 'es'); });
  }

  function apply(r, okText) {
    if (!r || !r.ok) { if (r && !r.canceled) notify((r && r.error) || 'No se pudo completar.', 'error'); return false; }
    st.people = r.people; st.today = r.today; st.warning = r.warning; st.busy = r.busy;
    if (okText) notify(okText);
    render();
    return true;
  }

  function seg(options, value, onPick, label, key) {
    return h('div', { class: 'seg small', role: 'group', 'aria-label': label },
      options.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === value), 'data-k': `${key}-${v}`, text: t, onclick: () => onPick(v) })));
  }

  // ---------- Acciones ----------
  async function refresh(ids) {
    if (st.busy) return;
    st.busy = true;
    for (const id of ids === 'all' ? st.people.map((p) => p.id) : ids) delete st.errors[id];
    render();
    const r = await api.refresh(ids);
    $('progress').hidden = true;
    st.busy = false;
    if (!r.ok) { notify(r.error, 'error'); render(); return; }
    Object.assign(st.errors, r.errors);
    const bad = Object.keys(r.errors).length;
    apply(r);
    if (!bad) notify(r.refreshed === 1 ? 'Datos actualizados.' : `${r.refreshed} alumnos actualizados.`);
    else if (r.refreshed === 1) notify(Object.values(r.errors)[0], 'error');
    else notify(`${r.refreshed - bad} de ${r.refreshed} actualizados. ${bad === 1 ? 'Un alumno no se pudo actualizar' : bad + ' alumnos no se pudieron actualizar'}: mira la columna Estado.`, 'error');
  }
  api.onProgress((p) => {
    $('progress').hidden = p.done >= p.total;
    $('progressText').textContent = p.name ? `Actualizando ${p.done + 1} de ${p.total} · ${p.name}` : '';
    $('progressBar').style.width = `${Math.round((p.done / p.total) * 100)}%`;
  });

  const lichessField = { name: 'lichess', label: 'Usuario de Lichess', placeholder: 'p. ej. ana_ruiz o https://lichess.org/@/ana_ruiz', mono: true,
    validate: (v) => (v && !S.validUser(S.cleanUser(v)) ? 'De 2 a 30 letras, números, - o _.' : '') };
  function addManual() {
    form({
      title: 'Añadir alumno', intro: 'Solo se guarda en Seguimiento: no se añade al CRM. A Lichess solo se envía el usuario.',
      values: {}, submit: 'Añadir',
      fields: [{ name: 'name', label: 'Nombre', required: 'Falta el nombre del alumno.' }, { ...lichessField, required: 'Falta el usuario de Lichess.' }],
      onSubmit: async (v) => {
        const r = await api.addManual(v);
        if (r.ok) { st.view = 'detail'; st.sel = r.id; apply(r, 'Alumno añadido. Pulsa «Actualizar» para traer sus datos.'); }
        return r;
      },
    });
  }
  function editUser(p) {
    form({
      title: p.lichess ? 'Cambiar usuario de Lichess' : 'Poner usuario de Lichess',
      intro: p.source === 'crm' ? 'Se guarda solo en Seguimiento; el CRM no cambia. Déjalo vacío para usar el del CRM.' : 'El usuario se envía a Lichess para leer su ELO público.',
      values: { lichess: p.lichess }, submit: 'Guardar',
      fields: [p.source === 'crm' ? lichessField : { ...lichessField, required: 'Falta el usuario de Lichess.' }],
      onSubmit: async (v) => { const r = await api.setLichess({ id: p.id, lichess: v.lichess }); if (r.ok) apply(r, 'Usuario guardado.'); return r; },
    });
  }
  async function removeManual(p) {
    if (!(await ask({ title: 'Quitar alumno', text: `Se quitará a ${p.name} de Seguimiento junto con sus datos guardados. En Lichess no cambia nada.`, ok: 'Quitar' }))) return;
    st.view = 'list';
    apply(await api.remove(p.id), 'Alumno quitado.');
  }
  const pdfFields = (placeholder) => [
    { name: 'perf', label: 'Modalidad de la gráfica', type: 'select', half: true, options: S.PERFS },
    { name: 'range', label: 'Periodo', type: 'select', half: true, options: [['90', 'Últimos 3 meses'], ['182', 'Últimos 6 meses'], ['365', 'Último año'], ['0', 'Todo el historial']] },
    { name: 'note', label: 'Comentario del profesor (opcional)', type: 'textarea', rows: 5, placeholder },
  ];
  const saved = (r) => { if (r.ok) notify('Informe guardado en ' + r.file); return r; };
  function pdf(p) {
    form({
      title: 'Informe para la familia', intro: 'PDF con la gráfica, la tabla por modalidad y tu comentario. El comentario no se guarda.',
      values: { perf: st.perf, range: String(effRange()), note: '' }, submit: 'Guardar PDF',
      fields: pdfFields('Qué ha trabajado, en qué ha mejorado, qué toca ahora…'),
      onSubmit: async (v) => saved(await api.pdf({ id: p.id, perf: v.perf, range: Number(v.range), note: v.note })),
    });
  }
  function classPdf() {
    form({
      title: 'Informe de clase', intro: 'PDF para ti con todos los alumnos: ELO, variación, objetivo y alertas. Contiene datos de todos: para las familias usa el informe individual. El comentario no se guarda.',
      values: { perf: st.perf, range: String(effRange()), note: '' }, submit: 'Guardar PDF',
      fields: pdfFields('Notas para ti sobre la clase…'),
      onSubmit: async (v) => saved(await api.pdfClass({ perf: v.perf, range: Number(v.range), note: v.note })),
    });
  }
  function goalForm(p) {
    const g = p.goal;
    form({
      title: g ? 'Cambiar objetivo' : 'Poner objetivo', intro: 'El progreso se cuenta desde el ELO de hoy en esa modalidad. Solo se guarda en este equipo.',
      values: g ? { perf: g.perf, target: String(g.target), by: g.by } : { perf: st.perf, target: '', by: '' }, submit: 'Guardar',
      fields: [
        { name: 'perf', label: 'Modalidad', type: 'select', options: S.PERFS },
        { name: 'target', label: 'ELO objetivo', type: 'number', min: 100, max: 3500, step: 1, half: true, required: 'Falta el ELO objetivo.',
          validate: (v) => (/^\d+$/.test(v) && +v >= 100 && +v <= 3500 ? '' : 'Un número entero de 100 a 3500.') },
        { name: 'by', label: 'Fecha límite', type: 'date', half: true, required: 'Falta la fecha límite.',
          validate: (v) => (!isISO(v) ? 'Fecha no válida (AAAA-MM-DD).' : v < st.today ? 'La fecha no puede ser anterior a hoy.' : '') },
      ],
      onSubmit: async (v) => { const r = await api.setGoal({ id: p.id, perf: v.perf, target: Number(v.target), by: v.by }); if (r.ok) apply(r, 'Objetivo guardado.'); return r; },
    });
  }
  async function clearGoal(p) {
    if (!(await ask({ title: 'Quitar objetivo', text: `Se quitará el objetivo de ${p.name}.`, ok: 'Quitar' }))) return;
    apply(await api.clearGoal(p.id), 'Objetivo quitado.');
  }

  // ---------- Vistas ----------
  function setTop(eyebrow, title, actions) {
    $('viewEyebrow').textContent = eyebrow;
    $('viewTitle').textContent = title;
    $('viewActions').replaceChildren(...actions);
  }
  const refreshBtn = (label, ids, k, cls = 'btn small') => h('button', { class: cls, type: 'button', 'data-k': k, disabled: st.busy, text: st.busy ? 'Actualizando…' : label, onclick: () => refresh(ids) });

  function stateCell(p) {
    if (!p.lichess) return h('td', null, h('div', { class: 'row tight' }, h('span', { class: 'pill nouser', text: 'Sin usuario' }),
      h('button', { class: 'mini-btn ghost', type: 'button', 'data-k': 'user-' + p.id, text: 'Poner usuario', onclick: () => editUser(p) })));
    if (st.errors[p.id]) return h('td', { class: 'state err' }, st.errors[p.id], p.cache ? h('div', { class: 'muted', text: ageText(p.cache) }) : null);
    return h('td', { class: 'state' }, ageText(p.cache));
  }

  function goalMini(p) {
    if (!p.goal) return null;
    const { pr, status } = goalOf(p);
    return h('div', { class: 'goal-mini ' + status, title: `Objetivo: ${p.goal.target} en ${S.LABEL[p.goal.perf]} antes del ${dmy(p.goal.by)}` },
      bar(pr.pct), h('span', { text: `${pr.pct} % · ${S.LABEL[p.goal.perf]}` }));
  }

  function listView() {
    const withUser = st.people.filter((p) => p.lichess).length;
    const withData = st.people.filter((p) => p.cache).length;
    setTop('Seguimiento', 'Alumnos', [
      h('button', { class: 'btn small ghost', type: 'button', 'data-k': 'class-pdf', disabled: !withData, title: withData ? null : 'Aún no hay alumnos con datos', text: 'Informe de clase', onclick: classPdf }),
      h('button', { class: 'btn small ghost', type: 'button', 'data-k': 'add', text: 'Añadir alumno', onclick: addManual }),
      withUser ? refreshBtn('Actualizar todos', 'all', 'refresh-all') : null,
    ].filter(Boolean));
    if (!st.people.length) {
      return [h('div', { class: 'panel welcome' },
        h('h2', { text: 'Todavía no hay alumnos' }),
        h('p', { text: 'Los alumnos activos del CRM aparecen aquí solos. Si tienen usuario de Lichess, verás su ELO y cómo evoluciona. También puedes añadir alumnos a mano.' }),
        h('button', { class: 'btn small', type: 'button', 'data-k': 'add-empty', text: 'Añadir alumno', onclick: addManual }))];
    }
    const alerted = st.people.filter((p) => alertsOf(p).length).length;
    if (!alerted) st.onlyAlerts = false;
    const shown = sorted(st.onlyAlerts ? st.people.filter((p) => alertsOf(p).length) : st.people);
    const rows = shown.map((p) => {
      const cur = current(p);
      const al = alertsOf(p);
      const state = stateCell(p);
      if (al.length) state.append(h('div', { class: 'alerts' }, al.map((a) => h('span', { class: 'pill alert ' + a.kind, text: alertText(a) }))));
      const hist = p.cache && p.cache.history[st.perf];
      return h('tr', { 'data-id': p.id },
        h('td', null, h('div', { class: 'who' },
          h('div', { class: 'row tight' }, h('button', { class: 'link', type: 'button', 'data-k': 'open-' + p.id, text: p.name, onclick: () => { st.view = 'detail'; st.sel = p.id; render(); } }),
            h('span', { class: 'pill src' + (p.source === 'crm' ? ' crm' : ''), text: p.source === 'crm' ? 'CRM' : 'Manual' })),
          h('small', { text: p.lichess || '—' }))),
        h('td', { class: 'num' }, cur ? h('span', { class: 'elo' }, String(cur.rating), cur.prov ? h('span', { class: 'prov', title: 'Provisional: aún tiene pocas partidas', text: '?' }) : null)
          : h('span', { class: 'elo none', text: p.cache ? 'sin datos' : '—' })),
        h('td', { class: 'num' }, p.cache ? signed(S.variation(hist, 30, st.today)) : '—'),
        h('td', { class: 'num' }, p.cache ? signed(S.variation(hist, 90, st.today)) : '—'),
        h('td', { class: 'spark' }, p.cache ? svgEl(chartSvg(S.inRange(hist, 90, st.today), { width: 120, height: 34, mini: true })) : null),
        h('td', { class: 'last' }, p.cache ? lastText(lastDays(p)) : '—'),
        h('td', { class: 'goal' }, goalMini(p)),
        state,
        h('td', { class: 'row-acts' }, p.lichess ? h('button', { class: 'mini-btn', type: 'button', 'data-k': 'refresh-' + p.id, disabled: st.busy, text: 'Actualizar', onclick: () => refresh([p.id]) }) : null));
    });
    const noUser = st.people.length - withUser;
    return [
      h('div', { class: 'toolbar' }, seg(S.PERFS, st.perf, (v) => { st.perf = v; render(); }, 'Modalidad', 'perf'),
        h('p', { class: 'sub', text: noUser ? `${noUser} sin usuario de Lichess` : `${st.people.length} ${st.people.length === 1 ? 'alumno' : 'alumnos'}` })),
      h('div', { class: 'toolbar' }, seg(SORTS, st.sort, (v) => { st.sort = v; render(); }, 'Ordenar por', 'sort'),
        alerted
          ? h('button', { class: 'mini-btn alerts-btn' + (st.onlyAlerts ? '' : ' ghost'), type: 'button', 'data-k': 'only-alerts', 'aria-pressed': String(st.onlyAlerts),
            title: st.onlyAlerts ? 'Ver todos los alumnos' : 'Ver solo los alumnos con alertas', text: `${alerted} ${alerted === 1 ? 'alumno' : 'alumnos'} con alertas`,
            onclick: () => { st.onlyAlerts = !st.onlyAlerts; render(); } })
          : h('p', { class: 'sub', 'data-k': 'alerts-none', text: 'Ningún alumno con alertas' })),
      h('div', { class: 'panel' }, h('table', { class: 'tbl people' },
        h('thead', null, h('tr', null, [['Alumno'], ['ELO', 'num'], ['30 días', 'num'], ['90 días', 'num'], ['Últimos 90 días', 'spark'], ['Última partida'], ['Objetivo'], ['Estado'], ['']]
          .map(([t, c]) => h('th', { class: c, text: t })))),
        h('tbody', null, rows))),
      h('p', { class: 'note-info', text: 'Se envía a Lichess solo el usuario de cada alumno, de uno en uno. La última lectura se guarda en este equipo (sin cifrar) para ver las gráficas sin conexión.' }),
    ];
  }

  function detailView() {
    const p = person();
    if (!p) { st.view = 'list'; return listView(); }
    const c = p.cache;
    const hist = c && c.history[st.perf];
    const sm = c ? S.summary(hist, c.user.perfs[st.perf], effRange(), st.today) : null;
    setTop('Seguimiento · ' + (p.lichess || 'sin usuario'), p.name, [
      h('button', { class: 'btn small ghost', type: 'button', 'data-k': 'back', text: '← Alumnos', onclick: () => { st.view = 'list'; render(); } }),
      c ? h('button', { class: 'btn small ghost', type: 'button', 'data-k': 'pdf', text: 'Informe PDF', onclick: () => pdf(p) }) : null,
      p.lichess ? refreshBtn('Actualizar', [p.id], 'refresh-one') : null,
    ].filter(Boolean));
    const out = [];
    if (st.errors[p.id]) out.push(h('p', { class: 'warnline', role: 'alert', text: st.errors[p.id] + (c ? ' Se muestran los datos guardados.' : '') }));
    if (c && !Object.keys(c.history).length) out.push(h('p', { class: 'field-hint', 'data-k': 'no-history', text: 'Lichess no da historial de ELO para esta cuenta (solo el ELO actual). Sin historial no hay gráfica ni progreso mensual.' }));
    const rangeLabel = RANGES.find((r) => r[0] === effRange())[1].toLowerCase();
    // Comparar: vuelve a «Nadie» al cambiar de alumno o si la opción elegida ya no vale en esta modalidad.
    if (st.compareFor !== p.id) { st.compare = 'none'; st.compareFor = p.id; }
    const withPerf = st.people.filter((q) => q.cache && q.cache.history[st.perf] && q.cache.history[st.perf].length);
    const others = withPerf.filter((q) => q.id !== p.id);
    const other = others.find((q) => q.id === st.compare);
    if ((st.compare === 'avg' && withPerf.length < 2) || (st.compare !== 'avg' && !other)) st.compare = 'none';
    const cmp = st.compare === 'avg' ? { points: S.average(withPerf.map((q) => q.cache.history), st.perf, st.today, effRange()), name: 'Media de la clase' }
      : other ? { points: S.inRange(other.cache.history[st.perf], effRange(), st.today), name: other.name } : null;
    const main = !c
      ? h('div', { class: 'panel' }, h('div', { class: 'empty' },
        h('p', { text: p.lichess ? 'Todavía no hay datos de este alumno. Pulsa «Actualizar» para leer su ELO en Lichess.' : 'Este alumno no tiene usuario de Lichess. Ponle uno para seguir su ELO.' }),
        p.lichess ? null : h('button', { class: 'btn small', type: 'button', 'data-k': 'user-empty', text: 'Poner usuario', onclick: () => editUser(p) })))
      : h('div', { class: 'view' },
        h('div', { class: 'controls' }, seg(S.PERFS, st.perf, (v) => { st.perf = v; render(); }, 'Modalidad', 'perf'), seg(RANGES, st.range, (v) => { st.range = v; render(); }, 'Periodo', 'range'),
          st.range < 0 ? null : compareCtl(withPerf.length >= 2, others)),
        h('div', { class: 'stats' },
          h('div', { class: 'stat accent' }, h('span', { class: 'stat-label', text: 'ELO actual' }), h('b', { text: sm.current == null ? '—' : String(sm.current) + (sm.prov ? '?' : '') }), h('small', { text: sm.prov ? 'Provisional: pocas partidas' : S.LABEL[st.perf] })),
          h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Máximo' }), h('b', { text: sm.max == null ? '—' : String(sm.max) }), h('small', { text: 'En ' + rangeLabel })),
          h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Variación' }), sm.change == null ? h('b', { class: 'flat', text: '—' }) : h('b', { class: sm.change > 0 ? 'up' : sm.change < 0 ? 'down' : 'flat', text: sm.change > 0 ? `+${sm.change}` : sm.change < 0 ? `−${-sm.change}` : '0' }), h('small', { text: 'En ' + rangeLabel })),
          h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Partidas' }), h('b', { text: String(sm.games) }), h('small', { text: st.perf === 'puzzle' ? 'Problemas resueltos' : 'En total' }))),
        st.range < 0 ? monthlyPanel(hist, c) : h('div', { class: 'panel chart-panel' }, h('div', { class: 'panel-head' }, h('h2', { text: `${S.LABEL[st.perf]} · ${rangeLabel}` }), h('span', { class: 'sub', text: ageText(c) })),
          svgEl(chartSvg(S.inRange(hist, effRange(), st.today), cmp ? { width: 900, height: 320, compare: [{ points: cmp.points, color: CMP }] } : { width: 900, height: 320 }), 'chart'),
          cmp ? h('div', { class: 'legend', 'data-k': 'legend' }, [[MAIN, p.name], [CMP, cmp.name]].map(([c, t]) => h('span', null, h('i', { style: `background:${c}` }), t))) : null,
          st.perf === 'general' ? h('p', { class: 'field-hint', 'data-k': 'general-hint', text: 'Media de bala, blitz, rápidas y clásicas; no incluye problemas.' }) : null));
    const info = h('aside', { class: 'panel side-info' },
      h('h3', { text: 'Alumno' }),
      h('dl', null, h('dt', { text: 'Origen' }), h('dd', { text: p.source === 'crm' ? 'CRM' : 'Añadido aquí' }),
        h('dt', { text: 'Lichess' }), h('dd', { text: p.lichess || 'Sin usuario' }),
        h('dt', { text: 'Datos' }), h('dd', { text: c ? ageText(c) : 'Sin actualizar' })),
      h('div', { class: 'row tight' },
        h('button', { class: 'mini-btn', type: 'button', 'data-k': 'edit-user', text: p.lichess ? 'Cambiar usuario' : 'Poner usuario', onclick: () => editUser(p) }),
        p.source === 'manual' ? h('button', { class: 'mini-btn ghost danger-text', type: 'button', 'data-k': 'remove', text: 'Quitar', onclick: () => removeManual(p) }) : null),
      h('p', { class: 'field-hint', text: 'El ELO sube y baja con cada partida: mira la tendencia de varios meses, no un día suelto.' }));
    out.push(h('div', { class: 'detail' }, main, h('div', { class: 'side-col' }, info, goalPanel(p))));
    return out;
  }

  // Progreso mensual de la modalidad elegida (12 meses; solo desde el primer mes con ELO).
  function monthlyPanel(hist, c) {
    const rows = S.monthly(hist, st.today, 12).filter((r) => r.end != null);
    return h('section', { class: 'panel monthly chart-panel', 'data-k': 'monthly' }, h('div', { class: 'panel-head' }, h('h2', { text: `${S.LABEL[st.perf]} · progreso mensual` }), h('span', { class: 'sub', text: ageText(c) })),
      rows.length ? h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, [['Mes'], ['ELO a fin de mes', 'num'], ['Cambio', 'num']].map(([t, c]) => h('th', { class: c, text: t })))),
        h('tbody', null, rows.map((r) => h('tr', { 'data-k': 'month-' + r.month },
          h('td', null, monthName(r.month), r.partial ? h('span', { class: 'pill cur', text: 'en curso' }) : null),
          h('td', { class: 'num', text: String(r.end) }),
          h('td', { class: 'num' }, r.active ? signed(r.change) : h('span', { class: 'nodata', text: 'sin partidas' }))))))
        : h('p', { class: 'field-hint', text: `Todavía no hay partidas de ${S.LABEL[st.perf].toLowerCase()}.` }));
  }

  // shortcut: chedexSelect añade escuchas a document en cada render y no se quitan; bastante para el uso normal, revisar si la vista se repinta miles de veces.
  function compareCtl(avgOk, others) {
    const sel = h('select', { 'data-k': 'compare', onchange: (e) => { st.compare = e.target.value; render(); } },
      [['none', 'Nadie'], ...(avgOk ? [['avg', 'Media de la clase']] : []), ...others.map((q) => [q.id, q.name])].map(([v, t]) => h('option', { value: v, text: t })));
    sel.value = st.compare;
    const lab = h('label', { class: 'compare' }, h('span', { text: 'Comparar con' }), sel);
    window.chedexSelect(sel);
    return h('div', { class: 'compare-wrap' }, lab, avgOk ? null : h('span', { class: 'field-hint', text: 'La media de la clase necesita al menos 2 alumnos con datos en esta modalidad.' }));
  }

  function goalPanel(p) {
    const g = p.goal;
    const kids = [h('h3', { text: 'Objetivo' })];
    if (!g) kids.push(h('p', { class: 'field-hint', text: 'Sin objetivo. Pon un ELO a alcanzar y una fecha límite para ver el progreso.' }));
    else {
      const { cur, pr, status } = goalOf(p);
      const left = S.daysBetween(st.today, g.by);
      kids.push(
        h('dl', null, h('dt', { text: 'Modalidad' }), h('dd', { text: S.LABEL[g.perf] }), h('dt', { text: 'ELO objetivo' }), h('dd', { text: String(g.target) }),
          h('dt', { text: 'ELO actual' }), h('dd', { text: cur == null ? '—' : String(cur) }), h('dt', { text: 'Fecha límite' }), h('dd', { text: dmy(g.by) })),
        h('div', { class: 'goal-mini big ' + status }, bar(pr.pct), h('span', { text: pr.pct + ' %' })),
        h('p', { class: 'goal-status ' + status, 'data-k': 'goal-status', text: status === 'reached' ? 'Alcanzado ✓'
          : status === 'overdue' ? `Vencido · le faltaban ${pr.left} puntos` : `Faltan ${pr.left} puntos · ${left <= 0 ? 'vence hoy' : left === 1 ? 'queda 1 día' : `quedan ${left} días`}` }));
    }
    kids.push(h('div', { class: 'row tight' },
      h('button', { class: 'mini-btn', type: 'button', 'data-k': 'goal-set', text: g ? 'Cambiar objetivo' : 'Poner objetivo', onclick: () => goalForm(p) }),
      g ? h('button', { class: 'mini-btn ghost danger-text', type: 'button', 'data-k': 'goal-clear', text: 'Quitar', onclick: () => clearGoal(p) }) : null));
    return h('section', { class: 'panel side-info goal-panel' }, kids);
  }

  function render() {
    $('banner').hidden = !st.warning;
    $('banner').textContent = st.warning || '';
    for (const b of document.querySelectorAll('#nav [data-view]')) b.classList.toggle('active', st.view === 'list');
    const noUser = st.people.filter((p) => !p.lichess).length;
    $('navCount').hidden = !noUser; $('navCount').textContent = String(noUser); $('navCount').title = 'Alumnos sin usuario de Lichess';
    $('view').replaceChildren(...(st.view === 'detail' ? detailView() : listView()));
    const sig = st.view === 'detail' ? 'detail:' + st.sel : st.view; // entrada animada solo al cambiar de vista o de alumno
    if (sig !== shown) { shown = sig; viewIn($('view')); }
  }
  let shown = '';

  document.querySelector('[data-k="nav-list"]').addEventListener('click', () => { st.view = 'list'; render(); });
  document.querySelector('[data-k="nav-add"]').addEventListener('click', addManual);
  api.list().then((r) => { if (!apply(r)) $('viewTitle').textContent = 'Seguimiento'; });
})();

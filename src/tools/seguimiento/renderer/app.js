// Seguimiento: interfaz. Los datos del usuario se insertan siempre como texto; las gráficas son SVG con solo números y fechas.
(function () {
  const { h, notify, ask, form } = window.ChedexUI;
  const S = window.SeguimientoLogic;
  const { chartSvg } = window.SeguimientoChart;
  const api = window.seguimiento;
  const $ = (id) => document.getElementById(id);
  const RANGES = [[90, '3 meses'], [182, '6 meses'], [365, '1 año'], [0, 'Todo']];

  const st = { people: [], today: S.todayISO(), warning: '', busy: false, errors: {}, view: 'list', sel: null, perf: 'blitz', range: 182 };

  // ---------- Ayudas ----------
  const svgEl = (txt, cls) => { const d = h('div', { class: cls }); d.innerHTML = txt; return d; }; // txt: SVG propio, solo números y fechas
  const signed = (n, cls = '') => (n == null ? h('span', { class: 'nodata', text: 'sin datos' })
    : h('span', { class: cls + ' ' + (n > 0 ? 'up' : n < 0 ? 'down' : 'flat'), text: n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0' }));
  const ageText = (c) => {
    if (!c) return 'Sin actualizar';
    const n = S.daysBetween(c.fetchedAt.slice(0, 10), st.today);
    return n <= 0 ? 'Datos de hoy' : n === 1 ? 'Datos de ayer' : `Datos de hace ${n} días`;
  };
  const current = (p) => {
    const c = p.cache;
    if (!c) return null;
    const perf = c.user.perfs[st.perf], hist = c.history[st.perf];
    return perf ? perf : hist ? { rating: hist[hist.length - 1].rating, prov: false } : null;
  };
  const person = () => st.people.find((p) => p.id === st.sel);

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
  function pdf(p) {
    form({
      title: 'Informe para la familia', intro: 'PDF con la gráfica, la tabla por modalidad y tu comentario. El comentario no se guarda.',
      values: { perf: st.perf, range: String(st.range), note: '' }, submit: 'Guardar PDF',
      fields: [
        { name: 'perf', label: 'Modalidad de la gráfica', type: 'select', half: true, options: S.PERFS },
        { name: 'range', label: 'Periodo', type: 'select', half: true, options: [['90', 'Últimos 3 meses'], ['182', 'Últimos 6 meses'], ['365', 'Último año'], ['0', 'Todo el historial']] },
        { name: 'note', label: 'Comentario del profesor (opcional)', type: 'textarea', rows: 5, placeholder: 'Qué ha trabajado, en qué ha mejorado, qué toca ahora…' },
      ],
      onSubmit: async (v) => {
        const r = await api.pdf({ id: p.id, perf: v.perf, range: Number(v.range), note: v.note });
        if (r.ok) notify('Informe guardado en ' + r.file);
        return r;
      },
    });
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

  function listView() {
    const withUser = st.people.filter((p) => p.lichess).length;
    setTop('Seguimiento', 'Alumnos', [
      h('button', { class: 'btn small ghost', type: 'button', 'data-k': 'add', text: 'Añadir alumno', onclick: addManual }),
      withUser ? refreshBtn('Actualizar todos', 'all', 'refresh-all') : null,
    ].filter(Boolean));
    if (!st.people.length) {
      return [h('div', { class: 'panel welcome' },
        h('h2', { text: 'Todavía no hay alumnos' }),
        h('p', { text: 'Los alumnos activos del CRM aparecen aquí solos. Si tienen usuario de Lichess, verás su ELO y cómo evoluciona. También puedes añadir alumnos a mano.' }),
        h('button', { class: 'btn small', type: 'button', 'data-k': 'add-empty', text: 'Añadir alumno', onclick: addManual }))];
    }
    const rows = st.people.map((p) => {
      const cur = current(p);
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
        stateCell(p),
        h('td', { class: 'row-acts' }, p.lichess ? h('button', { class: 'mini-btn', type: 'button', 'data-k': 'refresh-' + p.id, disabled: st.busy, text: 'Actualizar', onclick: () => refresh([p.id]) }) : null));
    });
    const noUser = st.people.length - withUser;
    return [
      h('div', { class: 'toolbar' }, seg(S.PERFS, st.perf, (v) => { st.perf = v; render(); }, 'Modalidad', 'perf'),
        h('p', { class: 'sub', text: noUser ? `${noUser} sin usuario de Lichess` : `${st.people.length} ${st.people.length === 1 ? 'alumno' : 'alumnos'}` })),
      h('div', { class: 'panel' }, h('table', { class: 'tbl people' },
        h('thead', null, h('tr', null, ['Alumno', 'ELO', '30 días', '90 días', 'Últimos 90 días', 'Estado', ''].map((t, i) => h('th', { class: i && i < 4 ? 'num' : i === 4 ? 'spark' : null, text: t })))),
        h('tbody', null, rows))),
      h('p', { class: 'note-info', text: 'Se envía a Lichess solo el usuario de cada alumno, de uno en uno. La última lectura se guarda en este equipo (sin cifrar) para ver las gráficas sin conexión.' }),
    ];
  }

  function detailView() {
    const p = person();
    if (!p) { st.view = 'list'; return listView(); }
    const c = p.cache;
    const hist = c && c.history[st.perf];
    const sm = c ? S.summary(hist, c.user.perfs[st.perf], st.range, st.today) : null;
    setTop('Seguimiento · ' + (p.lichess || 'sin usuario'), p.name, [
      h('button', { class: 'btn small ghost', type: 'button', 'data-k': 'back', text: '← Alumnos', onclick: () => { st.view = 'list'; render(); } }),
      c ? h('button', { class: 'btn small ghost', type: 'button', 'data-k': 'pdf', text: 'Informe PDF', onclick: () => pdf(p) }) : null,
      p.lichess ? refreshBtn('Actualizar', [p.id], 'refresh-one') : null,
    ].filter(Boolean));
    const out = [];
    if (st.errors[p.id]) out.push(h('p', { class: 'warnline', role: 'alert', text: st.errors[p.id] + (c ? ' Se muestran los datos guardados.' : '') }));
    const rangeLabel = RANGES.find((r) => r[0] === st.range)[1].toLowerCase();
    const main = !c
      ? h('div', { class: 'panel' }, h('div', { class: 'empty' },
        h('p', { text: p.lichess ? 'Todavía no hay datos de este alumno. Pulsa «Actualizar» para leer su ELO en Lichess.' : 'Este alumno no tiene usuario de Lichess. Ponle uno para seguir su ELO.' }),
        p.lichess ? null : h('button', { class: 'btn small', type: 'button', 'data-k': 'user-empty', text: 'Poner usuario', onclick: () => editUser(p) })))
      : h('div', { class: 'view' },
        h('div', { class: 'controls' }, seg(S.PERFS, st.perf, (v) => { st.perf = v; render(); }, 'Modalidad', 'perf'), seg(RANGES, st.range, (v) => { st.range = v; render(); }, 'Periodo', 'range')),
        h('div', { class: 'stats' },
          h('div', { class: 'stat accent' }, h('span', { class: 'stat-label', text: 'ELO actual' }), h('b', { text: sm.current == null ? '—' : String(sm.current) + (sm.prov ? '?' : '') }), h('small', { text: sm.prov ? 'Provisional: pocas partidas' : S.LABEL[st.perf] })),
          h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Máximo' }), h('b', { text: sm.max == null ? '—' : String(sm.max) }), h('small', { text: 'En ' + rangeLabel })),
          h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Variación' }), sm.change == null ? h('b', { class: 'flat', text: '—' }) : h('b', { class: sm.change > 0 ? 'up' : sm.change < 0 ? 'down' : 'flat', text: sm.change > 0 ? `+${sm.change}` : sm.change < 0 ? `−${-sm.change}` : '0' }), h('small', { text: 'En ' + rangeLabel })),
          h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Partidas' }), h('b', { text: String(sm.games) }), h('small', { text: st.perf === 'puzzle' ? 'Problemas resueltos' : 'En total' }))),
        h('div', { class: 'panel chart-panel' }, h('div', { class: 'panel-head' }, h('h2', { text: `${S.LABEL[st.perf]} · ${rangeLabel}` }), h('span', { class: 'sub', text: ageText(c) })),
          svgEl(chartSvg(S.inRange(hist, st.range, st.today), { width: 900, height: 320 }), 'chart')));
    const info = h('aside', { class: 'panel side-info' },
      h('h3', { text: 'Alumno' }),
      h('dl', null, h('dt', { text: 'Origen' }), h('dd', { text: p.source === 'crm' ? 'CRM' : 'Añadido aquí' }),
        h('dt', { text: 'Lichess' }), h('dd', { text: p.lichess || 'Sin usuario' }),
        h('dt', { text: 'Datos' }), h('dd', { text: c ? ageText(c) : 'Sin actualizar' })),
      h('div', { class: 'row tight' },
        h('button', { class: 'mini-btn', type: 'button', 'data-k': 'edit-user', text: p.lichess ? 'Cambiar usuario' : 'Poner usuario', onclick: () => editUser(p) }),
        p.source === 'manual' ? h('button', { class: 'mini-btn ghost danger-text', type: 'button', 'data-k': 'remove', text: 'Quitar', onclick: () => removeManual(p) }) : null),
      h('p', { class: 'field-hint', text: 'El ELO sube y baja con cada partida: mira la tendencia de varios meses, no un día suelto.' }));
    out.push(h('div', { class: 'detail' }, main, info));
    return out;
  }

  function render() {
    $('banner').hidden = !st.warning;
    $('banner').textContent = st.warning || '';
    for (const b of document.querySelectorAll('#nav [data-view]')) b.classList.toggle('active', st.view === 'list');
    const noUser = st.people.filter((p) => !p.lichess).length;
    $('navCount').hidden = !noUser; $('navCount').textContent = String(noUser); $('navCount').title = 'Alumnos sin usuario de Lichess';
    $('view').replaceChildren(...(st.view === 'detail' ? detailView() : listView()));
  }

  document.querySelector('[data-k="nav-list"]').addEventListener('click', () => { st.view = 'list'; render(); });
  document.querySelector('[data-k="nav-add"]').addEventListener('click', addManual);
  api.list().then((r) => { if (!apply(r)) $('viewTitle').textContent = 'Seguimiento'; });
})();

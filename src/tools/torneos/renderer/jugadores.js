// Torneos: pestaña Jugadores (altas, lista pegada, alumnos del CRM, edición y descansos). Cuelga del contexto común window.TorneosApp (app.js).
(function () {
  const A = window.TorneosApp;
  const { T, h, add, fmt, notify, modal, ask, form, api, ui, btn, empty, cur, call, save, render } = A;

  // ----- Jugadores -----
  function jugadores(t) {
    const closed = t.status === 'terminado', playedIds = new Set(t.rounds.flatMap((r) => r.pairings.flatMap((p) => [p.white, p.black])));
    const canAdd = !closed && (t.format === 'suizo' || !t.rounds.length);
    const out = [];
    if (canAdd) {
      const name = h('input', { id: 'np-name', 'data-k': 'np-name', maxlength: 80, autocomplete: 'off', placeholder: 'Nombre y apellidos', required: true });
      const rating = h('input', { id: 'np-rating', 'data-k': 'np-rating', type: 'number', min: 0, max: 3500, inputmode: 'numeric', placeholder: 'Opcional' });
      const fide = h('input', { id: 'np-fide', 'data-k': 'np-fide', inputmode: 'numeric', maxlength: 10, placeholder: 'Opcional' });
      const msg = h('p', { class: 'form-error', role: 'alert' });
      out.push(h('form', {
        class: 'panel addp', 'aria-label': 'Añadir jugador', novalidate: true,
        onsubmit: async (e) => {
          e.preventDefault(); msg.textContent = '';
          if (!name.value.trim()) { msg.textContent = 'Escribe el nombre del jugador.'; name.focus(); return; }
          const r = await save({ op: 'addPlayer', id: t.id, item: { name: name.value, rating: rating.value, fideId: fide.value } }, null, true);
          if (!r.ok) { msg.textContent = r.error; name.focus(); return; }
          ui.focus = 'np-name'; render(); notify('Jugador añadido.');
        },
      },
      h('div', { class: 'addp-row' },
        h('div', { class: 'field grow' }, h('label', { for: 'np-name', text: 'Nombre' }), name),
        h('div', { class: 'field small' }, h('label', { for: 'np-rating', text: 'Rating' }), rating),
        h('div', { class: 'field small' }, h('label', { for: 'np-fide', text: 'FIDE ID' }), fide),
        h('button', { class: 'btn small', type: 'submit', text: 'Añadir', 'data-k': 'np-add' }),
        btn('Pegar lista…', () => pasteList(t), 'btn small ghost', 'np-paste'),
        btn('Importar alumnos del CRM…', () => importCrm(t), 'btn small ghost', 'np-crm')),
      msg));
    } else if (!closed) out.push(h('p', { class: 'note-info', text: 'La liga o el cuadro ya han empezado: no se pueden añadir jugadores. Puedes retirar a quien deje de jugar.' }));

    if (!t.players.length) { out.push(empty('Todavía no hay jugadores. Añádelos uno a uno o pega una lista (una línea por jugador, con el rating detrás si lo tienes).')); return out; }
    const sorted = t.players.slice();
    if (ui.sort === 'rating') sorted.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name, 'es'));
    else if (ui.sort === 'nombre') sorted.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const futureRounds = t.format === 'suizo' ? Array.from({ length: Math.max(0, t.roundsPlan.total - t.rounds.length) }, (_, i) => t.rounds.length + i + 1) : [];
    out.push(h('section', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h2', { text: `${fmt.count(t.players.length, 'jugador', 'jugadores')}` }),
        h('div', { class: 'seg small', role: 'group', 'aria-label': 'Ordenar jugadores' }, [['rating', 'Por rating'], ['nombre', 'Por nombre'], ['alta', 'Por orden de alta']].map(([k, label]) =>
          h('button', { type: 'button', text: label, 'aria-pressed': String(ui.sort === k), 'data-k': 'sort-' + k, onclick: () => { ui.sort = k; render(); } })))),
      h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { class: 'num', text: '#' }), h('th', { text: 'Jugador' }), h('th', { class: 'num', text: 'Rating' }), h('th', { text: 'FIDE ID' }),
          t.format === 'suizo' ? h('th', { text: 'Descansos' }) : null, h('th', { class: 'acts', text: 'Acciones' }))),
        h('tbody', {}, sorted.map((p, i) => h('tr', { class: p.active ? '' : 'off' },
          h('td', { class: 'num', text: String(i + 1) }),
          h('td', {}, h('b', { text: p.name }), p.active ? null : h('span', { class: 'pill st-retirado', text: 'Retirado' })),
          h('td', { class: 'num', text: p.rating ? String(p.rating) : '—' }),
          h('td', { class: 'muted', text: p.fideId || '—' }),
          t.format === 'suizo' ? h('td', { class: 'muted', text: p.byeRounds.length ? p.byeRounds.map((n) => 'R' + n).join(', ') : '—' }) : null,
          h('td', { class: 'acts' }, closed ? null : [
            btn('Editar', () => editPlayer(t, p), 'mini-btn', 'pe-' + p.id, { 'aria-label': `Editar a ${p.name}` }),
            futureRounds.length && p.active ? btn('Descansos', () => byes(t, p, futureRounds), 'mini-btn ghost', 'pb-' + p.id, { 'aria-label': `Descansos solicitados de ${p.name}` }) : null,
            btn(p.active ? 'Retirar' : 'Reincorporar', () => save({ op: 'setActive', id: t.id, playerId: p.id, active: !p.active }, p.active ? `${p.name} queda retirado: no se le emparejará más.` : `${p.name} vuelve al torneo.`),
              'mini-btn ghost', 'pa-' + p.id, { 'aria-label': `${p.active ? 'Retirar' : 'Reincorporar'} a ${p.name}` }),
            playedIds.has(p.id) ? null : btn('Borrar', async () => {
              if (await ask({ title: `¿Borrar a ${p.name}?`, text: 'Se quita de la lista. No ha jugado ninguna ronda, así que no afecta a los resultados.' })) save({ op: 'removePlayer', id: t.id, playerId: p.id }, 'Jugador borrado.');
            }, 'mini-btn ghost danger-text', 'pd-' + p.id, { 'aria-label': `Borrar a ${p.name}` }),
          ])))))),
      h('p', { class: 'note-info', text: 'Puede haber nombres de menores: comparte los PDF y las copias solo con quien deba verlos.' })));
    return out;
  }
  function pasteList(t) {
    form({
      title: 'Pegar lista de jugadores',
      intro: 'Una línea por jugador. Detrás del nombre puedes poner el rating y el FIDE ID, separados por punto y coma, coma o tabulador (sirve copiar desde una hoja de cálculo). Los nombres repetidos se saltan.',
      fields: [{ name: 'text', label: 'Lista', type: 'textarea', rows: 9, required: 'Pega al menos un jugador.', placeholder: 'Lucía Martín; 1650\nÁlvaro Ruiz; 1520; 2201234\nSofía Núñez' }],
      values: { text: '' },
      submit: 'Añadir jugadores',
      preview: (v) => {
        if (!v.text.trim()) return '';
        const r = T.parsePlayers(v.text);
        const known = new Set(t.players.map((p) => T.norm(p.name)));
        const dup = r.players.filter((p, i) => known.has(T.norm(p.name)) || r.players.findIndex((x) => T.norm(x.name) === T.norm(p.name)) < i).length;
        return `Se añadirán ${r.players.length - dup} de ${r.players.length}${dup ? ` (${fmt.count(dup, 'repetido', 'repetidos')})` : ''}.` +
          (r.errors.length ? ` No se entienden ${r.errors.length} líneas: ${r.errors.slice(0, 3).map((e) => `línea ${e.line} (${e.reason})`).join('; ')}.` : '');
      },
      onSubmit: async (v) => {
        const r = await save({ op: 'importPlayers', id: t.id, text: v.text }, null, true);
        if (r.ok) {
          const rep = r.skipped.filter((s) => s.reason === 'repetido').length, full = r.skipped.length - rep;
          notify([fmt.count(r.added, 'jugador añadido', 'jugadores añadidos'), rep ? fmt.count(rep, 'repetido saltado', 'repetidos saltados') : '', full ? `${full} sin plaza` : '', r.errors.length ? fmt.count(r.errors.length, 'línea no válida', 'líneas no válidas') : ''].filter(Boolean).join(' · '));
        }
        return r.ok ? r : { ok: false, error: r.error, field: 'text' };
      },
    });
  }
  // Alumnos activos del CRM (solo nombre, rating y Lichess; el núcleo los lee sin tocar el CRM). Los que ya están salen marcados «Ya está».
  async function importCrm(t) {
    const r = await call(api.crmStudents());
    if (!r.ok) return;
    const known = new Set(t.players.map((p) => T.norm(p.name)));
    const rows = r.students.map((s) => {
      const has = known.has(T.norm(s.name));
      const box = h('input', { type: 'checkbox', checked: !has, disabled: has });
      const label = h('label', { class: 'check crm-st' + (has ? ' off' : '') }, box,
        h('span', { text: s.name }), h('span', { class: 'muted', text: [s.rating ? String(s.rating) : 'sin rating', s.lichess ? 'Lichess: ' + s.lichess : ''].filter(Boolean).join(' · ') }),
        has ? h('span', { class: 'pill', text: 'Ya está' }) : null);
      return { s, has, box, label };
    });
    modal('form-dlg crm-dlg', (d) => {
      const free = rows.filter((x) => !x.has);
      const all = h('input', { type: 'checkbox', 'data-k': 'crm-all', disabled: !free.length });
      const count = h('p', { class: 'muted', role: 'status' });
      const err = h('p', { class: 'form-error', role: 'alert' });
      const ok = h('button', { class: 'btn small', type: 'submit', text: 'Añadir' });
      const shown = () => rows.filter((x) => !x.label.hidden);
      const sync = () => {
        const vis = shown().filter((x) => !x.has), on = free.filter((x) => x.box.checked).length;
        all.checked = vis.length > 0 && vis.every((x) => x.box.checked);
        all.indeterminate = !all.checked && vis.some((x) => x.box.checked);
        count.textContent = `${fmt.count(on, 'alumno elegido', 'alumnos elegidos')} de ${r.students.length}.`;
        ok.disabled = !on;
      };
      all.addEventListener('change', () => { for (const x of shown()) if (!x.has) x.box.checked = all.checked; sync(); });
      for (const x of rows) x.box.addEventListener('change', sync);
      const search = rows.length > 8 ? h('input', {
        type: 'text', 'data-k': 'crm-search', 'aria-label': 'Buscar alumno', placeholder: 'Buscar alumno…', autocomplete: 'off',
        oninput: (e) => { const q = T.norm(e.target.value); for (const x of rows) x.label.hidden = Boolean(q) && !T.norm(x.s.name).includes(q); sync(); },
      }) : null;
      const f = h('form', {
        novalidate: true,
        onkeydown: (e) => { if (e.key === 'Enter' && e.target.type === 'checkbox') { e.preventDefault(); e.currentTarget.requestSubmit(); } }, // Enter añade también desde una casilla
        onsubmit: async (e) => {
          e.preventDefault(); err.textContent = '';
          const items = free.filter((x) => x.box.checked).map((x) => ({ name: x.s.name, rating: x.s.rating }));
          if (!items.length) { err.textContent = 'Elige al menos un alumno.'; return; }
          const res = await save({ op: 'importStudents', id: t.id, items }, null, true);
          if (!res.ok) { err.textContent = res.error; return; }
          d.close();
          const rep = res.skipped.filter((s) => s.reason === 'repetido').length, full = res.skipped.length - rep;
          notify([fmt.count(res.added, 'alumno añadido', 'alumnos añadidos'), rep ? fmt.count(rep, 'repetido saltado', 'repetidos saltados') : '', full ? `${full} sin plaza` : ''].filter(Boolean).join(' · '));
        },
      },
      h('h2', { id: 'crmT', text: 'Importar alumnos del CRM' }),
      h('p', { id: 'crmP', class: 'muted', text: 'Se añaden con su nombre y su nivel como rating si es un número. Del CRM no se trae nada más.' }),
      search,
      h('label', { class: 'check crm-all' }, all, h('span', { text: 'Seleccionar todos' })),
      h('div', { class: 'checks crm-list', role: 'group', 'aria-label': 'Alumnos activos del CRM' }, rows.map((x) => x.label)),
      count, err,
      h('div', { class: 'row end' }, h('button', { class: 'btn small ghost', type: 'button', text: 'Cancelar', onclick: () => d.close() }), ok));
      add(d, [f]);
      d.setAttribute('aria-labelledby', 'crmT'); d.setAttribute('aria-describedby', 'crmP');
      sync();
      setTimeout(() => (search || (free[0] && free[0].box) || ok).focus());
    });
  }
  function editPlayer(t, p) {
    form({
      title: `Editar a ${p.name}`,
      fields: [
        { name: 'name', label: 'Nombre', required: true },
        { name: 'rating', label: 'Rating', type: 'number', min: 0, max: 3500, half: true, hint: 'Vacío o 0 = sin rating.' },
        { name: 'fideId', label: 'FIDE ID', half: true, hint: 'Opcional, solo cifras.' },
      ],
      values: { name: p.name, rating: p.rating || '', fideId: p.fideId },
      onSubmit: (v) => save({ op: 'editPlayer', id: t.id, playerId: p.id, item: v }, 'Jugador actualizado.', true),
    });
  }
  function byes(t, p, rounds) {
    form({
      title: `Descansos de ${p.name}`,
      intro: 'Marca las rondas en las que no puede jugar. No se le empareja y suma medio punto (descanso solicitado).',
      fields: [{ name: 'rounds', label: 'Rondas', type: 'checks', inline: true, options: rounds.map((n) => [String(n), `Ronda ${n}`]) }],
      values: { rounds: p.byeRounds.map(String) },
      onSubmit: async (v) => {
        const want = new Set(v.rounds.map(Number));
        for (const n of rounds) {
          if (want.has(n) === p.byeRounds.includes(n)) continue;
          const r = await save({ op: 'toggleBye', id: t.id, playerId: p.id, round: n }, null, true);
          if (!r.ok) return r;
          p = cur().players.find((x) => x.id === p.id);
        }
        notify('Descansos guardados.');
        return { ok: true };
      },
    });
  }

  A.TABVIEWS.jugadores = jugadores;
})();

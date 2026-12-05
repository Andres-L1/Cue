// Torneos: pestaña Rondas (resultados por mesa, teclado, deshacer ronda). Cuelga del contexto común window.TorneosApp (app.js).
(function () {
  const A = window.TorneosApp;
  const { T, h, fmt, notify, ask, choose, ui, KEYS, RES_SHORT, pts, names, isKO, btn, empty, save, render, generate, closeT } = A;

  // ----- Rondas -----
  function rondas(t, v) {
    const closed = t.status === 'terminado';
    if (!t.rounds.length) {
      const n = t.players.filter((p) => p.active).length;
      return [empty(n < 2 ? 'Apunta al menos a dos jugadores en la pestaña Jugadores para generar la primera ronda.' : `Hay ${n} jugadores listos. Cuando estén todos, genera la primera ronda.`,
        n >= 2 && !closed ? btn('Generar ronda 1', (e) => generate(t, e.currentTarget), 'btn small', 'gen-first') : null)];
    }
    const n = ui.round > 0 && ui.round <= t.rounds.length ? ui.round : t.rounds.length;
    const r = t.rounds[n - 1], last = n === t.rounds.length;
    const editable = !closed && (!isKO(t) || last);
    const nm = names(t), points = new Map(v.standings.map((s) => [s.id, s.points]));
    const games = r.pairings.filter((p) => p.black != null), left = games.filter((p) => !p.result).length;
    const options = isKO(t) ? ['1-0', '0-1'] : ['1-0', '1/2-1/2', '0-1'];

    const nextKey = (p) => {
      const i = games.indexOf(p);
      const after = [...games.slice(i + 1), ...games.slice(0, i)].find((x) => !x.result);
      return after ? `mesa-${n}-${after.board}` : `mesa-${n}-${p.board}`;
    };
    const setRes = (p, res, advance) => {
      if (!editable) return;
      if (isKO(t) && (res === '1/2-1/2' || res === '-/-')) { notify('En el cuadro cada mesa necesita un ganador.', 'error'); return; }
      ui.focus = advance && res ? nextKey(p) : `mesa-${n}-${p.board}`;
      save({ op: 'setResult', id: t.id, round: n, board: p.board, result: res });
    };
    const more = async (p) => {
      const opts = [['+--', 'Blancas ganan por incomparecencia'], ['--+', 'Negras ganan por incomparecencia']];
      if (!isKO(t)) opts.push(['-/-', 'No se presenta ninguno']);
      if (p.result) opts.push(['', 'Borrar el resultado', 'ghost']);
      const res = await choose({ title: `Mesa ${p.board}`, text: `${nm.get(p.white)} contra ${nm.get(p.black)}`, options: opts });
      if (res != null) setRes(p, res || null, Boolean(res));
    };
    const row = (p) => {
      const who = (id, cls) => h('span', { class: 'pl ' + cls }, h('b', { text: nm.get(id) }), points.has(id) ? h('small', { text: `${pts(points.get(id))} ${points.get(id) === 1 ? "pt" : "pts"}` }) : null);
      if (p.black == null) {
        return h('li', { class: 'mesa bye' }, h('span', { class: 'board', text: '—' }), who(p.white, 'w'),
          h('span', { class: 'bye-tag', text: T.BYES[p.bye] || 'Descansa' }), h('span'));
      }
      const label = `Mesa ${p.board}: ${nm.get(p.white)} con blancas contra ${nm.get(p.black)}. ${p.result ? T.RESULTS[p.result] : 'Sin resultado'}.`;
      return h('li', {
        class: 'mesa' + (p.result ? ' done' : ''), tabIndex: 0, 'data-k': `mesa-${n}-${p.board}`, 'aria-label': label,
        onkeydown: (e) => {
          if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
          const k = e.key.toLowerCase();
          if (KEYS[k] && editable) { e.preventDefault(); setRes(p, KEYS[k], true); return; }
          if ((k === 'delete' || k === 'backspace') && editable && p.result) { e.preventDefault(); setRes(p, null); return; }
          if (k === 'arrowdown' || k === 'arrowup') {
            e.preventDefault();
            const rows = [...document.querySelectorAll('.mesa[tabindex]')], i = rows.indexOf(e.currentTarget);
            const to = rows[i + (k === 'arrowdown' ? 1 : -1)];
            if (to) to.focus();
          }
        },
      },
      h('span', { class: 'board', text: String(p.board) }),
      who(p.white, 'w'),
      h('span', { class: 'resbox' },
        h('span', { class: 'resbtns', role: 'group', 'aria-label': `Resultado de la mesa ${p.board}` }, options.map((res) => h('button', {
          type: 'button', class: 'rb' + (p.result === res ? ' on' : ''), text: RES_SHORT[res], 'aria-pressed': String(p.result === res), disabled: !editable,
          title: `${T.RESULTS[res]} (tecla ${res === '1-0' ? '1' : res === '0-1' ? '2' : 'X'})`, tabIndex: -1, onclick: () => setRes(p, p.result === res ? null : res, p.result !== res),
        }))),
        p.result && !options.includes(p.result) ? h('span', { class: 'rb on static', text: RES_SHORT[p.result], title: T.RESULTS[p.result] }) : null,
        editable ? btn('…', () => more(p), 'icon-btn more-btn', null, { tabIndex: -1, 'aria-label': `Más resultados para la mesa ${p.board}`, title: 'Incomparecencias o borrar' }) : null),
      who(p.black, 'b'));
    };

    return [
      h('div', { class: 'toolbar' },
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Elegir ronda' }, t.rounds.map((x) => h('button', {
          type: 'button', text: `R${x.n}`, 'aria-label': `Ronda ${x.n}`, 'aria-pressed': String(x.n === n), 'data-k': 'rs-' + x.n, onclick: () => { ui.round = x.n; render(); },
        }))),
        h('div', { class: 'row' },
          btn('Hoja de mesas (PDF)', (e) => ChedexUI.busy(e.currentTarget, () => A.pdf(t, 'mesas', n)), 'btn small ghost', 'r-pdf'),
          last && !closed ? btn(`Deshacer ronda ${n}`, async () => {
            if (await ask({ title: `¿Deshacer la ronda ${n}?`, text: 'Se borran sus emparejamientos y los resultados anotados. Podrás generarla de nuevo.', ok: 'Deshacer ronda' })) {
              const r2 = await save({ op: 'undoRound', id: t.id }, `Ronda ${n} deshecha.`);
              if (r2.ok) { ui.round = 0; render(); }
            }
          }, 'btn small ghost danger-text', 'r-undo') : null)),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h2', { text: `Ronda ${n} · ${fmt.count(games.length, 'mesa', 'mesas')}` }),
          h('span', { class: 'pill ' + (left ? 'st-pendiente' : 'st-ok'), text: left ? fmt.count(left, 'resultado pendiente', 'resultados pendientes') : 'Ronda completa' })),
        editable ? h('p', { class: 'keys', id: 'keysHelp' }, 'Teclado: ', h('kbd', { text: '↑' }), h('kbd', { text: '↓' }), ' moverse · ', h('kbd', { text: '1' }), ' ganan blancas · ',
          isKO(t) ? null : [h('kbd', { text: 'X' }), ' tablas · '], h('kbd', { text: '2' }), ' ganan negras · ', h('kbd', { text: 'Supr' }), ' borrar · «…» incomparecencias') : null,
        ui.notice && ui.notice.id === t.id && ui.notice.round === n && last ? h('p', { class: 'note-info engine-note', role: 'status', 'data-k': 'engine-note', text: ui.notice.text }) : null,
        !editable && !closed ? h('p', { class: 'note-info', text: 'En el cuadro solo se corrige la última ronda. Deshaz las siguientes si necesitas cambiar esta.' }) : null,
        h('ol', { class: 'mesas', 'aria-describedby': editable ? 'keysHelp' : null }, r.pairings.map(row)),
        last && !closed && !left ? h('div', { class: 'row end' },
          t.format === 'suizo' && n >= t.roundsPlan.total ? btn('Cerrar torneo y ver el podio', () => closeT(t), 'btn small', 'r-close') : btn(`Generar ronda ${n + 1}`, (e) => generate(t, e.currentTarget), 'btn small', 'r-next')) : null),
    ];
  }

  A.TABVIEWS.rondas = rondas;
})();

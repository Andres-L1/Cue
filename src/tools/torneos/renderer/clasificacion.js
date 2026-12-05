// Torneos: pestañas Clasificación (con podio) y Cuadro. Cuelga del contexto común window.TorneosApp (app.js).
(function () {
  const A = window.TorneosApp;
  const { T, h, pts, tb, names, isKO, btn, empty } = A;

  // ----- Clasificación y podio -----
  function podium(t, v) {
    const nm = names(t), byId = new Map(v.standings.map((s) => [s.id, s]));
    const ids = v.podium.slice(0, 3);
    if (!ids.length) return null;
    const order = [1, 0, 2].filter((i) => ids[i] != null);
    return h('section', { class: 'podium', 'aria-label': 'Podio' }, order.map((i) => h('div', { class: 'step p' + (i + 1) },
      h('b', { class: 'pname', text: nm.get(ids[i]) }),
      byId.get(ids[i]) && !isKO(t) ? h('small', { text: `${pts(byId.get(ids[i]).points)} puntos` }) : null,
      h('span', { class: 'block', text: String(i + 1), 'aria-label': `${i + 1}.º puesto` }))));
  }
  function standingsTable(t, v) {
    const tbs = t.options.tiebreaks;
    return h('div', { class: 'scroll-x' }, h('table', { class: 'tbl standings' },
      h('thead', {}, h('tr', {}, h('th', { class: 'num', text: '#' }), h('th', { text: 'Jugador' }), h('th', { class: 'num', text: 'Rating' }), h('th', { class: 'num', text: 'Puntos' }),
        tbs.map((k) => h('th', { class: 'num', title: T.TIEBREAKS[k][1] }, h('abbr', { title: T.TIEBREAKS[k][1], text: T.TIEBREAKS[k][0] }))))),
      h('tbody', {}, v.standings.map((s) => h('tr', { class: (s.rank <= 3 ? 'podio' : '') + (s.active ? '' : ' off') },
        h('td', { class: 'num rank', text: String(s.rank) }),
        h('td', {}, h('b', { text: s.name }), s.active ? null : h('span', { class: 'pill st-retirado', text: 'Retirado' })),
        h('td', { class: 'num', text: s.rating ? String(s.rating) : '—' }),
        h('td', { class: 'num pts', text: pts(s.points) }),
        tbs.map((k) => h('td', { class: 'num', text: tb(s.tiebreaks[k]) })))))));
  }
  function clasificacion(t, v) {
    if (v.error) return [h('p', { class: 'warnline', text: v.error })];
    if (!v.standings.length) return [empty('La clasificación aparece en cuanto haya jugadores.')];
    return [
      t.status === 'terminado' ? h('section', { class: 'panel final' }, h('h2', { text: 'Clasificación definitiva' }), podium(t, v)) : null,
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h2', { text: t.status === 'terminado' ? 'Clasificación final' : t.rounds.length ? `Tras la ronda ${t.rounds.length}${v.pending ? ' (con resultados pendientes)' : ''}` : 'Antes de empezar' }),
          h('div', { class: 'row tight' }, btn('PDF', (e) => ChedexUI.busy(e.currentTarget, () => A.pdf(t, 'clasificacion')), 'mini-btn', 'c-pdf', { 'aria-label': 'Clasificación en PDF' }), btn('CSV', () => A.csv(t), 'mini-btn', 'c-csv', { 'aria-label': 'Clasificación en CSV' }))),
        standingsTable(t, v),
        t.options.tiebreaks.length ? h('dl', { class: 'tb-legend' }, t.options.tiebreaks.map((k, i) => [h('dt', { text: `${i + 1}. ${T.TIEBREAKS[k][0]}` }), h('dd', { text: T.TIEBREAKS[k][1] })])) : null),
    ];
  }

  // ----- Cuadro -----
  function cuadro(t, v) {
    if (!v.bracket) return [v.error ? h('p', { class: 'warnline', text: v.error }) : empty('El cuadro aparece al generar la primera ronda.')];
    const nm = names(t);
    const col = (rd, i) => h('div', { class: 'bcol' }, h('h3', { text: rd.name || `Ronda ${i + 1}` }), (rd.matches || []).map((m) => h('div', { class: 'match' },
      [m.white, m.black].map((id) => h('span', { class: 'mp' + (m.winner && m.winner === id ? ' win' : m.winner ? ' lose' : '') }, id === false ? h('i', { text: 'Pase directo' }) : id == null ? h('i', { text: 'Por decidir' }) : nm.get(id) || '—')))));
    return [
      v.podium.length ? h('section', { class: 'panel final' }, h('h2', { text: 'Campeón y podio' }), podium(t, v)) : null,
      h('section', { class: 'panel' }, h('h2', { text: t.format === 'doble-ko' ? 'Cuadro de ganadores' : 'Cuadro' }), h('div', { class: 'bracket' }, v.bracket.rounds.map(col))),
      v.bracket.losers && v.bracket.losers.length ? h('section', { class: 'panel' }, h('h2', { text: 'Cuadro de repesca' }), h('div', { class: 'bracket' }, v.bracket.losers.map(col))) : null,
    ];
  }

  A.TABVIEWS.clasificacion = clasificacion;
  A.TABVIEWS.cuadro = cuadro;
})();

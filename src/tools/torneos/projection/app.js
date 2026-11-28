// Torneos · proyección: pantalla grande de solo lectura. Recibe el torneo y sus derivados por window.proyeccion
// y se repinta sola en cada cambio. Datos del usuario siempre como texto (textContent).
(function () {
  const api = window.proyeccion;
  const $ = (id) => document.getElementById(id);
  const RES = { '1-0': '1 – 0', '0-1': '0 – 1', '1/2-1/2': '½ – ½', '+--': '+ – −', '--+': '− – +', '-/-': '− – −' };
  const FORMAT = { suizo: 'Suizo', liga: 'Liga', eliminatoria: 'Eliminatoria', 'doble-ko': 'Doble eliminatoria' };
  const ROTATE_MS = 20e3;
  let D = null; // { tournament, view, settings }
  let shown = '';
  let flip = 0;

  function h(tag, cls, text, ...kids) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    for (const k of kids) if (k) el.append(k);
    return el;
  }
  const pts = (x) => { const w = Math.floor(x), half = x - w >= 0.5; return (w || !half ? String(w) : '') + (half ? '½' : ''); };

  function mode() {
    const t = D.tournament, m = D.settings.mode;
    if (m !== 'auto') return m;
    if (t.status === 'terminado' && D.view.podium.length) return 'podio';
    if (!t.rounds.length) return 'clasificacion';
    return flip % 2 ? 'clasificacion' : 'ronda';
  }

  function ronda(t) {
    const r = t.rounds[t.rounds.length - 1];
    const nm = new Map(t.players.map((p) => [p.id, p.name]));
    const pointsOf = new Map(D.view.standings.map((s) => [s.id, s.points]));
    const grid = h('ol', 'boards' + (r.pairings.length > 10 ? ' two' : ''));
    for (const p of r.pairings) {
      const who = (id, cls) => h('span', 'who ' + cls, null, h('b', null, nm.get(id) || ''), pointsOf.has(id) ? h('small', null, `${pts(pointsOf.get(id))}`) : null);
      grid.append(p.black == null
        ? h('li', 'board bye', null, h('span', 'n', '—'), who(p.white, 'w'), h('span', 'res muted', p.bye === 'half' ? 'Descanso solicitado' : 'Descansa'), h('span'))
        : h('li', 'board' + (p.result ? ' done' : ''), null, h('span', 'n', String(p.board)), who(p.white, 'w'), h('span', 'res', p.result ? RES[p.result] : '·  ·'), who(p.black, 'b')));
    }
    const left = r.pairings.filter((p) => p.black != null && !p.result).length;
    return [h('h2', 'section', `Ronda ${r.n}`, h('span', 'tag', left ? `${left} en juego` : 'Ronda terminada')), grid];
  }

  function clasificacion(t) {
    const rows = D.view.standings.slice(0, 24);
    if (!rows.length) return [h('p', 'big-empty', D.view.error || 'La clasificación aparecerá cuando empiece el torneo.')];
    const tb = t.options.tiebreaks[0];
    const list = h('ol', 'table' + (rows.length > 12 ? ' two' : ''));
    for (const s of rows) {
      list.append(h('li', 'row' + (s.rank <= 3 ? ' top' : '') + (s.active ? '' : ' off'), null,
        h('span', 'rank', String(s.rank)), h('span', 'pname', s.name), h('span', 'pts', pts(s.points)),
        tb ? h('span', 'tb', s.tiebreaks[tb] == null ? '' : String(Math.round(s.tiebreaks[tb] * 100) / 100).replace('.', ',')) : null));
    }
    const title = t.status === 'terminado' ? 'Clasificación final' : t.rounds.length ? `Clasificación · ronda ${t.rounds.length}` : 'Jugadores';
    return [h('h2', 'section', title, D.view.standings.length > 24 ? h('span', 'tag', `Primeros 24 de ${D.view.standings.length}`) : null), list];
  }

  function podio(t) {
    const ids = D.view.podium.slice(0, 3);
    if (!ids.length) return clasificacion(t);
    const nm = new Map(t.players.map((p) => [p.id, p.name]));
    const by = new Map(D.view.standings.map((s) => [s.id, s]));
    const wrap = h('div', 'podium');
    for (const i of [1, 0, 2]) {
      if (ids[i] == null) continue;
      const s = by.get(ids[i]);
      wrap.append(h('div', 'step p' + (i + 1), null, h('b', 'pname', nm.get(ids[i]) || ''),
        s && !['eliminatoria', 'doble-ko'].includes(t.format) ? h('small', null, `${pts(s.points)} puntos`) : null, h('span', 'block', String(i + 1))));
    }
    return [h('h2', 'section center', '¡Enhorabuena!'), wrap];
  }

  function timer() {
    const T = D && D.settings.timer, el = $('timer');
    if (!T || !T.total || (D.tournament && D.tournament.status === 'terminado')) { el.hidden = true; return; }
    const ms = T.running ? Math.max(0, T.endsAt - Date.now()) : T.left;
    const s = Math.ceil(ms / 1000);
    el.hidden = false;
    el.textContent = ms > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Tiempo';
    el.classList.toggle('low', ms > 0 && ms <= 60e3);
    el.classList.toggle('over', ms <= 0);
    el.classList.toggle('paused', !T.running && ms > 0);
  }

  function render() {
    document.body.dataset.theme = D && D.settings.theme === 'claro' ? 'claro' : 'oscuro';
    const t = D && D.tournament;
    timer();
    if (!t) {
      $('name').textContent = 'Torneos de Chedex'; $('kicker').textContent = 'Proyección';
      $('stage').replaceChildren(h('p', 'big-empty', 'Elige un torneo en la pestaña Proyección del panel.'));
      shown = '';
      return;
    }
    $('name').textContent = t.name;
    $('kicker').textContent = [FORMAT[t.format], t.status === 'terminado' ? 'Terminado' : t.rounds.length ? `Ronda ${t.rounds.length}${t.format === 'suizo' ? ` de ${t.roundsPlan.total}` : ''}` : 'A punto de empezar'].join(' · ');
    const m = mode();
    const body = m === 'ronda' && t.rounds.length ? ronda(t) : m === 'podio' ? podio(t) : clasificacion(t);
    $('stage').replaceChildren(...body);
    if (shown !== m) { $('stage').classList.remove('in'); void $('stage').offsetWidth; $('stage').classList.add('in'); }
    shown = m;
  }

  // F: pantalla completa (Esc la quita, lo hace el navegador). El aviso se esconde a los pocos segundos.
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'f' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
  });
  setTimeout(() => $('hint').classList.add('gone'), 6000);
  setInterval(timer, 250);
  setInterval(() => { if (D && D.tournament && D.settings.mode === 'auto') { flip++; render(); } }, ROTATE_MS);

  if (!api) { $('stage').replaceChildren(h('p', 'big-empty', 'Falta la conexión con el panel de Torneos.')); return; }
  api.onUpdate((p) => { if (p && p.ok) { D = p; render(); } });
  api.get().then((p) => { if (p && p.ok) { D = p; render(); } });
})();

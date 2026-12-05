// Torneos: interfaz. Los datos y el motor viven en el proceso principal (window.torneos, preload.js); aquí solo se pinta.
// Los datos del usuario se insertan siempre como texto (ChedexUI.h nunca usa innerHTML).
(function () {
  const T = window.TorneosLogic;
  const { h, add, fmt, notify, modal, ask, choose, form, busy, viewIn } = window.ChedexUI;
  const $ = (id) => document.getElementById(id);
  const api = window.torneos;
  // Franja libre bajo la app mientras haya avisos (ver .app en style.css): los avisos nunca tapan botones.
  const toastBox = $('toasts');
  new ResizeObserver(() => document.documentElement.style.setProperty('--toasts-h', toastBox.offsetHeight ? toastBox.offsetHeight + 24 + 'px' : '0px')).observe(toastBox);

  let S = null; // Estado del núcleo: { data, views, today, warning, projection }
  let view = 'inicio';
  let shown = '';
  const generating = new Set(); // ids de torneo con una generación de ronda en curso // vista + pestaña pintada: la entrada animada solo al cambiarla, no al refrescar tras guardar
  const ui = { id: null, tab: 'jugadores', round: 0, sort: 'rating', focus: '', open: true, docRound: 0, timerMin: 0 };

  const STATUS = { borrador: 'Borrador', 'en curso': 'En curso', terminado: 'Terminado' };
  const RES_SHORT = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½', '+--': '+ / −', '--+': '− / +', '-/-': '− / −' };
  const KEYS = { 1: '1-0', x: '1/2-1/2', 2: '0-1' };

  const pts = (x) => { const w = Math.floor(x), half = x - w >= 0.5; return (w || !half ? String(w) : '') + (half ? '½' : ''); };
  const tb = (x) => (x == null ? '—' : String(Math.round(x * 100) / 100).replace('.', ','));
  const cur = () => S && S.data.tournaments.find((t) => t.id === ui.id);
  const vw = (t) => S.views[t.id] || { pending: 0, standings: [], bracket: null, podium: [], error: '' };
  const names = (t) => new Map(t.players.map((p) => [p.id, p.name]));
  const isKO = (t) => T.KO.includes(t.format);
  const whenText = (t) => [t.when.date ? fmt.long(t.when.date) : 'Sin fecha', t.when.time].filter(Boolean).join(' · ');
  const whereText = (t) => (t.when.mode === 'online' ? ['En línea', t.when.platform].filter(Boolean).join(' · ') : t.when.place || 'Lugar por decidir');
  const paceText = (p) => `${T.PACES[p.preset].label} · ${p.minutes} min + ${p.increment} s`;
  const roundLabel = (t) => (t.format === 'suizo' ? `Ronda ${t.rounds.length} de ${t.roundsPlan.total}` : t.rounds.length ? `Ronda ${t.rounds.length}` : 'Sin empezar');
  const btn = (text, onclick, cls = 'btn small', k, extra) => h('button', { class: cls, type: 'button', text, onclick, 'data-k': k, ...extra });
  const empty = (text, ...kids) => h('div', { class: 'empty' }, h('p', { text }), kids);
  const panel = (title, ...kids) => h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: title })), kids);

  // ---------- Llamadas al núcleo ----------
  async function call(promise, okMsg, quiet) {
    let r;
    try { r = await promise; } catch (e) { r = { ok: false, error: 'No se pudo comunicar con Torneos: ' + e.message }; }
    if (!r || typeof r !== 'object') r = { ok: false, error: 'Respuesta no válida de Torneos.' };
    if (r.ok && r.data) { S = r; render(); }
    if (r.ok && r.projection && S) { S.projection = r.projection; if (!r.data) render(); }
    if (!r.ok && !r.canceled && !quiet) notify(r.error || 'Error desconocido.', 'error');
    if (r.ok && okMsg) notify(okMsg);
    return r;
  }
  const save = (m, okMsg, quiet) => call(api.save(m), okMsg, quiet);

  // ---------- Render ----------
  function go(v, opts) {
    view = v;
    Object.assign(ui, opts || {});
    render(true);
  }
  function render(fresh) {
    if (!S) return;
    if (view === 'torneo' && !cur()) view = 'inicio';
    const main = $('main'), active = document.activeElement, key = ui.focus || (active && active.dataset && active.dataset.k) || '';
    ui.focus = '';
    const top = fresh ? 0 : main.scrollTop;
    document.querySelectorAll('#nav > button').forEach((b) => {
      const on = b.dataset.view === view;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    const open = S.data.tournaments.filter((t) => t.status !== 'terminado').slice(-6).reverse();
    $('recentLabel').hidden = !open.length;
    $('recent').replaceChildren(...open.map((t) => h('button', {
      type: 'button', class: view === 'torneo' && ui.id === t.id ? 'active' : '', 'data-k': 'rec-' + t.id, title: t.name, 'aria-label': t.name,
      'aria-current': view === 'torneo' && ui.id === t.id ? 'page' : null, onclick: () => go('torneo', { id: t.id, tab: 'jugadores', round: 0 }),
    }, h('i', { class: 'dot s-' + t.status.replace(' ', '-'), 'aria-hidden': 'true' }), h('span', { text: t.name }))));
    $('banner').hidden = !S.warning;
    $('banner').replaceChildren(S.warning || '', S.warning && !S.readOnly ? h('button', { type: 'button', class: 'mini-btn', text: 'Entendido', 'data-k': 'banner-ok', onclick: () => call(api.dismissWarning()) }) : '');
    $('viewActions').replaceChildren();
    $('view').replaceChildren();
    $('view').className = 'view v-' + view;
    VIEWS[view]($('view'), $('viewActions'));
    const sig = view === 'torneo' ? `torneo:${ui.id}:${ui.tab}` : view;
    if (sig !== shown) { shown = sig; viewIn($('view')); }
    main.scrollTop = top;
    if (fresh && !key.startsWith('mesa-')) $('viewTitle').focus({ preventScroll: true });
    else if (key && !(document.activeElement && document.activeElement.closest('dialog'))) {
      const el = document.querySelector(`[data-k="${CSS.escape(key)}"]`);
      if (el) el.focus({ preventScroll: !fresh }); else if (!document.querySelector('dialog[open]')) $('viewTitle').focus({ preventScroll: true });
    }
  }
  const setTitle = (title, eyebrow) => { $('viewTitle').textContent = title; $('viewEyebrow').textContent = eyebrow; };

  // ---------- Inicio ----------
  function card(t) {
    const v = vw(t), active = t.players.filter((p) => p.active).length;
    return h('div', { class: 'tcard-wrap' },
      h('button', { type: 'button', class: 'tcard s-' + t.status.replace(' ', '-'), 'data-k': 'card-' + t.id, onclick: () => go('torneo', { id: t.id, tab: t.rounds.length ? 'rondas' : 'jugadores', round: 0 }) },
        h('span', { class: 'pill st-' + t.status.replace(' ', '-'), text: STATUS[t.status] }),
        h('b', { class: 'tname', text: t.name }),
        h('span', { class: 'tmeta', text: `${whenText(t)} · ${whereText(t)}` }),
        h('span', { class: 'tfacts' },
          h('span', { text: T.FORMATS[t.format][0] }), h('span', { text: fmt.count(active, 'jugador', 'jugadores') }), h('span', { text: roundLabel(t) }),
          v.pending ? h('span', { class: 'warn', text: fmt.count(v.pending, 'resultado pendiente', 'resultados pendientes') }) : null)),
      btn('Borrar', () => deleteTournament(t), 'mini-btn ghost danger-text tcard-del', 'del-' + t.id, { 'aria-label': `Borrar el torneo ${t.name}` }));
  }
  function inicio(root, actions) {
    setTitle('Mis torneos', fmt.long(S.today));
    const list = S.data.tournaments;
    if (list.length) actions.append(btn('Crear torneo', () => A.newWizard(), 'btn small', 'act-new'));
    if (!list.length) {
      root.append(h('section', { class: 'panel welcome' },
        h('h2', { text: 'Organiza tu primer torneo' }),
        h('p', { text: 'Crea el torneo en cuatro pasos, apunta a los jugadores y Chedex empareja cada ronda, lleva la clasificación con sus desempates y lo proyecta en la tele del club. Todo se queda en este equipo.' }),
        btn('Crear torneo', () => A.newWizard(), 'btn small', 'welcome-new')));
    }
    for (const [st, title] of [['en curso', 'En curso'], ['borrador', 'Borradores'], ['terminado', 'Terminados']]) {
      const ts = list.filter((t) => t.status === st).reverse();
      if (ts.length) root.append(h('section', { class: 'group', 'aria-label': title }, h('h3', { class: 'group-title', text: `${title} · ${ts.length}` }), h('div', { class: 'tcards' }, ts.map(card))));
    }
    root.append(A.backupPanel());
  }

  // ---------- Panel del torneo ----------
  const TABS = [['jugadores', 'Jugadores'], ['rondas', 'Rondas'], ['clasificacion', 'Clasificación'], ['cuadro', 'Cuadro'], ['proyeccion', 'Proyección'], ['exportar', 'Exportar']];
  function tabs(t) {
    const list = TABS.filter(([k]) => k !== 'cuadro' || isKO(t));
    if (!list.some(([k]) => k === ui.tab)) ui.tab = 'jugadores';
    const pick = (k, focus) => { ui.tab = k; if (focus) ui.focus = 'tab-' + k; render(); };
    return h('div', {
      class: 'tabs', role: 'tablist', 'aria-label': 'Secciones del torneo',
      onkeydown: (e) => {
        const i = list.findIndex(([k]) => k === ui.tab);
        const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: list.length - 1 }[e.key];
        if (j == null) return;
        e.preventDefault();
        pick(list[(j + list.length) % list.length][0], true);
      },
    }, list.map(([k, label]) => h('button', {
      type: 'button', role: 'tab', id: 'tab-' + k, 'aria-selected': String(ui.tab === k), 'aria-controls': 'tabPanel',
      tabIndex: ui.tab === k ? 0 : -1, 'data-k': 'tab-' + k, onclick: () => pick(k),
    }, label, k === 'rondas' && vw(t).pending ? h('b', { class: 'count', text: vw(t).pending, 'aria-label': `, ${vw(t).pending} pendientes` }) : null)));
  }
  async function deleteTournament(t) {
    if (!(await ask({ title: `¿Borrar «${t.name}»?`, text: 'Se borran sus jugadores, rondas y resultados. Si te equivocas, puedes recuperarlo desde una copia automática.', ok: 'Borrar torneo' }))) return;
    const r = await save({ op: 'delete', id: t.id }, 'Torneo borrado.');
    if (r.ok) { A.clearWizard(); go('inicio'); }
  }
  function torneo(root, actions) {
    const t = cur(), v = vw(t), closed = t.status === 'terminado';
    setTitle(t.name, `${STATUS[t.status]} · ${T.FORMATS[t.format][0]} · ${whenText(t)}`);
    actions.append(...[
      btn('Editar datos', () => A.editWizard(t), 'btn small ghost', 'act-edit'),
      btn('Borrar', () => deleteTournament(t), 'btn small ghost danger-text', 'act-del'),
      closed ? btn('Reabrir', () => save({ op: 'reopen', id: t.id }, 'Torneo reabierto.'), 'btn small ghost', 'act-reopen')
        : btn('Generar ronda', (e) => generate(t, e.currentTarget), 'btn small', 'act-gen', { disabled: t.format === 'suizo' && t.rounds.length >= t.roundsPlan.total ? true : null }),
      !closed && t.rounds.length ? btn('Cerrar torneo', () => closeT(t), 'btn small ghost', 'act-close') : null].filter(Boolean)); // append(null) pintaría «null»
    const active = t.players.filter((p) => p.active).length;
    root.append(h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Jugadores' }), h('b', { text: String(active) }), h('small', { text: t.capacity ? `de ${t.capacity} plazas` : t.players.length > active ? `${t.players.length - active} retirados` : 'activos' })),
      h('div', { class: 'stat accent' }, h('span', { class: 'stat-label', text: 'Ronda' }), h('b', { text: t.rounds.length ? String(t.rounds.length) : '—' }), h('small', { text: t.format === 'suizo' ? `de ${t.roundsPlan.total}` : T.FORMATS[t.format][0] })),
      h('div', { class: 'stat' + (v.pending ? ' warn' : '') }, h('span', { class: 'stat-label', text: 'Pendientes' }), h('b', { text: String(v.pending) }), h('small', { text: 'resultados de la ronda' })),
      h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Ritmo' }), h('b', { text: `${t.pace.minutes}+${t.pace.increment}` }), h('small', { text: `${T.PACES[t.pace.preset].label} · ${t.roundsPlan.minutesEach} min/ronda` }))));
    if (v.error) root.append(h('p', { class: 'warnline', role: 'alert', text: `Clasificación no disponible: ${v.error}` }));
    root.append(tabs(t), h('div', { class: 'tabpanel', role: 'tabpanel', id: 'tabPanel', 'aria-labelledby': 'tab-' + ui.tab }, TABVIEWS[ui.tab](t, v)));
  }

  // el: botón pulsado; queda ocupado (busy) solo durante la llamada, no mientras se muestran los diálogos.
  // Guardia por torneo, compartida por todos los botones de generar: el núcleo no rechaza una segunda ronda
  // si la primera salió sin partidas pendientes (p. ej. todo descansos).
  async function generate(t, el) {
    if (generating.has(t.id)) return;
    generating.add(t.id);
    const run = () => call(api.save({ op: 'generateRound', id: t.id }), null, true);
    let r;
    try { r = el ? await busy(el, run) : await run(); } finally { generating.delete(t.id); }
    if (!r) return;
    if (r.ok) { ui.notice = r.notice ? { id: t.id, round: r.round, text: r.notice } : null; ui.tab = 'rondas'; ui.round = r.round; ui.focus = `mesa-${r.round}-1`; render(); notify(`Ronda ${r.round} generada.`); return; }
    if (r.code === 'pendientes') {
      if (await choose({ title: 'Faltan resultados', text: r.error, options: [['ir', 'Ir a la primera mesa sin resultado']] })) {
        const last = t.rounds[t.rounds.length - 1], p = last.pairings.find((x) => x.black != null && !x.result);
        ui.tab = 'rondas'; ui.round = last.n; ui.focus = p ? `mesa-${last.n}-${p.board}` : ''; render();
      }
    } else if (r.code === 'completo') {
      if (await ask({ title: 'No quedan rondas', text: r.error, ok: 'Cerrar torneo', danger: false })) closeT(t, true);
    } else if (!r.canceled) notify(r.error, 'error');
  }
  async function closeT(t, sure) {
    if (!sure && !(await ask({ title: '¿Cerrar el torneo?', text: 'La clasificación queda como definitiva y se muestra el podio. Podrás reabrirlo si hace falta corregir algo.', ok: 'Cerrar torneo', danger: false }))) return;
    const r = await save({ op: 'close', id: t.id }, 'Torneo cerrado. ¡Enhorabuena a los ganadores!');
    if (r.ok) { ui.tab = 'clasificacion'; render(); }
  }

  const TABVIEWS = {}; // cada pestaña la registra su archivo (jugadores, rondas, clasificacion, proyeccion)
  const VIEWS = { inicio, torneo }; // asistente.js añade «asistente»

  // Contexto común para los demás archivos de la interfaz (cargados después de este en index.html).
  // S se reasigna en call(): se lee siempre con el getter A.S, nunca con una copia.
  const A = window.TorneosApp = {
    T, h, add, fmt, notify, modal, ask, choose, form, $, api, ui, get S() { return S; },
    STATUS, RES_SHORT, KEYS, pts, tb, cur, vw, names, isKO, whenText, whereText, paceText, roundLabel, btn, empty, panel,
    call, save, go, render, setTitle, deleteTournament, generate, closeT, TABVIEWS, VIEWS,
  };

  // ---------- Arranque ----------
  document.querySelectorAll('#nav > button').forEach((b) => { const t = b.querySelector('span').textContent; b.title = t; b.setAttribute('aria-label', t); });
  $('nav').addEventListener('click', (e) => {
    const b = e.target.closest('#nav > button[data-view]');
    if (!b) return;
    if (b.dataset.view === 'asistente') A.newWizard(); else go(b.dataset.view);
  });
  async function start() {
    if (!api) { $('viewTitle').textContent = 'No se pudo iniciar Torneos'; $('view').append(empty('Falta la conexión con el Launcher. Ciérralo y vuelve a abrir Torneos.')); return; }
    api.onProjectionClosed(() => { if (S) { S.projection.open = false; render(); } });
    const r = await call(api.get(), null, true);
    if (!r.ok) {
      $('viewTitle').textContent = 'No se pudieron cargar los datos';
      $('view').replaceChildren(empty(r.error || 'Error desconocido.', btn('Reintentar', start, 'btn small')));
    }
  }
  document.addEventListener('DOMContentLoaded', start);
})();

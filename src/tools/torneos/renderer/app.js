// Torneos: interfaz. Los datos y el motor viven en el proceso principal (window.torneos, preload.js); aquí solo se pinta.
// Los datos del usuario se insertan siempre como texto (ChedexUI.h nunca usa innerHTML).
(function () {
  const T = window.TorneosLogic;
  const { h, add, fmt, notify, modal, ask, choose, form } = window.ChedexUI;
  const $ = (id) => document.getElementById(id);
  const api = window.torneos;
  // Franja libre bajo la app mientras haya avisos (ver .app en style.css): los avisos nunca tapan botones.
  const toastBox = $('toasts');
  new ResizeObserver(() => document.documentElement.style.setProperty('--toasts-h', toastBox.offsetHeight ? toastBox.offsetHeight + 24 + 'px' : '0px')).observe(toastBox);

  let S = null; // Estado del núcleo: { data, views, today, warning, projection }
  let view = 'inicio';
  const ui = { id: null, tab: 'jugadores', round: 0, sort: 'rating', focus: '', open: true, docRound: 0, timerMin: 0 };
  let wz = null; // asistente: { step, v, editId }

  const STATUS = { borrador: 'Borrador', 'en curso': 'En curso', terminado: 'Terminado' };
  const RES_SHORT = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½', '+--': '+ / −', '--+': '− / +', '-/-': '− / −' };
  const KEYS = { 1: '1-0', x: '1/2-1/2', 2: '0-1' };
  const STEPS = ['Nombre', 'Cuándo y dónde', 'Cómo jugáis', 'Cuánto dura'];
  const PLATFORMS = ['Lichess', 'Chess.com', 'Otra'];
  const POINT_PRESETS = { clasico: ['1 · ½ · 0', { win: 1, draw: 0.5, loss: 0, bye: 1 }], futbol: ['3 · 1 · 0', { win: 3, draw: 1, loss: 0, bye: 3 }] };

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
    $('banner').hidden = !S.warning; $('banner').textContent = S.warning || '';
    $('viewActions').replaceChildren();
    $('view').replaceChildren();
    $('view').className = 'view v-' + view;
    VIEWS[view]($('view'), $('viewActions'));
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
    if (list.length) actions.append(btn('Crear torneo', () => newWizard(), 'btn small', 'act-new'));
    if (!list.length) {
      root.append(h('section', { class: 'panel welcome' },
        h('h2', { text: 'Organiza tu primer torneo' }),
        h('p', { text: 'Crea el torneo en cuatro pasos, apunta a los jugadores y Chedex empareja cada ronda, lleva la clasificación con sus desempates y lo proyecta en la tele del club. Todo se queda en este equipo.' }),
        btn('Crear torneo', () => newWizard(), 'btn small', 'welcome-new')));
    }
    for (const [st, title] of [['en curso', 'En curso'], ['borrador', 'Borradores'], ['terminado', 'Terminados']]) {
      const ts = list.filter((t) => t.status === st).reverse();
      if (ts.length) root.append(h('section', { class: 'group', 'aria-label': title }, h('h3', { class: 'group-title', text: `${title} · ${ts.length}` }), h('div', { class: 'tcards' }, ts.map(card))));
    }
    root.append(backupPanel());
  }

  // ---------- Asistente de creación (y edición) ----------
  function defaults() {
    return {
      name: '', when: { date: S.today, time: '17:00', mode: 'presencial', place: '', platform: 'Lichess', link: '', notes: '' },
      format: 'suizo', pace: { preset: 'rapidas', minutes: 10, increment: 5 }, roundsPlan: { total: 5, minutesEach: T.estimateMinutes(10, 5) },
      capacity: 0, options: { tiebreaks: T.DEFAULT_TB.suizo.slice(), twoGames: false, points: { ...T.POINTS } },
    };
  }
  function newWizard() { wz = { step: 0, v: defaults(), editId: null, auto: true }; go('asistente'); }
  function editWizard(t) {
    const { name, when, format, pace, roundsPlan, capacity, options } = JSON.parse(JSON.stringify(t));
    wz = { step: 0, v: { name, when, format, pace, roundsPlan, capacity, options }, editId: t.id, auto: false, locked: t.rounds.length > 0, closed: t.status === 'terminado' };
    go('asistente');
  }
  const est = () => T.estimateMinutes(wz.v.pace.minutes, wz.v.pace.increment);
  function endTime() {
    const v = wz.v;
    if (v.format !== 'suizo' || !T.isTime(v.when.time)) return '';
    const m = +v.when.time.slice(0, 2) * 60 + +v.when.time.slice(3) + v.roundsPlan.total * v.roundsPlan.minutesEach;
    const days = Math.floor(m / 1440), hm = m % 1440;
    return `${String(Math.floor(hm / 60)).padStart(2, '0')}:${String(hm % 60).padStart(2, '0')}${days ? ` (${days === 1 ? 'al día siguiente' : `${days} días después`})` : ''}`;
  }

  function poster() {
    const v = wz.v, w = v.when;
    const facts = [
      ['Cuándo', [w.date && T.isDate(w.date) ? fmt.long(w.date) : 'Fecha por decidir', w.time].filter(Boolean).join(' · ')],
      ['Dónde', w.mode === 'online' ? ['En línea', w.platform].filter(Boolean).join(' · ') : w.place || 'Lugar por decidir'],
      ['Formato', T.FORMATS[v.format][0] + (v.format === 'suizo' ? ` · ${v.roundsPlan.total} rondas` : '')],
      ['Ritmo', paceText(v.pace)],
    ];
    if (Number(v.capacity) > 0) facts.push(['Plazas', String(v.capacity)]);
    return h('div', { class: 'poster', role: 'img', 'aria-label': `Vista previa del cartel: ${v.name || 'tu torneo'}` },
      h('div', { class: 'poster-brand' }, h('img', { src: '../../../shared/logo.png', alt: '' }), h('span', {}, 'che', h('em', { text: 'dex' }))),
      h('p', { class: 'poster-kicker', text: 'Torneo de ajedrez' }),
      h('p', { class: 'poster-title' + (v.name ? '' : ' ph'), text: v.name || 'Tu torneo' }),
      h('dl', { class: 'poster-facts' }, facts.map(([k, x]) => h('div', {}, h('dt', { text: k }), h('dd', { text: x })))),
      w.notes ? h('p', { class: 'poster-notes', text: w.notes }) : null,
      h('p', { class: 'poster-foot', text: 'Organizado con Chedex' }));
  }
  const refreshPoster = () => { const p = $('posterBox'); if (p) p.replaceChildren(poster()); const e = $('wzEnd'); if (e) e.textContent = endText(); };
  const endText = () => { const e = endTime(); return e ? `Si empezáis a las ${wz.v.when.time}, terminaréis hacia las ${e}.` : wz.v.format === 'suizo' ? 'Pon una hora de inicio para calcular cuándo termina.' : 'En liga y eliminatoria la duración depende de cuántos jugadores se apunten.'; };

  // Campo con etiqueta. set(valor) actualiza wz.v; structural = repintar el paso (cambia lo que se ve).
  let fid = 0;
  function field(label, input, hint, cls) {
    const id = 'wz' + (++fid);
    input.id = id;
    return h('div', { class: 'field ' + (cls || '') }, h('label', { for: id, text: label }), input, hint ? h('p', { class: 'field-hint', text: hint }) : null);
  }
  function inp(k, value, set, attrs) {
    return h('input', { value: value == null ? '' : value, 'data-k': k, autocomplete: 'off', ...attrs, oninput: (e) => { set(e.target.value); refreshPoster(); } });
  }
  function radios(name, legend, options, value, set, cls) {
    return h('fieldset', { class: 'radios ' + (cls || '') }, h('legend', { text: legend }),
      h('div', { class: 'choices' }, options.map(([val, title, desc, disabled]) => h('label', { class: 'choice' + (val === value ? ' on' : '') + (disabled ? ' off' : '') },
        h('input', { type: 'radio', name, value: val, checked: val === value, disabled: Boolean(disabled), 'data-k': `${name}-${val}`, onchange: () => { set(val); render(); } }),
        h('b', { text: title }), desc ? h('small', { text: desc }) : null))));
  }

  function step1(v) {
    return [
      field('Nombre del torneo', inp('wz-name', v.name, (x) => { v.name = x; }, { maxlength: 80, placeholder: 'Por ejemplo: Abierto de primavera' }), 'Saldrá en el cartel, en los PDF y en la proyección.'),
      h('div', { class: 'ideas' }, h('span', { class: 'flabel', text: 'Ideas rápidas' }),
        h('div', { class: 'row tight' }, T.NAME_IDEAS.map((idea, i) => btn(idea, () => { v.name = idea; ui.focus = 'wz-name'; render(); }, 'chip-btn', 'idea-' + i)))),
    ];
  }
  function step2(v) {
    const w = v.when;
    return [
      radios('mode', 'Dónde se juega', [['presencial', 'Presencial', 'En el club, el colegio o cualquier sala.'], ['online', 'En línea', 'Cada uno desde su casa, en una plataforma.']], w.mode, (x) => { w.mode = x; }),
      h('div', { class: 'fields' },
        field('Fecha', inp('wz-date', w.date, (x) => { w.date = x; }, { type: 'date' }), null, 'half'),
        field('Hora de inicio', inp('wz-time', w.time, (x) => { w.time = x; }, { type: 'time' }), null, 'half'),
        w.mode === 'presencial'
          ? field('Lugar', inp('wz-place', w.place, (x) => { w.place = x; }, { maxlength: 120, placeholder: 'Nombre del club y dirección' }))
          : [field('Plataforma', (() => {
            const s = h('select', { 'data-k': 'wz-platform' }, PLATFORMS.map((p) => h('option', { value: p, text: p })));
            s.value = PLATFORMS.includes(w.platform) ? w.platform : 'Otra';
            s.addEventListener('change', () => { w.platform = s.value; refreshPoster(); });
            setTimeout(() => window.chedexSelect(s));
            return s;
          })(), null, 'half'),
          field('Enlace de la sala (opcional)', inp('wz-link', w.link, (x) => { w.link = x.trim(); }, { type: 'url', maxlength: 300, placeholder: 'https://…' }), null, 'half')],
        field('Notas para los jugadores (opcional)', (() => {
          const ta = h('textarea', { rows: 3, maxlength: 1000, 'data-k': 'wz-notes', placeholder: 'Inscripción, premios, qué traer…' });
          ta.value = w.notes; ta.addEventListener('input', () => { w.notes = ta.value; refreshPoster(); });
          return ta;
        })())),
    ];
  }
  function step3(v) {
    const lock = wz.locked ? 'Ya hay rondas generadas' : '';
    const p = v.pace;
    return [
      radios('format', 'Formato', Object.entries(T.FORMATS).map(([k, [t, d]]) => [k, t, d, lock && k !== v.format]), v.format, (x) => {
        if (x !== v.format) v.options.tiebreaks = T.DEFAULT_TB[x].slice();
        v.format = x; if (x !== 'liga') v.options.twoGames = false;
      }),
      lock ? h('p', { class: 'note-info', text: 'El formato no se puede cambiar porque ya hay rondas generadas.' }) : null,
      radios('pace', 'Ritmo de juego', Object.entries(T.PACES).map(([k, x]) => [k, x.label, k === 'otro' ? 'Tú decides los minutos y el incremento.' : `${x.minutes} min + ${x.increment} s`]), p.preset, (x) => {
        p.preset = x;
        if (x !== 'otro') { p.minutes = T.PACES[x].minutes; p.increment = T.PACES[x].increment; }
        if (wz.auto) v.roundsPlan.minutesEach = est();
      }, 'pace'),
      p.preset === 'otro' ? h('div', { class: 'fields' },
        field('Minutos por jugador', inp('wz-min', p.minutes, (x) => { p.minutes = Number(x) || x; if (wz.auto) v.roundsPlan.minutesEach = est(); $('wzEst').textContent = estText(); }, { type: 'number', min: 1, max: 300, inputmode: 'numeric' }), null, 'half'),
        field('Incremento (segundos)', inp('wz-inc', p.increment, (x) => { p.increment = x === '' ? 0 : Number(x) || x; if (wz.auto) v.roundsPlan.minutesEach = est(); $('wzEst').textContent = estText(); }, { type: 'number', min: 0, max: 180, inputmode: 'numeric' }), null, 'half')) : null,
      h('p', { class: 'preview', id: 'wzEst', role: 'status', text: estText() }),
    ];
  }
  const estText = () => `Cada ronda dura unos ${est()} minutos contando 40 jugadas y un pequeño margen entre rondas.`;

  function step4(v) {
    const o = v.options;
    const presetOf = Object.keys(POINT_PRESETS).find((k) => ['win', 'draw', 'loss', 'bye'].every((x) => Number(o.points[x]) === POINT_PRESETS[k][1][x])) || 'propio';
    const tbList = h('ol', { class: 'tblist' }, [...o.tiebreaks, ...Object.keys(T.TIEBREAKS).filter((k) => !o.tiebreaks.includes(k))].map((k) => {
      const on = o.tiebreaks.includes(k), i = o.tiebreaks.indexOf(k);
      const move = (d) => { const a = o.tiebreaks; [a[i], a[i + d]] = [a[i + d], a[i]]; ui.focus = `tb-${d < 0 ? 'up' : 'down'}-${k}`; render(); };
      return h('li', { class: on ? 'on' : '' },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, 'data-k': 'tb-' + k, onchange: (e) => { o.tiebreaks = e.target.checked ? [...o.tiebreaks, k] : o.tiebreaks.filter((x) => x !== k); render(); } }),
          h('span', {}, h('b', { text: (on ? `${i + 1}. ` : '') + T.TIEBREAKS[k][0] }), h('small', { text: T.TIEBREAKS[k][1] }))),
        on ? h('span', { class: 'row tight' },
          btn('↑', () => move(-1), 'icon-btn', 'tb-up-' + k, { disabled: i === 0, 'aria-label': `Subir ${T.TIEBREAKS[k][0]}` }),
          btn('↓', () => move(1), 'icon-btn', 'tb-down-' + k, { disabled: i === o.tiebreaks.length - 1, 'aria-label': `Bajar ${T.TIEBREAKS[k][0]}` })) : null);
    }));
    const num = (k, label, val, set, attrs, hint, cls) => field(label, inp(k, val, (x) => { set(x === '' ? '' : Number(x)); }, { type: 'number', inputmode: 'numeric', ...attrs }), hint, cls || 'half');
    return [
      h('div', { class: 'fields' },
        v.format === 'suizo' ? num('wz-rounds', 'Rondas', v.roundsPlan.total, (x) => { v.roundsPlan.total = x; }, { min: 1, max: 30 }, 'Con 2 elevado a las rondas ≥ jugadores suele quedar un único ganador.') : null,
        num('wz-mins', 'Minutos por ronda', v.roundsPlan.minutesEach, (x) => { v.roundsPlan.minutesEach = x; wz.auto = false; }, { min: 5, max: 600 }, `Calculado para tu ritmo: ${est()} min. Se usa en la cuenta atrás.`),
        num('wz-cap', 'Plazas', v.capacity, (x) => { v.capacity = x; }, { min: 0, max: 1000 }, '0 = sin límite.')),
      h('p', { class: 'preview', id: 'wzEnd', role: 'status', text: endText() }),
      h('details', { class: 'more', open: wz.moreOpen || null, ontoggle: (e) => { if (wz) wz.moreOpen = e.target.open; } },
        h('summary', { text: 'Más opciones', 'data-k': 'wz-more' }),
        h('div', { class: 'more-body' },
          o.tiebreaks.length || !isKO(v) ? h('fieldset', {}, h('legend', { text: 'Desempates (en este orden)' }),
            h('p', { class: 'note-info', text: 'Si dos jugadores acaban con los mismos puntos, se mira el primero; si siguen igual, el segundo, y así sucesivamente.' }), tbList) : null,
          h('div', { class: 'fields' },
            field('Método de emparejamiento', (() => {
              const s = h('select', { 'data-k': 'wz-pairing' }, h('option', { value: 'dutch', text: 'Suizo holandés (reglas FIDE)' }));
              setTimeout(() => window.chedexSelect(s));
              return s;
            })(), 'Es el sistema oficial de la FIDE. Lo aplica el motor de emparejamientos.', 'half'),
            v.format === 'liga' ? h('div', { class: 'field half check-field' }, h('label', { class: 'check' },
              h('input', { type: 'checkbox', checked: o.twoGames, disabled: Boolean(wz.locked), 'data-k': 'wz-two', onchange: (e) => { o.twoGames = e.target.checked; } }),
              h('span', {}, h('b', { text: 'A dos partidas' }), h('small', { text: 'Ida y vuelta: cada pareja juega una vez con cada color.' })))) : null),
          h('fieldset', {}, h('legend', { text: 'Sistema de puntos' }),
            h('div', { class: 'seg', role: 'group', 'aria-label': 'Sistema de puntos' },
              [...Object.entries(POINT_PRESETS).map(([k, [label]]) => [k, label]), ['propio', 'Personalizado']].map(([k, label]) => h('button', {
                type: 'button', text: label, 'aria-pressed': String(presetOf === k), 'data-k': 'pp-' + k,
                onclick: () => { if (k !== 'propio') o.points = { ...POINT_PRESETS[k][1] }; else wz.customPoints = true; render(); },
              }))),
            presetOf === 'propio' || wz.customPoints ? h('div', { class: 'fields four' }, [['win', 'Victoria'], ['draw', 'Tablas'], ['loss', 'Derrota'], ['bye', 'Descanso']].map(([k, label]) =>
              field(label, inp('pt-' + k, o.points[k], (x) => { o.points[k] = x === '' ? '' : Number(x.replace(',', '.')); }, { inputmode: 'decimal', maxlength: 4 }), null, 'half'))) : null)),
      ),
    ];
  }

  function validateStep(i) {
    const v = wz.v, w = v.when, p = v.pace, r = v.roundsPlan;
    const intIn = (x, a, b) => Number.isInteger(Number(x)) && x !== '' && Number(x) >= a && Number(x) <= b;
    if (i === 0 && !v.name.trim()) return ['wz-name', 'Ponle un nombre al torneo.'];
    if (i === 1 && w.date && !T.isDate(w.date)) return ['wz-date', 'La fecha no es válida.'];
    if (i === 1 && w.mode === 'online' && w.link && !/^https?:\/\/\S+$/i.test(w.link)) return ['wz-link', 'El enlace debe empezar por http:// o https://.'];
    if (i === 2 && !intIn(p.minutes, 1, 300)) return ['wz-min', 'Los minutos van de 1 a 300.'];
    if (i === 2 && !intIn(p.increment, 0, 180)) return ['wz-inc', 'El incremento va de 0 a 180 segundos.'];
    if (i === 3 && v.format === 'suizo' && !intIn(r.total, 1, 30)) return ['wz-rounds', 'Las rondas van de 1 a 30.'];
    if (i === 3 && !intIn(r.minutesEach, 5, 600)) return ['wz-mins', 'Los minutos por ronda van de 5 a 600.'];
    if (i === 3 && !intIn(v.capacity, 0, 1000)) return ['wz-cap', 'Las plazas van de 0 a 1000.'];
    return null;
  }
  async function wizardNext() {
    const bad = validateStep(wz.step);
    const msg = $('wzError');
    if (bad) {
      msg.textContent = bad[1];
      const el = document.querySelector(`[data-k="${bad[0]}"]`);
      if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); }
      return;
    }
    if (wz.step < 3) { wz.step++; ui.focus = 'wz-step-title'; render(); return; }
    const v = wz.v;
    const item = wz.closed ? { name: v.name, when: v.when } : v;
    const r = await save(wz.editId ? { op: 'update', id: wz.editId, item } : { op: 'create', item }, wz.editId ? 'Datos guardados.' : null, true);
    if (!r.ok) { if (!r.canceled) msg.textContent = r.error; return; }
    const id = wz.editId || r.id, edited = Boolean(wz.editId);
    wz = null;
    go('torneo', { id, tab: edited ? ui.tab : 'jugadores', round: 0 });
    if (!edited) notify('Torneo creado. Ahora apunta a los jugadores.');
  }
  function asistente(root, actions) {
    if (!wz) wz = { step: 0, v: defaults(), editId: null, auto: true };
    setTitle(wz.editId ? 'Editar torneo' : 'Crear torneo', `Paso ${wz.step + 1} de 4 · ${STEPS[wz.step]}`);
    actions.append(btn('Cancelar', async () => {
      if (!wz.editId && wz.v.name && !(await ask({ title: '¿Salir del asistente?', text: 'Se perderá lo que has escrito.', ok: 'Salir' }))) return;
      const back = wz.editId; wz = null; back ? go('torneo', { id: back }) : go('inicio');
    }, 'btn small ghost', 'wz-cancel'));
    const steps = h('ol', { class: 'steps', 'aria-label': 'Pasos' }, STEPS.map((s, i) => h('li', { class: i === wz.step ? 'on' : i < wz.step ? 'done' : '' },
      h('button', { type: 'button', 'data-k': 'wz-s' + i, disabled: i > wz.step && !wz.editId, 'aria-current': i === wz.step ? 'step' : null, onclick: () => { if (i < wz.step || wz.editId) { wz.step = i; render(); } } },
        h('i', { text: i < wz.step ? '✓' : String(i + 1), 'aria-hidden': 'true' }), h('span', { text: s })))));
    const body = [step1, step2, step3, step4][wz.step](wz.v);
    const f = h('form', { class: 'panel wz-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); wizardNext(); } },
      steps,
      h('h2', { class: 'wz-step', tabIndex: -1, 'data-k': 'wz-step-title', text: `${wz.step + 1}. ${STEPS[wz.step]}` }),
      body,
      h('p', { class: 'form-error', id: 'wzError', role: 'alert' }),
      h('div', { class: 'row end' },
        wz.editId ? btn('Borrar torneo…', () => deleteTournament(S.data.tournaments.find((x) => x.id === wz.editId)), 'btn small ghost danger-text push-left', 'wz-del') : null,
        wz.step ? btn('Atrás', () => { wz.step--; ui.focus = 'wz-step-title'; render(); }, 'btn small ghost', 'wz-back') : null,
        h('button', { class: 'btn small', type: 'submit', 'data-k': 'wz-next', text: wz.step < 3 ? 'Siguiente' : wz.editId ? 'Guardar cambios' : 'Crear torneo' })));
    f.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); $('wzError').textContent = ''; });
    root.append(h('div', { class: 'wizard' }, f,
      h('aside', { class: 'wz-preview', 'aria-label': 'Vista previa del cartel' }, h('p', { class: 'eyebrow' }, h('i'), h('span', { text: 'Cartel en vivo' })),
        h('div', { id: 'posterBox' }, poster()), h('p', { class: 'sub', text: 'Así quedará el cartel en PDF. Lo descargas desde la pestaña Exportar.' }))));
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
    if (r.ok) { wz = null; go('inicio'); }
  }
  function torneo(root, actions) {
    const t = cur(), v = vw(t), closed = t.status === 'terminado';
    setTitle(t.name, `${STATUS[t.status]} · ${T.FORMATS[t.format][0]} · ${whenText(t)}`);
    actions.append(...[
      btn('Editar datos', () => editWizard(t), 'btn small ghost', 'act-edit'),
      btn('Borrar', () => deleteTournament(t), 'btn small ghost danger-text', 'act-del'),
      closed ? btn('Reabrir', () => save({ op: 'reopen', id: t.id }, 'Torneo reabierto.'), 'btn small ghost', 'act-reopen')
        : btn('Generar ronda', () => generate(t), 'btn small', 'act-gen', { disabled: t.format === 'suizo' && t.rounds.length >= t.roundsPlan.total ? true : null }),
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

  async function generate(t) {
    const r = await call(api.save({ op: 'generateRound', id: t.id }), null, true);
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

  // ----- Rondas -----
  function rondas(t, v) {
    const closed = t.status === 'terminado';
    if (!t.rounds.length) {
      const n = t.players.filter((p) => p.active).length;
      return [empty(n < 2 ? 'Apunta al menos a dos jugadores en la pestaña Jugadores para generar la primera ronda.' : `Hay ${n} jugadores listos. Cuando estén todos, genera la primera ronda.`,
        n >= 2 && !closed ? btn('Generar ronda 1', () => generate(t), 'btn small', 'gen-first') : null)];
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
          btn('Hoja de mesas (PDF)', () => pdf(t, 'mesas', n), 'btn small ghost', 'r-pdf'),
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
          t.format === 'suizo' && n >= t.roundsPlan.total ? btn('Cerrar torneo y ver el podio', () => closeT(t), 'btn small', 'r-close') : btn(`Generar ronda ${n + 1}`, () => generate(t), 'btn small', 'r-next')) : null),
    ];
  }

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
          h('div', { class: 'row tight' }, btn('PDF', () => pdf(t, 'clasificacion'), 'mini-btn', 'c-pdf', { 'aria-label': 'Clasificación en PDF' }), btn('CSV', () => csv(t), 'mini-btn', 'c-csv', { 'aria-label': 'Clasificación en CSV' }))),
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

  // ----- Proyección -----
  const timerLeft = (P, t) => (P.timer.running ? Math.max(0, P.timer.endsAt - Date.now()) : P.timer.left || (ui.timerMin || t.roundsPlan.minutesEach) * 60e3);
  const clock = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function proyeccion(t) {
    const P = S.projection, mine = P.id === t.id && P.open;
    const set = (o, msg) => call(api.projection.set(o), msg);
    const seg = (label, key, opts, value, onpick) => h('div', { class: 'inline block' }, h('span', { class: 'flabel', text: label }),
      h('div', { class: 'seg', role: 'group', 'aria-label': label }, opts.map(([k, txt]) => h('button', { type: 'button', text: txt, 'aria-pressed': String(value === k), 'data-k': `${key}-${k}`, onclick: () => onpick(k) }))));
    const minutes = h('input', { id: 'tm-min', 'data-k': 'tm-min', type: 'number', min: 1, max: 600, inputmode: 'numeric', value: ui.timerMin || t.roundsPlan.minutesEach, disabled: P.timer.running || P.timer.left > 0, oninput: (e) => { ui.timerMin = Number(e.target.value) || 0; } });
    return [
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h2', { text: 'Pantalla para la sala' }), h('span', { class: 'pill ' + (mine ? 'st-ok' : 'st-borrador'), text: mine ? 'Ventana abierta' : P.open ? 'Mostrando otro torneo' : 'Ventana cerrada' })),
        h('p', { class: 'note-info', text: 'Abre una ventana aparte para la tele o el proyector: muestra la ronda en juego, la clasificación, la cuenta atrás y el podio al terminar. Se actualiza sola cada vez que anotas algo aquí. En esa ventana, F pone pantalla completa y Esc la quita.' }),
        h('div', { class: 'row' }, btn(mine ? 'Traer la ventana al frente' : 'Abrir proyección', () => call(api.projection.open(t.id)), 'btn small', 'pj-open'))),
      h('section', { class: 'panel' }, h('h2', { text: 'Qué se ve' }),
        h('div', { class: 'row' },
          seg('Contenido', 'pm', [['auto', 'Automático'], ['ronda', 'Ronda'], ['clasificacion', 'Clasificación'], ['podio', 'Podio']], P.mode, (k) => set({ mode: k })),
          seg('Tema', 'pt', [['oscuro', 'Oscuro'], ['claro', 'Claro']], P.theme, (k) => set({ theme: k }))),
        h('p', { class: 'note-info', text: 'Automático alterna la ronda y la clasificación cada 20 segundos y pasa al podio cuando cierras el torneo.' })),
      h('section', { class: 'panel' }, h('h2', { text: 'Cuenta atrás de la ronda' }),
        h('div', { class: 'timer-row' },
          h('b', { class: 'timer', 'data-timer': '1', 'aria-live': 'off', text: P.id === t.id ? clock(timerLeft(P, t)) : clock((ui.timerMin || t.roundsPlan.minutesEach) * 60e3) }),
          h('div', { class: 'field small' }, h('label', { for: 'tm-min', text: 'Minutos' }), minutes),
          h('div', { class: 'row' },
            P.timer.running ? btn('Pausar', () => set({ timer: 'pause' }), 'btn small', 'tm-pause')
              : btn(P.timer.left ? 'Seguir' : 'Empezar', async () => { if (P.id !== t.id || !P.open) await call(api.projection.open(t.id)); set({ timer: 'start', minutes: Number(minutes.value) }); }, 'btn small', 'tm-start'),
            btn('Reiniciar', () => set({ timer: 'reset' }), 'btn small ghost', 'tm-reset'))),
        h('p', { class: 'note-info', text: 'La cuenta atrás se ve en la proyección. Por defecto usa los minutos por ronda del torneo.' })),
    ];
  }
  setInterval(() => {
    const el = document.querySelector('[data-timer]'), t = cur();
    if (el && t && S.projection.id === t.id && S.projection.timer.running) el.textContent = clock(timerLeft(S.projection, t));
  }, 500);

  // ----- Exportar y copias -----
  async function pdf(t, kind, round) {
    const r = await call(api.pdf({ kind, id: t.id, round, open: ui.open }), null);
    if (r.ok) notify(`PDF guardado: ${r.file.split(/[\\/]/).pop()}`);
  }
  async function csv(t) {
    const r = await call(api.csv({ id: t.id }), null);
    if (r.ok) notify(`Clasificación guardada: ${r.file.split(/[\\/]/).pop()}`);
  }
  function exportar(t) {
    const doc = (title, desc, k, onclick, disabled) => h('div', { class: 'doc' }, h('b', { text: title }), h('small', { text: desc }), btn('Guardar', onclick, 'mini-btn', k, { disabled: disabled || null, 'aria-label': `Guardar ${title.toLowerCase()}` }));
    const rn = ui.docRound > 0 && ui.docRound <= t.rounds.length ? ui.docRound : t.rounds.length;
    return [
      h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: 'Documentos' }),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: ui.open, 'data-k': 'x-open', onchange: (e) => { ui.open = e.target.checked; } }), h('span', { text: 'Abrir el PDF al terminar' }))),
        h('div', { class: 'docs' },
          doc('Cartel', 'Para colgar en el club o compartir: nombre, fecha, lugar, formato y ritmo.', 'x-cartel', () => pdf(t, 'cartel')),
          h('div', { class: 'doc' }, h('b', { text: 'Hoja de mesas' }), h('small', { text: 'Emparejamientos de una ronda para imprimir y anotar.' }),
            h('div', { class: 'row tight' },
              t.rounds.length ? h('div', { class: 'seg small', role: 'group', 'aria-label': 'Ronda de la hoja' }, t.rounds.map((x) => h('button', { type: 'button', text: `R${x.n}`, 'aria-label': `Ronda ${x.n}`, 'aria-pressed': String(x.n === rn), 'data-k': 'xr-' + x.n, onclick: () => { ui.docRound = x.n; render(); } }))) : null,
              btn('Guardar', () => pdf(t, 'mesas', rn), 'mini-btn', 'x-mesas', { disabled: !t.rounds.length || null, 'aria-label': 'Guardar hoja de mesas' }))),
          doc('Clasificación', 'Puntos y desempates en el orden elegido.', 'x-clas', () => pdf(t, 'clasificacion'), !t.players.length),
          doc('Acta', 'Datos del torneo, clasificación y todos los resultados ronda a ronda, con espacio para firmas.', 'x-acta', () => pdf(t, 'acta'), !t.players.length),
          doc('Clasificación en CSV', 'Para abrirla en una hoja de cálculo.', 'x-csv', () => csv(t), !t.players.length))),
      backupPanel(),
      h('section', { class: 'panel danger-zone' }, h('h2', { text: 'Borrar torneo' }),
        h('p', { class: 'note-info', text: 'Borra el torneo con sus jugadores y resultados. Antes de borrarlo puedes exportar una copia de seguridad.' }),
        h('div', { class: 'row' }, btn('Borrar torneo…', () => deleteTournament(t), 'btn small danger', 'x-del'))),
    ];
  }
  function backupPanel() {
    const list = h('div', { class: 'backups' }, h('p', { class: 'sub', text: 'Cargando copias…' }));
    async function load() {
      const r = await call(api.backup.list(), null, true);
      if (!r.ok) { list.replaceChildren(h('p', { class: 'form-error', text: r.error })); return; }
      if (!r.backups.length) { list.replaceChildren(h('p', { class: 'sub', text: 'Aún no hay copias automáticas. Se crea una con el primer cambio de cada día (se guardan las 7 últimas de cada tipo).' })); return; }
      list.replaceChildren(h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Copia' }), h('th', { text: 'Tipo' }), h('th', { class: 'num', text: 'Tamaño' }), h('th', { class: 'acts', text: '' }))),
        h('tbody', {}, r.backups.map((b) => h('tr', {},
          h('td', { text: fmt.stamp(b.date) }), h('td', { class: 'muted', text: b.kind === 'diaria' ? 'Diaria' : 'Antes de importar o restablecer' }), h('td', { class: 'num', text: fmt.size(b.size) }),
          h('td', { class: 'acts' }, btn('Restablecer', async () => {
            if (!(await ask({ title: '¿Restablecer esta copia?', text: 'Sustituye todos los torneos actuales por los de la copia. Antes se guarda una copia del estado actual.', ok: 'Restablecer', danger: false }))) return;
            const x = await call(api.backup.restore(b.name), 'Copia restablecida.');
            if (x.ok) load();
          }, 'mini-btn', 'bk-' + b.name, { 'aria-label': `Restablecer la copia del ${fmt.stamp(b.date)}` }),
          btn('Borrar', async () => {
            if (!(await ask({ title: '¿Borrar esta copia?', text: 'Se elimina solo esta copia automática. Tus torneos actuales no cambian.' }))) return;
            const x = await call(api.backup.delete(b.name), 'Copia borrada.');
            if (x.ok) load();
          }, 'mini-btn ghost danger-text', 'bkd-' + b.name, { 'aria-label': `Borrar la copia del ${fmt.stamp(b.date)}` }))))))));
    }
    setTimeout(load);
    return h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: 'Copia de seguridad' }), btn('Actualizar', load, 'mini-btn ghost', 'bk-ref')),
      h('p', { class: 'warnbox', role: 'note' }, h('b', { text: 'La copia no está cifrada ' }), 'y puede contener nombres de menores. Guárdala en un lugar seguro y no la compartas. Incluye todos los torneos.'),
      h('div', { class: 'row' },
        btn('Exportar copia', async () => { const r = await call(api.backup.export(), null); if (r.ok) notify(`Copia guardada: ${r.file.split(/[\\/]/).pop()}`); }, 'btn small', 'bk-exp'),
        btn('Importar copia…', async () => {
          if (!(await ask({ title: '¿Importar una copia?', text: 'Elegirás un archivo de copia de Torneos. Sustituirá a todos los torneos actuales; antes se guarda una copia del estado actual.', ok: 'Elegir archivo', danger: false }))) return;
          const r = await call(api.backup.import(), 'Copia importada.');
          if (r.ok) load();
        }, 'btn small ghost', 'bk-imp')),
      h('h3', { class: 'group-title', text: 'Copias automáticas' }), list);
  }

  const TABVIEWS = { jugadores, rondas, clasificacion, cuadro, proyeccion, exportar };
  const VIEWS = { inicio, asistente, torneo };

  // ---------- Arranque ----------
  document.querySelectorAll('#nav > button').forEach((b) => { const t = b.querySelector('span').textContent; b.title = t; b.setAttribute('aria-label', t); });
  $('nav').addEventListener('click', (e) => {
    const b = e.target.closest('#nav > button[data-view]');
    if (!b) return;
    if (b.dataset.view === 'asistente') newWizard(); else go(b.dataset.view);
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
  start();
})();

// Torneos: asistente de creación (y edición) de torneos. Cuelga del contexto común window.TorneosApp (app.js).
(function () {
  const A = window.TorneosApp;
  const { T, h, fmt, notify, ask, $, ui, btn, isKO, paceText, save, go, render, setTitle, deleteTournament } = A;
  let wz = null; // asistente: { step, v, editId }

  const STEPS = ['Nombre', 'Cuándo y dónde', 'Cómo jugáis', 'Cuánto dura'];
  const PLATFORMS = ['Lichess', 'Chess.com', 'Otra'];
  const POINT_PRESETS = { clasico: ['1 · ½ · 0', { win: 1, draw: 0.5, loss: 0, bye: 1 }], futbol: ['3 · 1 · 0', { win: 3, draw: 1, loss: 0, bye: 3 }] };

  function defaults() {
    return {
      name: '', when: { date: A.S.today, time: '17:00', mode: 'presencial', place: '', platform: 'Lichess', link: '', notes: '' },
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
        wz.editId ? btn('Borrar torneo…', () => deleteTournament(A.S.data.tournaments.find((x) => x.id === wz.editId)), 'btn small ghost danger-text push-left', 'wz-del') : null,
        wz.step ? btn('Atrás', () => { wz.step--; ui.focus = 'wz-step-title'; render(); }, 'btn small ghost', 'wz-back') : null,
        h('button', { class: 'btn small', type: 'submit', 'data-k': 'wz-next', text: wz.step < 3 ? 'Siguiente' : wz.editId ? 'Guardar cambios' : 'Crear torneo' })));
    f.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); $('wzError').textContent = ''; });
    root.append(h('div', { class: 'wizard' }, f,
      h('aside', { class: 'wz-preview', 'aria-label': 'Vista previa del cartel' }, h('p', { class: 'eyebrow' }, h('i'), h('span', { text: 'Cartel en vivo' })),
        h('div', { id: 'posterBox' }, poster()), h('p', { class: 'sub', text: 'Así quedará el cartel en PDF. Lo descargas desde la pestaña Exportar.' }))));
  }

  A.newWizard = newWizard;
  A.editWizard = editWizard;
  A.clearWizard = () => { wz = null; };
  A.VIEWS.asistente = asistente;
})();

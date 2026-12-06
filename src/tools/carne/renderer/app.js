// Carnet: interfaz. Textos como texto (ChedexUI.h); solo las imágenes SVG del banco propio (questions-extra.js) usan innerHTML.
/* global TOPICS, LESSONS, QS */
(function () {
  const { h, notify, ask, viewIn } = window.ChedexUI;
  const L = window.CarneLogic;
  const $ = (id) => document.getElementById(id);
  const KEY = 'carneV3';

  const load = () => { try { return L.norm(JSON.parse(localStorage.getItem(KEY))); } catch { return null; } };
  const S = { screen: 'ruta', data: load() || L.emptyData(), quiz: null, res: null, lt: 0, lc: 0, cat: 'todas', open: null };
  const save = (data) => {
    S.data = data;
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { notify('No se pudo guardar el progreso en este equipo.', 'error'); }
  };
  const clone = () => JSON.parse(JSON.stringify(S.data));
  const set = (o, focus) => { Object.assign(S, o); render(focus); };
  const go = (screen) => set({ screen });
  const say = (t) => { $('live').textContent = t; };

  // ---------- Acciones ----------
  function begin(kind, t, ids, count, title) {
    const qs = L.pickQuestions(QS, ids, count);
    set({ screen: 'quiz', quiz: { kind, t, title, qs, i: 0, ans: qs.map(() => null), start: Date.now(), confirm: false } });
  }
  function finish(timeout) {
    const z = S.quiz, nd = clone();
    const r = z.kind === 'sim' ? L.evalSim(z.qs, z.ans, timeout) : { score: L.score(z.qs, z.ans), total: z.qs.length };
    if (z.kind === 'topic') { r.pass = r.score >= L.TH; nd.best[z.t] = Math.max(nd.best[z.t] || 0, r.score); }
    else if (z.kind === 'sim') {
      // el simulacro no corrige al momento: se registran todas al entregar (sin contestar = fallo)
      z.qs.forEach((q, i) => L.record(nd, q.id, q.t, z.ans[i] === q.a));
      nd.sims.push({ s: r.score, p: r.pass }); nd.sims = nd.sims.slice(-10);
    } else r.pass = r.score === r.total;
    save(nd);
    set({ screen: 'result', quiz: null, res: { kind: z.kind, t: z.t, timeout, qs: z.qs, ans: z.ans, ...r } });
  }
  const startTopic = (t) => begin('topic', t, L.topicIds(QS, t), 10, TOPICS[t].name);
  const startSim = () => begin('sim', null, QS.map((_, i) => i), L.SIM_N, 'Simulacro');
  const startRepaso = () => { const ids = L.dueIds(S.data, QS.length); ids.length ? begin('repaso', null, ids, 20, 'Repaso') : go('repaso'); };
  const CATS = { peligro: 'Peligro', prohibicion: 'Prohibición', obligacion: 'Obligación', indicacion: 'Indicación', prioridad: 'Prioridad' };
  // Adivina la señal: preguntas generadas al vuelo con distractores de la misma categoría; no se guardan en el progreso.
  function startSigns() {
    const pool = L.shuffle(SIGNS), n = Math.min(10, pool.length);
    const qs = pool.slice(0, n).map((s, i) => {
      const bad = L.shuffle(SIGNS.filter((x) => x.c === s.c && x.name !== s.name)).slice(0, 2);
      const o = L.shuffle([s.name, ...bad.map((x) => x.name)]);
      return { id: i, t: -1, q: '¿Qué señal es esta?', img: s.svg, o, a: o.indexOf(s.name), e: `${s.name}: ${s.m}` };
    });
    set({ screen: 'quiz', quiz: { kind: 'senales', t: null, title: 'Adivina la señal', qs, i: 0, ans: qs.map(() => null), start: Date.now(), confirm: false } });
  }
  const startFallos = () => { const ids = S.data.wrong.filter((id) => QS[id]); if (ids.length) begin('repaso', null, ids, 20, 'Mis fallos'); };
  const lesson = (t) => set({ screen: 'lesson', lt: t, lc: 0 });

  function pick(k) {
    const z = S.quiz, q = z.qs[z.i], ans = z.ans.slice();
    if (z.kind !== 'sim') {
      if (ans[z.i] !== null) return;
      if (z.kind !== 'senales') { const nd = clone(); L.record(nd, q.id, q.t, k === q.a); save(nd); }
      say((k === q.a ? 'Correcto. ' : 'Incorrecto. ') + q.e);
    }
    ans[z.i] = k;
    set({ quiz: { ...z, ans, confirm: false } }, z.kind === 'sim' ? `[data-opt="${k}"]` : null);
  }
  const next = () => { const z = S.quiz; z.i + 1 < z.qs.length ? set({ quiz: { ...z, i: z.i + 1, confirm: false } }) : finish(false); };
  // Salir de un simulacro empezado descarta el intento: se confirma para no perder 30 minutos por un clic.
  async function leave(screen) {
    const z = S.screen === 'quiz' && S.quiz.kind === 'sim' ? S.quiz : null;
    if (z && z.ans.some((x) => x !== null) && !(await ask({ title: '¿Salir del simulacro?', text: 'Se perderán las respuestas de este intento.', ok: 'Salir' }))) return;
    if (S.quiz === z || !z) go(screen); // si el tiempo se agotó mientras tanto, el resultado ya está en pantalla
  }
  const prev = () => { const z = S.quiz; if (z.i) set({ quiz: { ...z, i: z.i - 1, confirm: false } }); };

  function exportData() {
    // data: y no blob: (la sesión de la herramienta solo deja pasar file:, data: y devtools:)
    const a = h('a', { href: 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(S.data, null, 1)),
      download: 'carnet-progreso-' + new Date().toISOString().slice(0, 10) + '.json' });
    document.body.append(a); a.click(); a.remove();
  }
  $('imp').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    let d = null;
    try { d = L.norm(JSON.parse(await f.text())); } catch { /* d = null */ }
    if (!d) return notify('El archivo no es un progreso válido de Carnet.', 'error');
    if (await ask({ title: '¿Sustituir tu progreso?', text: 'Se cambiará tu progreso actual por el del archivo. No se puede deshacer.', ok: 'Sustituir' })) {
      save(d); render(); notify('Progreso importado.');
    }
  });
  async function reset() {
    if (await ask({ title: '¿Borrar tu progreso?', text: 'Se borrarán temas, simulacros, fallos y racha de este equipo. No se puede deshacer.', ok: 'Borrar todo' })) {
      save(L.emptyData()); render(); notify('Progreso borrado.');
    }
  }

  // ---------- Simulacro: reloj ----------
  const timerText = () => { const rem = Math.max(0, L.LIM - (Date.now() - S.quiz.start)); return Math.floor(rem / 60000) + ':' + String(Math.floor(rem / 1000) % 60).padStart(2, '0'); };
  setInterval(() => {
    if (S.screen !== 'quiz' || S.quiz.kind !== 'sim') return;
    if (Date.now() - S.quiz.start >= L.LIM) finish(true);
    else { const t = $('timer'); if (t) t.textContent = timerText(); }
  }, 1000);

  // ---------- Vistas ----------
  const days = (n) => n + (n === 1 ? ' día seguido' : ' días seguidos');
  const btn = (cls, text, onclick, extra) => h('button', { type: 'button', class: cls, text, onclick, ...extra });
  const bar = (frac, cls = '') => h('div', { class: 'bar ' + cls }, h('b', { style: `width:${Math.round(frac * 100)}%` }));

  function ruta() {
    const d = S.data, done = TOPICS.filter((t) => L.mastered(d, t.id)).length, nextT = TOPICS.find((t) => !L.mastered(d, t.id));
    const streak = L.streakNow(d), due = L.dueIds(d, QS.length).length;
    const hero = nextT
      ? { title: (done === 0 ? 'Empieza: ' : '') + (nextT.id + 1) + '. ' + nextT.name, desc: 'Lee 4-5 tarjetas cortas y haz un test de 10 preguntas. Unos 5 minutos.', btn: 'Empezar tema', act: () => lesson(nextT.id) }
      : { title: '¡Listo para el simulacro!', desc: 'Has dominado los ' + TOPICS.length + ' temas. Haz simulacros hasta aprobar 3 seguidos.', btn: 'Hacer simulacro', act: startSim };
    return [
      h('section', { class: 'panel hero' }, h('h3', { text: 'Tu siguiente paso' }), h('h2', { text: hero.title }), h('p', { class: 'sub', text: hero.desc }),
        h('div', { class: 'row' }, btn('btn small', hero.btn, hero.act, { 'data-focus': true }),
          streak ? h('span', { class: 'pill streak', text: 'Racha: ' + days(streak) }) : null,
          due ? btn('mini-btn on', due + ' para repasar hoy', () => go('repaso')) : null)),
      h('div', { class: 'panel-head' }, h('h2', { text: 'Los ' + TOPICS.length + ' temas' }), h('span', { class: 'sub', text: done + ' de ' + TOPICS.length + ' dominados' })),
      h('div', { class: 'topics' }, TOPICS.map((t) => {
        const b = d.best[t.id], m = L.mastered(d, t.id);
        return h('button', { type: 'button', class: 'topic' + (m ? ' done' : ''), onclick: () => lesson(t.id) },
          h('span', { class: 'dot', text: m ? '✓' : String(t.id + 1), 'aria-hidden': 'true' }),
          h('span', { class: 'tname' }, h('b', { text: t.name }), h('small', { text: b === undefined ? 'Nuevo' : (m ? 'Dominado · ' : 'Mejor: ') + b + '/10' })),
          h('span', { class: 'chev', text: '›', 'aria-hidden': 'true' }));
      })),
    ];
  }

  function lessonView() {
    const cards = LESSONS[S.lt].cards, c = cards[S.lc], last = S.lc === cards.length - 1;
    return [
      h('div', { class: 'row' }, btn('mini-btn ghost', '‹ Ruta', () => go('ruta')), h('span', { class: 'sub push-left', text: `Tarjeta ${S.lc + 1} de ${cards.length}` })),
      h('div', { class: 'steps', 'aria-hidden': 'true' }, cards.map((_, k) => h('i', { class: k <= S.lc ? 'on' : '' }))),
      h('section', { class: 'panel lesson' }, h('h2', { text: c.h }), h('p', { text: c.x })),
      h('div', { class: 'row' },
        S.lc > 0 ? btn('btn small ghost', 'Anterior', () => set({ lc: S.lc - 1 })) : null,
        btn('btn small', last ? 'Empezar test del tema' : 'Siguiente', () => (last ? startTopic(S.lt) : set({ lc: S.lc + 1 })), { 'data-focus': true })),
    ];
  }

  function quizView() {
    const z = S.quiz, q = z.qs[z.i], sim = z.kind === 'sim', a = z.ans[z.i], answered = !sim && a !== null, ok = answered && a === q.a;
    const filled = z.ans.filter((x) => x !== null).length, left = z.qs.length - filled, more = z.i + 1 < z.qs.length;
    const img = q.img ? h('div', { class: 'qimg', role: 'img', 'aria-label': 'Imagen de la pregunta' }) : null;
    if (img) img.innerHTML = q.img; // SVG propio del banco de preguntas, no datos del usuario
    const opts = q.o.map((text, k) => {
      let cls = '', mark = 'ABC'[k];
      if (answered && k === q.a) { cls = ' ok'; mark = '✓'; } else if (answered && k === a) { cls = ' ko'; mark = '✕'; } else if (sim && k === a) cls = ' sel';
      const focus = sim ? (a === null ? k === 0 : k === a) : !answered && k === 0;
      return h('button', { type: 'button', class: 'opt' + cls, 'data-opt': k, 'aria-pressed': String(k === a), disabled: answered, 'data-focus': focus || null, onclick: () => pick(k) },
        h('span', { class: 'mk', text: mark, 'aria-hidden': 'true' }), h('span', { text }));
    });
    return [
      h('div', { class: 'row qhead' }, btn('mini-btn ghost', '✕ Salir', () => leave(z.kind === 'topic' ? 'ruta' : z.kind)),
        h('b', { text: `${z.i + 1} / ${z.qs.length}` }), h('span', { id: 'timer', class: 'timer', text: sim ? timerText() : '' })),
      bar(filled / z.qs.length),
      h('section', { class: 'panel quiz' }, img, h('h2', { class: 'qh', text: q.q }), h('div', { class: 'opts' }, opts),
        answered ? h('div', { class: 'fb ' + (ok ? 'ok' : 'ko') }, h('b', { text: ok ? '¡Correcto!' : 'Incorrecto' }), h('p', { text: q.e })) : null),
      answered ? h('div', { class: 'row' }, btn('btn small', more ? 'Siguiente' : 'Ver resultado', next, { 'data-focus': true })) : null,
      sim ? h('div', { class: 'row' }, btn('btn small ghost', 'Anterior', prev, { disabled: !z.i }), btn('btn small ghost', 'Siguiente', next, { disabled: !more }),
        z.confirm ? null : btn('btn small push-left', 'Entregar examen', () => set({ quiz: { ...z, confirm: true } }, '[data-submit]'))) : null,
      sim && z.confirm ? h('div', { class: 'fb' },
        h('b', { text: (left ? `Te quedan ${left} sin contestar (cuentan como fallo).` : 'Has contestado todas.') + ' ¿Entregar el examen?' }),
        h('div', { class: 'row' }, btn('btn small', 'Sí, entregar', () => finish(false), { 'data-submit': true }),
          btn('btn small ghost', 'Seguir respondiendo', () => set({ quiz: { ...z, confirm: false } })))) : null,
    ];
  }

  function resultView() {
    const r = S.res, nx = r.kind === 'topic' && r.t + 1 < TOPICS.length;
    const msg = r.kind === 'sim' ? (r.timeout ? 'Se acabó el tiempo.' : r.pass ? 'Con este nivel aprobarías el teórico.' : 'Más de 3 fallos. Repasa tus fallos y vuelve a intentarlo.')
      : r.kind === 'topic' ? (r.pass ? 'Tema dominado. Pasa al siguiente.' : `Necesitas ${L.TH} aciertos. Relee la lección y repite.`)
        : (r.pass ? 'Sin fallos. Volverán cuando toque repasarlas.' : 'Las falladas vuelven a la caja 1 y se repasan hoy otra vez.');
    const word = r.kind === 'topic' ? (r.pass ? 'Dominado' : 'Sigue practicando') : r.kind === 'sim' ? (r.pass ? 'Aprobado' : 'Suspenso') : (r.pass ? 'Perfecto' : 'Sigue repasando');
    const primary = () => (r.kind === 'senales' ? startSigns() : r.kind === 'topic' ? (r.pass && nx ? lesson(r.t + 1) : startTopic(r.t)) : r.kind === 'sim' ? startSim() : startRepaso());
    const secondary = () => (r.kind === 'senales' ? go('senales') : r.kind === 'topic' ? (r.pass ? go('ruta') : lesson(r.t)) : r.kind === 'sim' ? go('repaso') : go('ruta'));
    return [
      h('section', { class: 'panel result' }, h('span', { class: 'pill badge ' + (r.pass ? 'ok' : 'ko'), text: word }),
        h('b', { class: 'score', text: `${r.score}/${r.total}` }), h('p', { class: 'sub', text: msg }),
        h('div', { class: 'row' }, btn('btn small', r.kind === 'topic' && r.pass && nx ? 'Siguiente tema' : 'Repetir', primary, { 'data-focus': true }),
          btn('btn small ghost', r.kind === 'topic' ? (r.pass ? 'Volver a la ruta' : 'Releer la lección') : r.kind === 'sim' ? 'Ir al repaso' : 'Volver', secondary))),
      r.kind === 'sim' ? h('section', { class: 'panel' }, h('h2', { text: `Revisión de las ${r.total} preguntas` }),
        r.qs.map((q, i) => {
          const a = r.ans[i], ok = a === q.a;
          return h('details', { class: 'rev ' + (ok ? 'ok' : 'ko') },
            h('summary', null, h('span', { class: 'mk', text: ok ? '✓' : '✕', 'aria-hidden': 'true' }), h('span', { class: 'sr', text: ok ? 'Acierto: ' : 'Fallo: ' }), h('span', { text: `${i + 1}. ${q.q}` })),
            h('p', null, 'Tu respuesta: ', h('b', { text: a === null ? 'sin contestar' : q.o[a] })),
            ok ? null : h('p', null, 'Correcta: ', h('b', { text: q.o[q.a] })), h('p', { class: 'sub', text: q.e }));
        })) : null,
    ];
  }

  function simView() {
    const sims = S.data.sims, last = sims[sims.length - 1];
    return [h('section', { class: 'panel' }, h('h2', { text: 'Igual que el examen real' }),
      h('ul', { class: 'list' }, ['30 preguntas de todos los temas', '30 minutos', 'Aprobado con 3 fallos como máximo', 'Sin corrección hasta entregar: puedes volver atrás y cambiar respuestas'].map((t) => h('li', { text: t }))),
      h('p', { class: 'sub', text: sims.length ? `Último resultado: ${last.s}/30 · ${last.p ? 'aprobado' : 'suspenso'}` : 'Aún no has hecho ninguno.' }),
      h('div', { class: 'row' }, btn('btn small', 'Empezar simulacro', startSim, { 'data-focus': true })))];
  }

  function repasoView() {
    const d = S.data, due = L.dueIds(d, QS.length).length, wc = d.wrong.filter((id) => QS[id]).length;
    return [
      h('div', { class: 'stats' },
        h('div', { class: 'stat accent' }, h('span', { class: 'stat-label', text: 'Para repasar hoy' }), h('b', { text: String(due) })),
        h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Fallos pendientes' }), h('b', { text: String(wc) }))),
      h('section', { class: 'panel' },
        h('p', { class: 'note-info', text: due ? 'Cada acierto sube la pregunta de caja y la aleja (1, 3, 7 y 14 días); un fallo la devuelve al principio.' : 'Nada pendiente para hoy. Las preguntas que falles aparecerán aquí.' }),
        h('div', { class: 'row' }, due ? btn('btn small', 'Repasar ahora' + (due > 20 ? ' (20)' : ''), startRepaso, { 'data-focus': true }) : null,
          wc ? btn('btn small ghost', 'Practicar mis fallos' + (wc > 20 ? ' (20)' : ''), startFallos, due ? {} : { 'data-focus': true }) : null)),
    ];
  }

  function senalesView() {
    const list = S.cat === 'todas' ? SIGNS : SIGNS.filter((x) => x.c === S.cat);
    return [
      h('section', { class: 'panel' }, h('p', { class: 'note-info', text: 'Toca una señal para ver qué significa. Después ponte a prueba.' }),
        h('div', { class: 'row' }, ['todas', ...Object.keys(CATS)].map((c) => btn('mini-btn' + (S.cat === c ? ' on' : ''), c === 'todas' ? 'Todas' : CATS[c], () => set({ cat: c, open: null }), { 'aria-pressed': String(S.cat === c) })),
          btn('btn small push-left', 'Adivina la señal', startSigns, { 'data-focus': true }))),
      h('div', { class: 'signs' }, list.map((x) => {
        const img = h('div', { class: 'simg', 'aria-hidden': 'true' }); img.innerHTML = x.svg; // SVG propio del catálogo
        const on = S.open === x.name;
        return h('button', { type: 'button', class: 'sign' + (on ? ' open' : ''), 'aria-expanded': String(on), onclick: () => set({ open: on ? null : x.name }) },
          img, h('b', { text: x.name }), h('small', { text: CATS[x.c] + (x.code ? ' · ' + x.code : '') }), on ? h('p', { text: x.m }) : null);
      })),
    ];
  }

  function progView() {
    const d = S.data, sims = d.sims, last = sims[sims.length - 1], streak = L.streakNow(d);
    const weak = TOPICS.filter((t) => L.pct(d, t.id) !== null && L.pct(d, t.id) < 100).sort((x, y) => L.pct(d, x.id) - L.pct(d, y.id)).slice(0, 2);
    return [
      h('div', { class: 'stats' },
        h('div', { class: 'stat accent' }, h('span', { class: 'stat-label', text: 'Simulacros aprobados' }), h('b', { text: `${sims.filter((x) => x.p).length} de ${sims.length}` }),
          h('small', { text: sims.length ? `Último: ${last.s}/30` : 'Todavía sin simulacros' })),
        h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Racha' }), h('b', { text: String(streak) }), h('small', { text: streak ? days(streak) : 'Practica hoy para empezarla' })),
        h('div', { class: 'stat' }, h('span', { class: 'stat-label', text: 'Temas dominados' }), h('b', { text: TOPICS.filter((t) => L.mastered(d, t.id)).length + ' de ' + TOPICS.length }))),
      weak.length ? h('section', { class: 'panel hero' }, h('h3', { text: 'Refuerza esto' }),
        weak.map((t) => h('div', { class: 'panel-head' }, h('span', { text: `${t.name} · ${L.pct(d, t.id)}%` }), btn('mini-btn', 'Ir a la lección', () => lesson(t.id))))) : null,
      h('section', { class: 'panel' }, h('h2', { text: 'Por temas' }), TOPICS.map((t) => {
        const b = d.best[t.id] || 0, p = L.pct(d, t.id), v = d.st[t.id];
        return h('div', { class: 'meter-row' }, h('div', { class: 'panel-head' }, h('span', { text: t.name }),
          h('span', { class: 'sub', text: `${b}/10 · ` + (p === null ? 'sin intentos' : `${p}% (${v[0]}/${v[1]})`) })), bar(b / 10, b >= L.TH ? 'ok' : ''));
      })),
      h('section', { class: 'panel' }, h('h2', { text: 'Copia de seguridad' }),
        h('p', { class: 'note-info', text: 'Tu progreso se guarda solo en este equipo. Exporta un archivo para llevarlo a otro ordenador o guardarlo aparte.' }),
        h('div', { class: 'row' }, btn('btn small ghost', 'Exportar', exportData), btn('btn small ghost', 'Importar', () => $('imp').click()),
          btn('btn small ghost danger-text push-left', 'Borrar mi progreso', reset))),
      h('p', { class: 'note-info', text: 'App de práctica independiente, sin relación con la DGT. Preguntas originales y orientativas: consulta siempre la normativa vigente en dgt.es.' }),
    ];
  }

  // ---------- Pintado ----------
  const VIEWS = { ruta, lesson: lessonView, quiz: quizView, result: resultView, sim: simView, repaso: repasoView, senales: senalesView, prog: progView };
  let lastKey = '';
  function render(focus) {
    const s = S, z = s.quiz, r = s.res;
    const nav = { quiz: z ? (z.kind === 'topic' ? 'ruta' : z.kind) : '', result: r ? (r.kind === 'topic' ? 'ruta' : r.kind) : '', lesson: 'ruta' }[s.screen] || s.screen;
    const titles = { ruta: 'Tu ruta al carnet B', lesson: TOPICS[s.lt].name, quiz: z ? z.title : '', result: 'Resultado', sim: 'Simulacro de examen', senales: 'Señales de tráfico', repaso: 'Repaso espaciado', prog: 'Tu progreso' };
    $('viewTitle').textContent = titles[s.screen];
    $('viewEyebrow').textContent = s.screen === 'lesson' ? `Tema ${s.lt + 1} de ${TOPICS.length}` : 'Permiso B · España';
    for (const b of $('nav').querySelectorAll('button')) {
      const on = b.dataset.view === nav;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    const due = L.dueIds(s.data, QS.length).length;
    $('navDue').hidden = !due; $('navDue').textContent = due;
    const view = $('view');
    // Misma pantalla y misma pregunta/tarjeta (p. ej. al responder): sin animación ni salto arriba.
    const key = [s.screen, z && z.i, s.lc].join('|'), same = key === lastKey;
    lastKey = key;
    view.replaceChildren(...VIEWS[s.screen]().filter(Boolean));
    if (!same) { $('main').scrollTop = 0; viewIn(view); }
    const f = (focus && view.querySelector(focus)) || view.querySelector('[data-focus]') || $('viewTitle');
    f.focus({ preventScroll: same });
  }

  $('nav').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]');
    if (b) leave(b.dataset.view);
  });

  render();
})();

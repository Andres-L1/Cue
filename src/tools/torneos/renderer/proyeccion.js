// Torneos: proyección (con cuenta atrás), exportar y copias de seguridad. Cuelga del contexto común window.TorneosApp (app.js).
(function () {
  const A = window.TorneosApp;
  const { h, fmt, notify, ask, api, ui, btn, cur, call, render, deleteTournament } = A;

  // ----- Proyección -----
  const timerLeft = (P, t) => (P.timer.running ? Math.max(0, P.timer.endsAt - Date.now()) : P.timer.left || (ui.timerMin || t.roundsPlan.minutesEach) * 60e3);
  const clock = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function proyeccion(t) {
    const P = A.S.projection, mine = P.id === t.id && P.open;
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
    if (el && t && A.S.projection.id === t.id && A.S.projection.timer.running) el.textContent = clock(timerLeft(A.S.projection, t));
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
    const doc = (title, desc, k, onclick, disabled) => h('div', { class: 'doc' }, h('b', { text: title }), h('small', { text: desc }), btn('Guardar', (e) => ChedexUI.busy(e.currentTarget, onclick), 'mini-btn', k, { disabled: disabled || null, 'aria-label': `Guardar ${title.toLowerCase()}` }));
    const rn = ui.docRound > 0 && ui.docRound <= t.rounds.length ? ui.docRound : t.rounds.length;
    return [
      h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: 'Documentos' }),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: ui.open, 'data-k': 'x-open', onchange: (e) => { ui.open = e.target.checked; } }), h('span', { text: 'Abrir el PDF al terminar' }))),
        h('div', { class: 'docs' },
          doc('Cartel', 'Para colgar en el club o compartir: nombre, fecha, lugar, formato y ritmo.', 'x-cartel', () => pdf(t, 'cartel')),
          h('div', { class: 'doc' }, h('b', { text: 'Hoja de mesas' }), h('small', { text: 'Emparejamientos de una ronda para imprimir y anotar.' }),
            h('div', { class: 'row tight' },
              t.rounds.length ? h('div', { class: 'seg small', role: 'group', 'aria-label': 'Ronda de la hoja' }, t.rounds.map((x) => h('button', { type: 'button', text: `R${x.n}`, 'aria-label': `Ronda ${x.n}`, 'aria-pressed': String(x.n === rn), 'data-k': 'xr-' + x.n, onclick: () => { ui.docRound = x.n; render(); } }))) : null,
              btn('Guardar', (e) => ChedexUI.busy(e.currentTarget, () => pdf(t, 'mesas', rn)), 'mini-btn', 'x-mesas', { disabled: !t.rounds.length || null, 'aria-label': 'Guardar hoja de mesas' }))),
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

  A.pdf = pdf;
  A.csv = csv;
  A.backupPanel = backupPanel;
  A.TABVIEWS.proyeccion = proyeccion;
  A.TABVIEWS.exportar = exportar;
})();

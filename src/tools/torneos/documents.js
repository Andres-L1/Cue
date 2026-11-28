// Torneos: documentos en PDF (cartel, hoja de mesas, clasificación, acta) y CSV de la clasificación.
// El HTML es puro (se prueba con node); el PDF lo hace el toPdf común (shared/pdf, ventana oculta sin red).
// Todo texto del usuario pasa por esc().
const L = require('./logic');
const { esc, CSS: BASE_CSS } = require('../../shared/pdf'); // estilos A4 base de Chedex
const CSS = BASE_CSS + `
.res { font-weight: 800; text-align: center; white-space: nowrap; }
.board { width: 54px; text-align: center; font-weight: 800; color: #c45a14; }
.blank { display: inline-block; min-width: 70px; border-bottom: 1px solid #16171a; }
.rank { width: 34px; text-align: center; font-weight: 800; }
.pname { min-width: 42mm; } /* el nombre no se parte en tres líneas por las columnas de desempate */
tr.top td { background: #fdf3ea; }
.legend { margin-top: 12px; color: #6b6d73; font-size: 8.5pt; }
.sign { display: flex; gap: 40px; margin-top: 46px; font-size: 9.5pt; }
.sign span { flex: 1; border-top: 1px solid #16171a; padding-top: 4px; color: #6b6d73; }
.poster { min-height: 255mm; display: flex; flex-direction: column; justify-content: space-between; padding: 22mm 18mm; border-radius: 16px;
  background: radial-gradient(120mm 90mm at 85% 8%, rgba(238,123,48,.35), transparent 70%), #0a0a0b; color: #f2f1ec; }
.poster .brand { font-weight: 800; font-size: 15pt; } .poster .brand em { font-style: normal; color: #ee7b30; }
.poster .kicker { margin: 26mm 0 4mm; font-size: 10pt; letter-spacing: .3em; text-transform: uppercase; color: #ee7b30; font-weight: 800; }
.poster h1 { margin: 0; font-size: 46pt; line-height: 1.02; letter-spacing: -.035em; font-weight: 800; overflow-wrap: anywhere; }
.poster .facts { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm 10mm; margin-top: 16mm; }
.poster .facts small { display: block; font-size: 8.5pt; letter-spacing: .2em; text-transform: uppercase; color: #9a9ca3; }
.poster .facts b { display: block; font-size: 17pt; margin-top: 1mm; overflow-wrap: anywhere; }
.poster .notes { margin-top: 12mm; font-size: 11.5pt; color: #d6d4cc; white-space: pre-wrap; overflow-wrap: anywhere; }
.poster .foot { display: flex; justify-content: space-between; align-items: flex-end; border-top: 2px solid #ee7b30; padding-top: 5mm; font-size: 10pt; color: #9a9ca3; }
.poster .foot img { width: 40px; height: 40px; }
`;

const RES = { '1-0': '1 – 0', '0-1': '0 – 1', '1/2-1/2': '½ – ½', '+--': '+ – −', '--+': '− – +', '-/-': '− / −' };
const fmtDate = (iso) => (L.isDate(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const num = (x) => (x == null ? '—' : String(Math.round(x * 100) / 100).replace('.', ','));
const pts = (x) => String(x).replace('.5', '½').replace(/^0½/, '½');
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'torneo';
const paceText = (t) => `${L.PACES[t.pace.preset].label} · ${t.pace.minutes} min + ${t.pace.increment} s`;
const whenText = (t) => [t.when.date ? fmtDate(t.when.date) : '', t.when.time].filter(Boolean).join(' · ') || 'Fecha por confirmar';
const whereText = (t) => (t.when.mode === 'online' ? ['En línea', t.when.platform].filter(Boolean).join(' · ') : t.when.place || 'Lugar por confirmar');
const roundsText = (t) => (t.format === 'suizo' ? `${t.roundsPlan.total} rondas` : L.FORMATS[t.format][0]);

function page(t, title, body) {
  return `<head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header class="head"><img src="../../shared/logo.png" alt=""><div><div class="brand">che<em>dex</em></div><h1>${esc(title)}</h1></div>
<div class="meta"><b>${esc(t.name)}</b><br>${esc(whenText(t))}<br>${esc(L.FORMATS[t.format][0])} · ${esc(paceText(t))}</div></header>
${body}</body>`;
}

function posterHtml(t) {
  const facts = [['Cuándo', whenText(t)], ['Dónde', whereText(t)], ['Formato', L.FORMATS[t.format][0] + (t.format === 'suizo' ? ` · ${t.roundsPlan.total} rondas` : '')], ['Ritmo', paceText(t)]];
  if (t.capacity) facts.push(['Plazas', `${t.capacity}`]);
  if (t.when.mode === 'online' && t.when.link) facts.push(['Enlace', t.when.link]);
  return `<head><meta charset="utf-8"><title>${esc(t.name)}</title><style>${CSS}</style></head><body>
<section class="poster"><div><div class="brand">che<em>dex</em></div><p class="kicker">Torneo de ajedrez</p><h1>${esc(t.name)}</h1>
<div class="facts">${facts.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
${t.when.notes ? `<p class="notes">${esc(t.when.notes)}</p>` : ''}</div>
<div class="foot"><span>Organizado con Chedex · chedex.app</span><img src="../../shared/logo.png" alt=""></div></section></body>`;
}

function pairingsHtml(t, n, standings) {
  const r = t.rounds.find((x) => x.n === n) || fail('Esa ronda no existe.');
  const name = new Map(t.players.map((p) => [p.id, p.name]));
  const points = new Map((standings || []).map((s) => [s.id, s.points]));
  const who = (id) => `${esc(name.get(id))}${points.has(id) ? ` <span class="off">(${pts(points.get(id))})</span>` : ''}`;
  const rows = r.pairings.map((p) => (p.black == null
    ? `<tr><td class="board">—</td><td>${who(p.white)}</td><td class="res">${esc(L.BYES[p.bye] || 'Descansa')}</td><td></td></tr>`
    : `<tr><td class="board">${p.board}</td><td>${who(p.white)}</td><td class="res">${p.result ? RES[p.result] : '<span class="blank"></span>'}</td><td>${who(p.black)}</td></tr>`)).join('');
  return page(t, `Ronda ${n} · mesas`, `<h2>Emparejamientos</h2>
<table><thead><tr><th class="board">Mesa</th><th>Blancas</th><th class="res">Resultado</th><th>Negras</th></tr></thead><tbody>${rows}</tbody></table>
<p class="legend">Entre paréntesis, los puntos antes de la ronda. Anotad el resultado y avisad al organizador al terminar.</p>`);
}

function standingsTable(t, standings) {
  const tbs = t.options.tiebreaks;
  return `<table><thead><tr><th class="rank">#</th><th>Jugador</th><th class="num">Rating</th><th class="num">Puntos</th>${tbs.map((k) => `<th class="num">${esc(L.TIEBREAKS[k][0])}</th>`).join('')}</tr></thead>
<tbody>${standings.map((s) => `<tr class="${s.rank <= 3 ? 'top' : ''}${s.active ? '' : ' off'}"><td class="rank">${s.rank}</td><td class="pname">${esc(s.name)}${s.active ? '' : ' (retirado)'}</td><td class="num">${s.rating || '—'}</td>` +
    `<td class="num"><b>${pts(s.points)}</b></td>${tbs.map((k) => `<td class="num">${num(s.tiebreaks[k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function standingsHtml(t, v) {
  return page(t, t.status === 'terminado' ? 'Clasificación final' : `Clasificación tras la ronda ${t.rounds.length}`,
    v.standings.length ? `<h2>Clasificación</h2>${standingsTable(t, v.standings)}
<p class="legend">Desempates en este orden: ${esc(t.options.tiebreaks.map((k) => L.TIEBREAKS[k][0]).join(', ') || 'ninguno')}.</p>` : '<p class="empty">Todavía no hay clasificación.</p>');
}

// Acta: datos del torneo, clasificación y todos los resultados ronda a ronda.
function actaHtml(t, v) {
  const name = new Map(t.players.map((p) => [p.id, p.name]));
  const rounds = t.rounds.map((r) => `<div class="keep"><h3>Ronda ${r.n}</h3><table><tbody>${r.pairings.map((p) => (p.black == null
    ? `<tr><td class="board">—</td><td>${esc(name.get(p.white))}</td><td class="res">${esc(L.BYES[p.bye] || 'Descansa')}</td><td></td></tr>`
    : `<tr><td class="board">${p.board}</td><td>${esc(name.get(p.white))}</td><td class="res">${p.result ? RES[p.result] : 'Sin resultado'}</td><td>${esc(name.get(p.black))}</td></tr>`)).join('')}</tbody></table></div>`).join('');
  const dl = [['Torneo', t.name], ['Fecha', whenText(t)], ['Lugar', whereText(t)], ['Formato', L.FORMATS[t.format][0]], ['Ritmo', paceText(t)],
    ['Jugadores', String(t.players.length)], ['Rondas jugadas', String(t.rounds.length)], ['Estado', t.status],
    ['Puntos', `victoria ${pts(t.options.points.win)}, tablas ${pts(t.options.points.draw)}, derrota ${pts(t.options.points.loss)}, descanso ${pts(t.options.points.bye)}`]];
  return page(t, 'Acta del torneo', `<h2>Datos</h2><dl class="dl">${dl.map(([k, x]) => `<dt>${k}</dt><dd>${esc(x)}</dd>`).join('')}</dl>
<h2>Clasificación</h2>${v.standings.length ? standingsTable(t, v.standings) : '<p class="empty">Sin clasificación.</p>'}
<h2>Resultados</h2>${rounds || '<p class="empty">Todavía no hay rondas.</p>'}
<div class="sign"><span>Firma del organizador</span><span>Firma del árbitro</span></div>`);
}

function fail(m) { throw new Error(m); }

// opts del renderer (datos no fiables): { kind, id, round? }
function build(data, view, o) {
  const opts = o && typeof o === 'object' ? o : {};
  const t = data.tournaments.find((x) => x.id === opts.id) || fail('Ese torneo ya no existe.');
  const v = view(t);
  const base = `chedex-${slug(t.name)}`;
  switch (opts.kind) {
    case 'cartel': return { html: posterHtml(t), title: 'Guardar cartel', file: `${base}-cartel.pdf` };
    case 'mesas': {
      const n = Number(opts.round) || t.rounds.length;
      if (!t.rounds.length) fail('Todavía no hay rondas generadas.');
      // Puntos antes de la ronda: clasificación con las rondas anteriores.
      const before = n > 1 ? view({ ...t, rounds: t.rounds.slice(0, n - 1) }).standings : [];
      return { html: pairingsHtml(t, n, before), title: 'Guardar hoja de mesas', file: `${base}-ronda-${n}.pdf` };
    }
    case 'clasificacion':
      if (v.error) fail(v.error);
      return { html: standingsHtml(t, v), title: 'Guardar clasificación', file: `${base}-clasificacion.pdf` };
    case 'acta':
      if (v.error) fail(v.error);
      return { html: actaHtml(t, v), title: 'Guardar acta', file: `${base}-acta.pdf` };
    default: return fail('Tipo de documento no válido.');
  }
}

// CSV con ; (Excel en español) y BOM para que abra bien las tildes. Celdas peligrosas (=, +, -, @) se protegen.
function standingsCsv(t, v) {
  const cell = (x) => { let s = String(x == null ? '' : x); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const dec = (x) => (x == null ? '' : String(x).replace('.', ','));
  const head = ['Puesto', 'Jugador', 'Rating', 'FIDE ID', 'Puntos', ...t.options.tiebreaks.map((k) => L.TIEBREAKS[k][0]), 'Estado'];
  const fideOf = new Map(t.players.map((p) => [p.id, p.fideId]));
  const rows = v.standings.map((s) => [s.rank, s.name, s.rating || '', fideOf.get(s.id), dec(s.points), ...t.options.tiebreaks.map((k) => dec(s.tiebreaks[k])), s.active ? 'activo' : 'retirado']);
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

module.exports = { build, posterHtml, pairingsHtml, standingsHtml, actaHtml, standingsCsv, slug, RES };

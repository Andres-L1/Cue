// Seguimiento: informe de progreso para familias (HTML puro, se prueba con node; el PDF lo hace el toPdf común).
// Todo texto del usuario pasa por esc(). La gráfica es el mismo SVG de la interfaz, en tema claro.
const S = require('./lichess');
const { chartSvg } = require('./renderer/chart');
const { esc, CSS: BASE_CSS } = require('../../shared/pdf');

const CSS = BASE_CSS + `
.lead { margin: 16px 0 0; font-size: 11pt; }
.chart { margin-top: 10px; border: 1px solid #e3e1da; border-radius: 12px; padding: 12px; break-inside: avoid; }
.chart svg { display: block; width: 100%; height: auto; }
.up { color: #1f8a4c; font-weight: 700; } .down { color: #c2410c; font-weight: 700; }
.teacher { margin-top: 8px; padding: 12px 14px; border-left: 3px solid #ee7b30; background: #fbf7f1; border-radius: 0 10px 10px 0; }
.about { margin-top: 18px; padding: 10px 12px; border-radius: 10px; background: #f6f5f1; color: #4a4c52; font-size: 9pt; line-height: 1.5; break-inside: avoid; }
`;

const RANGES = { 90: 'los últimos 3 meses', 182: 'los últimos 6 meses', 365: 'el último año', 0: 'todo el historial' };
const fmtDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const signed = (n) => (n == null ? '<span class="off">sin datos</span>' : n > 0 ? `<span class="up">+${n}</span>` : n < 0 ? `<span class="down">−${-n}</span>` : '0');
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'alumno';

// person = { name, lichess, cache: { fetchedAt, history, user } }; o = { perf, range (días, 0 = todo), note, today }
function reportHtml(person, o) {
  const c = person && person.cache;
  if (!c) throw new Error('Este alumno no tiene datos todavía. Actualiza sus datos de Lichess antes de sacar el informe.');
  const perf = S.LABEL[o.perf] ? o.perf : 'blitz';
  const range = o.range in RANGES ? Number(o.range) : 90;
  const pts = S.inRange(c.history[perf], range, o.today);
  const sm = S.summary(c.history[perf], c.user.perfs[perf], range, o.today);
  const rows = S.PERFS.map(([k, label]) => {
    const p = c.user.perfs[k], hist = c.history[k];
    const cur = p ? `${p.rating}${p.prov ? ' <span class="tag">provisional</span>' : ''}` : '<span class="off">sin datos</span>';
    const max = hist ? Math.max(...hist.map((x) => x.rating)) : null;
    return `<tr><td>${label}</td><td class="num"><b>${cur}</b></td><td class="num">${max == null ? '—' : max}</td><td class="num">${signed(S.variation(hist, 30, o.today))}</td><td class="num">${signed(S.variation(hist, 90, o.today))}</td><td class="num">${p ? p.games : 0}</td></tr>`;
  }).join('');
  const lead = sm.current == null
    ? `Todavía no hay partidas de ${esc(S.LABEL[perf].toLowerCase())} en Lichess.`
    : `ELO actual en ${esc(S.LABEL[perf].toLowerCase())}: <b>${sm.current}</b>. Cambio en ${RANGES[range]}: ${signed(sm.change)}.`;
  const title = 'Informe de progreso';
  return `<head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header class="head"><img src="../../shared/logo.png" alt=""><div><div class="brand">che<em>dex</em></div><h1>${esc(person.name)}</h1></div>
<div class="meta"><b>${title}</b><br>${fmtDate(o.today)}<br>Lichess: ${esc(person.lichess)}</div></header>
<p class="lead">${lead}</p>
<h2>Evolución · ${esc(S.LABEL[perf])}, ${RANGES[range]}</h2>
<div class="chart">${chartSvg(pts, { width: 700, height: 250, theme: 'light' })}</div>
<h2>Resumen por modalidad</h2>
<table><thead><tr><th>Modalidad</th><th class="num">ELO actual</th><th class="num">Máximo</th><th class="num">30 días</th><th class="num">90 días</th><th class="num">Partidas</th></tr></thead><tbody>${rows}</tbody></table>
${o.note && String(o.note).trim() ? `<h2>Comentario del profesor</h2><div class="teacher"><p class="text">${esc(String(o.note).trim().slice(0, 3000))}</p></div>` : ''}
<p class="about"><b>Cómo leer este informe.</b> El ELO es una puntuación que sube y baja con cada partida; una racha mala o buena es normal.
Por eso el ELO no mide por sí solo el aprendizaje: también cuentan la comprensión, la constancia y la forma de jugar que se trabajan en clase.
Datos de Lichess del ${fmtDate(c.fetchedAt.slice(0, 10))}.</p></body>`;
}

const build = (person, o) => ({ html: reportHtml(person, o), title: 'Guardar informe de progreso', file: `chedex-informe-${slug(person.name)}-${o.today}.pdf` });

module.exports = { reportHtml, build, RANGES };

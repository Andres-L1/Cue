// CRM: informes en PDF (A4, estilo Chedex). buildHtml es puro (se prueba con node); toPdf usa Electron.
// Todo texto que viene del usuario pasa por esc().
const L = require('./logic');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (iso) => (L.isDate(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const period = (from, to) => (from && to ? `Del ${fmtDate(from)} al ${fmtDate(to)}` : from ? `Desde el ${fmtDate(from)}` : to ? `Hasta el ${fmtDate(to)}` : 'Todo el historial');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const hours = (min) => `${String(Math.round(min / 6) / 10).replace('.', ',')} h`;

const CSS = `
@font-face { font-family: 'DM Sans'; font-weight: 500; src: url(../../shared/fonts/dm-sans-latin-500-normal.woff2) format('woff2'); }
@font-face { font-family: 'DM Sans'; font-weight: 700; src: url(../../shared/fonts/dm-sans-latin-700-normal.woff2) format('woff2'); }
@font-face { font-family: 'DM Sans'; font-weight: 800; src: url(../../shared/fonts/dm-sans-latin-800-normal.woff2) format('woff2'); }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; background: #fff; color: #16171a; font: 500 10.5pt/1.45 'DM Sans', 'Segoe UI', sans-serif; }
.head { background: #0a0a0b; color: #f2f1ec; border-radius: 14px; padding: 18px 22px; display: flex; align-items: center; gap: 16px; border-bottom: 3px solid #ee7b30; }
.head img { width: 42px; height: 42px; }
.head .brand { font-weight: 800; font-size: 13pt; letter-spacing: -.01em; }
.head .brand em { font-style: normal; color: #ee7b30; }
.head h1 { margin: 2px 0 0; font-size: 18pt; font-weight: 800; letter-spacing: -.02em; }
.head .meta { margin-left: auto; text-align: right; font-size: 9pt; color: #9a9ca3; }
.head .meta b { color: #f2f1ec; font-weight: 700; }
h2 { font-size: 12pt; font-weight: 800; margin: 20px 0 8px; padding-bottom: 4px; border-bottom: 2px solid #ee7b30; break-after: avoid; }
.cards { display: flex; gap: 10px; margin-top: 14px; }
.card { flex: 1; border: 1px solid #e3e1da; border-radius: 10px; padding: 10px 12px; }
.card small { display: block; color: #6b6d73; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .08em; }
.card b { font-size: 15pt; font-weight: 800; }
table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
th { text-align: left; font-weight: 700; color: #6b6d73; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .06em; padding: 6px 6px; border-bottom: 1px solid #16171a; }
td { padding: 6px; border-bottom: 1px solid #e9e7e0; vertical-align: top; }
tr { break-inside: avoid; }
.num { text-align: right; white-space: nowrap; }
tfoot td { font-weight: 800; border-top: 1px solid #16171a; border-bottom: 0; }
.neg { color: #e11d2e; font-weight: 700; }
.off { color: #8a8c92; }
.tag { display: inline-block; font-size: 8pt; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: #f3efe6; color: #6b6d73; }
.tag.ok { background: #fdeee3; color: #c45a14; }
.dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 0; }
.dl dt { color: #6b6d73; } .dl dd { margin: 0; font-weight: 700; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
.note { padding: 8px 0; border-bottom: 1px solid #e9e7e0; break-inside: avoid; }
.note time { font-weight: 700; color: #c45a14; font-size: 9pt; }
.empty { color: #8a8c92; font-style: italic; margin: 0; }
.bar { height: 7px; border-radius: 999px; background: #eeebe3; overflow: hidden; display: flex; min-width: 90px; }
.bar i { display: block; height: 100%; background: #ee7b30; } .bar i.cur { background: #f6c29c; }
.tag.cur { background: #fff4e8; color: #a8641f; }
.keep { break-inside: avoid; }
h3 { font-size: 10.5pt; font-weight: 800; margin: 14px 0 4px; break-after: avoid; }
`;

function page(title, teacher, from, to, body) {
  return `<head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header class="head"><img src="../../shared/logo.png" alt=""><div><div class="brand">che<em>dex</em></div><h1>${esc(title)}</h1></div>
<div class="meta">${teacher ? `<b>${esc(teacher)}</b><br>` : ''}${esc(period(from, to))}<br>Generado el ${esc(fmtDate(L.todayISO()))}</div></header>
${body}</body>`;
}

function gestion(data, { from, to }) {
  const r = L.gestionReport(data, from, to), cur = data.settings.currency;
  const money = (c) => esc(L.formatEuros(c, cur));
  const rows = r.rows.map((x) => `<tr${x.active ? '' : ' class="off"'}><td>${esc(x.name)}${x.active ? '' : ' (baja)'}</td><td>${esc(x.level)}</td>` +
    `<td class="num">${x.done}</td><td class="num${x.balance < 0 ? ' neg' : ''}">${x.balance}</td><td class="num">${money(x.charged)}</td><td class="num">${money(x.income)}</td></tr>`).join('');
  return page('Informe de gestión', data.settings.teacher, from, to, `
<div class="cards"><div class="card"><small>Alumnos activos</small><b>${data.students.filter((s) => s.active).length}</b></div>
<div class="card"><small>Clases hechas</small><b>${r.totals.done}</b></div>
<div class="card"><small>Ingresos del periodo</small><b>${money(r.totals.income)}</b></div></div>
<h2>Alumnos</h2>
${r.rows.length ? `<table><thead><tr><th>Alumno</th><th>Nivel</th><th class="num">Clases hechas</th><th class="num">Saldo</th><th class="num">Cobrado (total)</th><th class="num">Ingresos periodo</th></tr></thead>
<tbody>${rows}</tbody><tfoot><tr><td colspan="2">Total</td><td class="num">${r.totals.done}</td><td></td><td class="num">${money(r.totals.charged)}</td><td class="num">${money(r.totals.income)}</td></tr></tfoot></table>`
    : '<p class="empty">Todavía no hay alumnos.</p>'}`);
}

// Plan de estudio (v1.5.2): estado actual (no depende del periodo). Notas de tema solo con includeNotes.
const TOPIC_TAG = { pendiente: ['Pendiente', ''], 'en curso': ['En curso', ' cur'], dominado: ['Dominado', ' ok'] };
function planSection(data, s, includeNotes) {
  if (!s.plan) return '';
  const pr = L.planProgress(s.plan), titles = new Map(data.tasks.map((t) => [t.id, t.title]));
  const bar = (c) => `<div class="bar"><i style="width:${c.total ? (c.dominado / c.total) * 100 : 0}%"></i><i class="cur" style="width:${c.total ? (c.enCurso / c.total) * 100 : 0}%"></i></div>`;
  const rows = pr.blocks.map((b) => `<tr><td>${esc(b.block)}</td><td class="num">${b.dominado} / ${b.total}</td><td class="num">${b.pct} %</td><td class="num">${b.enCurso}</td><td>${bar(b)}</td></tr>`).join('');
  const topics = pr.blocks.map((b) => `<h3>${esc(b.block)}</h3><table><tbody>${b.topics.map((t) => {
    const tasks = t.taskIds.map((id) => titles.get(id)).filter(Boolean);
    return `<tr><td>${esc(t.title)}${tasks.length ? `<p class="text off">Tareas: ${esc(tasks.join(', '))}</p>` : ''}${includeNotes && t.note ? `<p class="text">${esc(t.note)}</p>` : ''}</td>` +
      `<td class="num" style="width:90px">${esc(fmtDate(t.updated))}</td><td class="num" style="width:90px"><span class="tag${TOPIC_TAG[t.status][1]}">${TOPIC_TAG[t.status][0]}</span></td></tr>`;
  }).join('')}</tbody></table>`).join('');
  return `<div class="keep"><h2>Plan de estudio · ${esc(s.plan.name)}</h2>
<div class="cards"><div class="card"><small>Dominados</small><b>${pr.dominado} / ${pr.total}</b></div><div class="card"><small>Avance</small><b>${pr.pct} %</b></div>
<div class="card"><small>En curso</small><b>${pr.enCurso}</b></div><div class="card"><small>Pendientes</small><b>${pr.pendiente}</b></div></div></div>
${pr.total ? `<table style="margin-top:10px"><thead><tr><th>Bloque</th><th class="num">Dominados</th><th class="num">%</th><th class="num">En curso</th><th>Avance</th></tr></thead><tbody>${rows}</tbody></table>${topics}` : '<p class="empty">El plan no tiene temas.</p>'}`;
}

// Para el alumno o sus padres: sin contacto ni notas internas de cada clase; importes solo con includePayments.
function progreso(data, { studentId, from, to, includePayments, includeNotes }) {
  const r = L.progresoReport(data, studentId, from, to), s = r.student, cur = data.settings.currency;
  const min = r.lessons.reduce((t, l) => t + l.minutes, 0);
  const dl = [['Nivel', s.level], ['Lichess', s.lichess && '@' + s.lichess], ['Alumno desde', fmtDate(s.createdAt)]]
    .filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  const notes = r.notes.map((n) => `<div class="note"><time>${esc(fmtDate(n.date))}</time><p class="text">${esc(n.text)}</p></div>`).join('');
  const lessons = r.lessons.map((l) => `<tr><td>${esc(fmtDate(l.date))}</td><td>${esc(l.time)}</td><td class="num">${l.minutes} min</td></tr>`).join('');
  const tasks = r.tasks.map((t) => `<tr><td>${esc(t.title)}${t.note ? `<p class="text off">${esc(t.note)}</p>` : ''}</td><td>${t.kind === 'partida' ? 'Partida' : 'Posición'}</td>` +
    `<td>${esc(fmtDate(t.date))}</td><td><span class="tag${t.done ? ' ok' : ''}">${t.done ? 'Hecha' : 'Pendiente'}</span></td></tr>`).join('');
  const pays = r.payments.map((p) => `<tr><td>${esc(fmtDate(p.date))}</td><td>${esc(p.note)}</td><td class="num">${plural(p.lessons, 'clase', 'clases')}</td><td class="num">${esc(L.formatEuros(p.amount, cur))}</td></tr>`).join('');
  return page(`Progreso de ${s.name}`, data.settings.teacher, from, to, `
<h2>Ficha</h2>${dl ? `<dl class="dl">${dl}</dl>` : '<p class="empty">Sin datos de ficha.</p>'}
<h2>Objetivos</h2>${s.goals ? `<p class="text">${esc(s.goals)}</p>` : '<p class="empty">Sin objetivos anotados.</p>'}
${planSection(data, s, includeNotes)}
<h2>Notas de progreso</h2>${notes || '<p class="empty">Sin notas en este periodo.</p>'}
<h2>Clases hechas · ${plural(r.lessons.length, 'clase', 'clases')}, ${hours(min)}</h2>
${lessons ? `<table><thead><tr><th>Fecha</th><th>Hora</th><th class="num">Duración</th></tr></thead><tbody>${lessons}</tbody></table>` : '<p class="empty">Sin clases hechas en este periodo.</p>'}
<h2>Tareas</h2>${tasks ? `<table><thead><tr><th>Tarea</th><th>Tipo</th><th>Asignada</th><th>Estado</th></tr></thead><tbody>${tasks}</tbody></table>` : '<p class="empty">Sin tareas en este periodo.</p>'}
${includePayments ? `<h2>Cobros · saldo actual ${plural(r.balance.balance, 'clase', 'clases')}</h2>
${pays ? `<table><thead><tr><th>Fecha</th><th>Concepto</th><th class="num">Clases</th><th class="num">Importe</th></tr></thead><tbody>${pays}</tbody></table>` : '<p class="empty">Sin cobros en este periodo.</p>'}` : ''}`);
}

// opts del renderer (datos no fiables): { kind: 'gestion'|'progreso', studentId?, from?, to?, includePayments? }
function checkOpts(o, data) {
  const opts = o && typeof o === 'object' ? o : {};
  const from = opts.from || '', to = opts.to || '';
  if ((from && !L.isDate(from)) || (to && !L.isDate(to))) throw new Error('Las fechas del periodo no son válidas.');
  if (from && to && from > to) throw new Error('La fecha de inicio es posterior a la de fin.');
  if (opts.kind === 'gestion') return { kind: 'gestion', from, to };
  if (opts.kind !== 'progreso') throw new Error('Tipo de informe no válido.');
  if (!data.students.some((s) => s.id === opts.studentId)) throw new Error('Elige un alumno para el informe.');
  return { kind: 'progreso', studentId: opts.studentId, from, to, includePayments: opts.includePayments === true, includeNotes: opts.includeNotes === true };
}

const buildHtml = (data, opts) => (opts.kind === 'gestion' ? gestion(data, opts) : progreso(data, opts));

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'alumno';
function fileName(data, opts) {
  const d = L.todayISO();
  if (opts.kind === 'gestion') return `chedex-informe-gestion-${d}.pdf`;
  return `chedex-progreso-${slug(data.students.find((s) => s.id === opts.studentId).name)}-${d}.pdf`;
}

// HTML → PDF con una ventana oculta (misma sesión sin red que el CRM). Devuelve el Buffer del PDF.
async function toPdf(html, partition) {
  const { BrowserWindow } = require('electron');
  const path = require('path');
  const win = new BrowserWindow({ show: false, webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await win.loadFile(path.join(__dirname, 'report.html'));
    await win.webContents.executeJavaScript(`document.documentElement.innerHTML = ${JSON.stringify(html)};
      Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => true)`);
    return await win.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, displayHeaderFooter: true,
      margins: { top: 0.45, bottom: 0.6, left: 0.45, right: 0.45 },
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;font:8px sans-serif;color:#8a8c92;padding:0 12mm;display:flex;justify-content:space-between">' +
        '<span>chedex.app</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
    });
  } finally { win.destroy(); }
}

module.exports = { esc, checkOpts, buildHtml, fileName, toPdf };

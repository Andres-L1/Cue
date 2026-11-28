// CRM: informes en PDF (A4, estilo Chedex). buildHtml es puro (se prueba con node); toPdf usa Electron.
// Todo texto que viene del usuario pasa por esc().
const L = require('./logic');
const { esc, CSS, toPdf } = require('../../shared/pdf'); // comunes con Torneos

const fmtDate = (iso) => (L.isDate(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const period = (from, to) => (from && to ? `Del ${fmtDate(from)} al ${fmtDate(to)}` : from ? `Desde el ${fmtDate(from)}` : to ? `Hasta el ${fmtDate(to)}` : 'Todo el historial');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const hours = (min) => `${String(Math.round(min / 6) / 10).replace('.', ',')} h`;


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


module.exports = { esc, checkOpts, buildHtml, fileName, toPdf };

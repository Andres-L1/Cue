// CRM (v1.5.1): hojas de ejercicios y recibos en PDF. El HTML es puro (se prueba con node); el PDF lo hace report.toPdf.
// Reutiliza report.js (esc, estilos, toPdf con report.html) y carousel/position.js sin modificarlos. Todo texto del usuario pasa por esc().
const L = require('./logic');
const report = require('./report');
const { finalFen } = require('../carousel/position');

const { esc } = report;
const MAX_POSITIONS = 12;
// Mismos estilos que los informes: se toman de la página que genera report.js (no exporta su CSS).
const BASE_CSS = report.buildHtml(L.empty(), { kind: 'gestion', from: '', to: '' }).match(/<style>([\s\S]*?)<\/style>/)[1];
const CSS = BASE_CSS + `
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px 18px; margin-top: 16px; }
.pz { break-inside: avoid; }
.pz h3 { margin: 0 0 5px; font-size: 10pt; font-weight: 800; overflow-wrap: anywhere; }
.pz h3 span { color: #c45a14; }
.bd { display: grid; grid-template-columns: repeat(8, 1fr); border: 2px solid #16171a; }
.sq { position: relative; aspect-ratio: 1; background: #eee6d8; }
.sq.d { background: #b99a7a; }
.sq img { display: block; width: 100%; height: 100%; }
.sq i { position: absolute; font: normal 700 5.5pt 'DM Sans', sans-serif; color: #6b5a48; }
.sq.d i { color: #f4ede2; }
.sq i.r { top: 1px; left: 2px; } .sq i.f { bottom: 0; right: 2px; }
.turn { display: flex; align-items: center; gap: 6px; margin-top: 5px; font-size: 9pt; font-weight: 700; }
.turn b { width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid #16171a; background: #fff; }
.turn b.b { background: #16171a; }
.line { display: flex; gap: 24px; margin-top: 14px; font-size: 10pt; }
.line span { flex: 1; border-bottom: 1px solid #16171a; padding-bottom: 2px; }
.sol { break-before: page; }
.sol ol { margin: 0; padding-left: 20px; }
.sol li { padding: 6px 0; border-bottom: 1px solid #e9e7e0; break-inside: avoid; }
.amount { font-size: 26pt; font-weight: 800; letter-spacing: -.02em; color: #16171a; }
.receipt .dl { margin-top: 16px; font-size: 11pt; gap: 8px 22px; }
.legal { margin-top: 28px; padding: 10px 14px; border: 1px solid #e3e1da; border-radius: 10px; color: #6b6d73; font-size: 9pt; }
`;

const fmtDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const plural = (n, one, many) => `${n} ${Math.abs(n) === 1 ? one : many}`;
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function page(title, meta, body) {
  return `<head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header class="head"><img src="../../shared/logo.png" alt=""><div><div class="brand">che<em>dex</em></div><h1>${esc(title)}</h1></div>
<div class="meta">${meta}</div></header>
${body}</body>`;
}

// ---------- Hoja de ejercicios ----------
// Tablero en HTML (rejilla + piezas SVG locales de Tablero a vídeo, sin red); se ve desde el bando al que le toca mover.
function board(fen) {
  const [placement, turn] = fen.split(' ');
  const rows = placement.split('/').map((row) => [...row].flatMap((ch) => (/\d/.test(ch) ? Array(+ch).fill('') : [ch])));
  const flip = turn === 'b';
  let html = '';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const rr = flip ? 7 - r : r, ff = flip ? 7 - f : f, ch = rows[rr][ff];
    const piece = ch ? `<img src="../board-video/renderer/pieces/${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toUpperCase()}.svg" alt="">` : '';
    const coords = (f === 0 ? `<i class="r">${8 - rr}</i>` : '') + (r === 7 ? `<i class="f">${'abcdefgh'[ff]}</i>` : '');
    html += `<div class="sq${(rr + ff) % 2 ? ' d' : ''}">${piece}${coords}</div>`;
  }
  return `<div class="bd">${html}</div>`;
}

// opts del renderer (datos no fiables): { taskIds: [..], title?, studentId?, solutions? }. FEN no válida → error antes de generar.
function checkSheetOpts(o, data) {
  const opts = o && typeof o === 'object' ? o : {};
  const ids = Array.isArray(opts.taskIds) ? [...new Set(opts.taskIds)] : [];
  if (!ids.length) throw new Error('Elige al menos una posición.');
  if (ids.length > MAX_POSITIONS) throw new Error(`Máximo ${MAX_POSITIONS} posiciones por hoja.`);
  const title = String(opts.title == null ? '' : opts.title).trim() || 'Hoja de ejercicios';
  if (title.length > 120) throw new Error('El título es demasiado largo (máx. 120 caracteres).');
  const student = opts.studentId ? data.students.find((s) => s.id === opts.studentId) : null;
  if (opts.studentId && !student) throw new Error('El alumno no existe.');
  const tasks = ids.map((id) => {
    const t = data.tasks.find((x) => x.id === id);
    if (!t) throw new Error('Una de las tareas elegidas ya no existe.');
    if (t.kind !== 'posicion' || !t.fen) throw new Error(`La tarea «${t.title}» no tiene una posición (FEN).`);
    let fen;
    try { fen = finalFen(t.fen); } catch (e) { throw new Error(`La FEN de «${t.title}» no es válida: ${e.message}`); }
    return { title: t.title, note: t.note, fen };
  });
  return { kind: 'hoja', title, studentName: student ? student.name : '', tasks, solutions: opts.solutions === true };
}

function sheetHtml(data, opts, today = L.todayISO()) {
  const items = opts.tasks.map((t, i) => {
    const black = t.fen.split(' ')[1] === 'b';
    return `<div class="pz"><h3><span>${i + 1}.</span> ${esc(t.title)}</h3>${board(t.fen)}<p class="turn"><b class="${black ? 'b' : 'w'}"></b>Juegan ${black ? 'negras' : 'blancas'}</p></div>`;
  }).join('');
  const sol = opts.solutions ? `<section class="sol"><h2>Soluciones</h2><ol>${opts.tasks.map((t) =>
    `<li><b>${esc(t.title)}</b>${t.note ? `<p class="text">${esc(t.note)}</p>` : '<p class="empty">Sin nota.</p>'}</li>`).join('')}</ol></section>` : '';
  const teacher = data.settings.teacher;
  return page(opts.title, `${teacher ? `<b>${esc(teacher)}</b><br>` : ''}${plural(opts.tasks.length, 'posición', 'posiciones')}<br>${esc(fmtDate(today))}`, `
<p class="line"><span>Alumno: <b>${esc(opts.studentName)}</b></span><span>Fecha: <b>${esc(fmtDate(today))}</b></span></p>
<div class="grid">${items}</div>${sol}`);
}

const sheetFileName = (opts, today = L.todayISO()) => `chedex-hoja-ejercicios-${opts.studentName && slug(opts.studentName) ? slug(opts.studentName) + '-' : ''}${today}.pdf`;

// ---------- Recibo ----------
function receiptHtml(data, paymentId) {
  const r = L.receiptInfo(data, paymentId), p = r.payment, cur = data.settings.currency;
  const rows = [['Profesor', r.teacher || '—'], ['Alumno', r.student.name], ['Fecha del cobro', fmtDate(p.date)], ['Concepto', p.note || 'Clases de ajedrez'],
    ['Clases incluidas', plural(p.lessons, 'clase', 'clases')], ['Saldo tras este cobro', plural(r.balanceAfter, 'clase', 'clases')]];
  return page('Recibo', `${r.teacher ? `<b>${esc(r.teacher)}</b><br>` : ''}Nº <b>${esc(r.number)}</b><br>${esc(fmtDate(p.date))}`, `
<div class="receipt"><h2>Importe recibido</h2><p class="amount">${esc(L.formatEuros(p.amount, cur))}</p>
<dl class="dl">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
<p class="legal">Documento informativo, no es una factura. Recibo nº ${esc(r.number)}.</p></div>`);
}

function receiptFileName(data, paymentId) {
  const r = L.receiptInfo(data, paymentId);
  return `chedex-recibo-${r.number}-${slug(r.student.name) || 'alumno'}.pdf`;
}

module.exports = { MAX_POSITIONS, board, checkSheetOpts, sheetHtml, sheetFileName, receiptHtml, receiptFileName };

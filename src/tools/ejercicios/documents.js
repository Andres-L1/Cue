// Ejercicios: tablero en SVG y HTML de la ficha (A4). El PDF lo hace el toPdf común (shared/pdf, ventana oculta sin red).
// Piezas: las de board-video (solo se leen). Todo texto del usuario pasa por esc().
const fs = require('fs'), path = require('path');
const { esc, CSS: BASE_CSS } = require('../../shared/pdf');
const L = require('./logic');

const PIECES_DIR = path.join(__dirname, '..', 'board-video', 'renderer', 'pieces');
const LIGHT = '#f1e9dc', DARK = '#c99b74', SQ = 45;
let symbols = null; // { wK: '<symbol …>', … }
function pieceSymbols() {
  if (symbols) return symbols;
  symbols = {};
  for (const c of 'wb') for (const p of 'KQRBNP') {
    const svg = fs.readFileSync(path.join(PIECES_DIR, `${c}${p}.svg`), 'utf8');
    const m = /<svg[^>]*viewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>/.exec(svg);
    symbols[c + p] = `<symbol id="${c}${p}" viewBox="${m[1]}">${m[2]}</symbol>`;
  }
  return symbols;
}

// Tablero con el bando que mueve abajo (el turno lo dice la FEN), con coordenadas.
function boardSvg(fen) {
  const [placement, turn] = fen.split(' ');
  const flip = turn === 'b';
  const sym = pieceSymbols(), used = new Set();
  let squares = '', pieces = '', coords = '';
  placement.split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      const id = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
      used.add(id);
      const x = (flip ? 7 - f : f) * SQ, y = (flip ? 7 - r : r) * SQ;
      pieces += `<use href="#${id}" x="${x}" y="${y}" width="${SQ}" height="${SQ}"/>`;
      f++;
    }
  });
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) squares += `<rect x="${f * SQ}" y="${r * SQ}" width="${SQ}" height="${SQ}" fill="${(r + f) % 2 ? DARK : LIGHT}"/>`;
  for (let i = 0; i < 8; i++) {
    const file = 'abcdefgh'[flip ? 7 - i : i], rank = flip ? i + 1 : 8 - i;
    coords += `<text x="${i * SQ + SQ - 3}" y="${8 * SQ - 3}" text-anchor="end" fill="${i % 2 ? DARK : LIGHT}">${file}</text>`;
    coords += `<text x="3" y="${i * SQ + 10}" fill="${i % 2 ? LIGHT : DARK}">${rank}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${8 * SQ} ${8 * SQ}"><defs>${[...used].map((id) => sym[id]).join('')}</defs>` +
    `${squares}<g font-family="DM Sans, Segoe UI, sans-serif" font-size="9" font-weight="700">${coords}</g>${pieces}</svg>`;
}
const boardDataUrl = (fen) => 'data:image/svg+xml;base64,' + Buffer.from(boardSvg(fen)).toString('base64');

// «Juegan blancas · mate en 2»
function prompt(p) {
  const who = p.turn === 'w' ? 'Juegan blancas' : 'Juegan negras';
  const mate = p.themes && p.themes.find((t) => /^mateIn\d$/.test(t));
  return mate ? `${who} · mate en ${mate.slice(6)}` : who;
}
const fmtDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'ficha';

const CSS = BASE_CSS + `
.sub { margin: 10px 2px 0; display: flex; gap: 18px; color: #6b6d73; font-size: 9pt; }
.sub b { color: #16171a; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm 6mm; margin-top: 6mm; }
.page + .page { break-before: page; }
.pz { break-inside: avoid; }
.pz .lbl { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; font-size: 9pt; font-weight: 700; }
.pz .n { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 6px; background: #ee7b30; color: #fff; font-size: 8.5pt; font-weight: 800; }
.pz .elo { margin-left: auto; color: #9a9ca3; font-size: 7.5pt; font-weight: 500; }
.pz img { display: block; width: 100%; aspect-ratio: 1; border-radius: 4px; border: 1px solid #d8d2c6; }
.pz .ans { margin-top: 6px; height: 12px; border-bottom: 1px solid #c9c4b8; }
.sol { break-before: page; }
.sol td:first-child { width: 34px; font-weight: 800; color: #c45a14; }
.sol td:nth-child(2) { width: 120px; color: #6b6d73; }
`;

function sheetHtml({ title, student, date, items, solutions }) {
  const pages = [];
  for (let i = 0; i < items.length; i += 9) pages.push(items.slice(i, i + 9));
  const cell = (p, i) => `<div class="pz"><div class="lbl"><span class="n">${i + 1}</span><span>${esc(prompt(p))}</span><span class="elo">${esc(p.rating)}</span></div>` +
    `<img src="${boardDataUrl(p.fen)}" alt=""><div class="ans"></div></div>`;
  const body = pages.map((pg, k) => `<section class="page"><div class="grid">${pg.map((p, j) => cell(p, k * 9 + j)).join('')}</div></section>`).join('');
  const sol = solutions ? `<section class="sol"><h2>Soluciones</h2><table><thead><tr><th>Nº</th><th>Turno</th><th>Solución</th></tr></thead><tbody>` +
    items.map((p, i) => `<tr><td>${i + 1}</td><td>${p.turn === 'w' ? 'Blancas' : 'Negras'}</td><td>${esc(L.solutionText(p.fen, p.solution))}</td></tr>`).join('') +
    '</tbody></table></section>' : '';
  return `<head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header class="head"><img src="../../shared/logo.png" alt=""><div><div class="brand">che<em>dex</em></div><h1>${esc(title)}</h1></div>
<div class="meta"><b>${fmtDate(date)}</b><br>${items.length} ejercicios</div></header>
<p class="sub"><span>Nombre: <b>${student ? esc(student) : '____________________________'}</b></span><span>Escribe la mejor jugada debajo de cada tablero.</span></p>
${body}${sol}</body>`;
}

module.exports = { boardSvg, boardDataUrl, sheetHtml, prompt, slug };

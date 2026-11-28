// Chedex · PDF común de las herramientas (CRM, Torneos): esc(), estilos A4 base y HTML → PDF en una ventana oculta.
// page.html está dos carpetas por debajo de src/: las rutas ../../shared/… de fuentes y logo valen igual que antes.

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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

// HTML → PDF con una ventana oculta (sesión sin red de la herramienta que llama). Devuelve el Buffer del PDF.
async function toPdf(html, partition) {
  const { BrowserWindow } = require('electron');
  const path = require('path');
  const win = new BrowserWindow({ show: false, webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await win.loadFile(path.join(__dirname, 'page.html'));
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

module.exports = { esc, CSS, toPdf };

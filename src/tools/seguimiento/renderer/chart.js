// Seguimiento: gráfica de ELO en SVG propio (sin librerías). Devuelve un texto SVG que solo contiene números y fechas.
// La usan la interfaz (window.SeguimientoChart) y el informe PDF (require). theme: 'dark' (pantalla) | 'light' (papel).
(function (root) {
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
  const label = (iso) => `${+iso.slice(8, 10)} ${MES[+iso.slice(5, 7) - 1]} ${iso.slice(2, 4)}`;
  const r1 = (n) => Math.round(n * 10) / 10;
  let uid = 0;

  function chartSvg(points, { width = 640, height = 240, mini = false, theme = 'dark' } = {}) {
    const C = theme === 'light'
      ? { grid: '#e9e7e0', text: '#6b6d73', bg: '#ffffff' }
      : { grid: '#22252b', text: '#9a9ca3', bg: '#121316' };
    const fs = Math.max(11, Math.round(width / 66)); // rótulos legibles al escalar la gráfica al ancho del panel
    const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="DM Sans, Segoe UI, sans-serif" role="img"`;
    const pts = Array.isArray(points) ? points : [];
    if (!pts.length) {
      return mini
        ? `${head} aria-label="Sin datos"><line x1="2" y1="${height / 2}" x2="${width - 2}" y2="${height / 2}" stroke="${C.grid}" stroke-width="2" stroke-dasharray="4 4"/></svg>`
        : `${head} aria-label="Sin datos"><rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="none" stroke="${C.grid}" stroke-dasharray="5 5"/>` +
          `<text x="${width / 2}" y="${height / 2 + 5}" text-anchor="middle" font-size="${fs + 2}" fill="${C.text}">Sin datos en este periodo</text></svg>`;
    }
    const pad = mini ? { l: 2, r: 4, t: 4, b: 4 } : { l: fs * 4, r: 16, t: 14, b: fs * 2.4 };
    const w = width - pad.l - pad.r, h = height - pad.t - pad.b;
    const xs = pts.map((p) => day(p.date)), ys = pts.map((p) => p.rating);
    const x0 = xs[0], x1 = xs[xs.length - 1];
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    const extra = Math.max(10, (y1 - y0) * 0.12);
    y0 -= extra; y1 += extra;
    const X = (x) => r1(pad.l + (x1 === x0 ? w / 2 : ((x - x0) / (x1 - x0)) * w));
    const Y = (y) => r1(pad.t + (1 - (y - y0) / (y1 - y0)) * h);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(xs[i])} ${Y(p.rating)}`).join(' ');
    const id = 'segfill' + ++uid;
    const area = pts.length > 1 ? `<path d="${line} L${X(x1)} ${pad.t + h} L${X(x0)} ${pad.t + h} Z" fill="url(#${id})"/>` : '';
    const last = pts[pts.length - 1];
    let axes = '';
    if (!mini) {
      const step = [10, 20, 25, 50, 100, 200, 250, 500].find((s) => (y1 - y0) / s <= 5) || 1000;
      for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) {
        axes += `<line x1="${pad.l}" x2="${width - pad.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${C.grid}"/>` +
          `<text x="${pad.l - 8}" y="${Y(v) + 4}" text-anchor="end" font-size="${fs}" fill="${C.text}">${v}</text>`;
      }
      axes += `<text x="${pad.l}" y="${height - fs * 0.7}" font-size="${fs}" fill="${C.text}">${label(pts[0].date)}</text>`;
      if (pts.length > 1) axes += `<text x="${width - pad.r}" y="${height - fs * 0.7}" text-anchor="end" font-size="${fs}" fill="${C.text}">${label(last.date)}</text>`;
    }
    return `${head} aria-label="Evolución del ELO: ${pts.length} puntos, último ${last.rating}">` +
      `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ee7b30" stop-opacity="${mini ? 0.25 : 0.32}"/><stop offset="1" stop-color="#ee7b30" stop-opacity="0"/></linearGradient></defs>` +
      axes + area +
      `<path d="${line}" fill="none" stroke="#ee7b30" stroke-width="${mini ? 1.8 : 2.4}" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<circle cx="${X(x1)}" cy="${Y(last.rating)}" r="${mini ? 2.6 : 4.5}" fill="#ee7b30" stroke="${C.bg}" stroke-width="${mini ? 1.2 : 2}"/></svg>`;
  }

  const api = { chartSvg };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SeguimientoChart = api;
})(typeof window !== 'undefined' ? window : globalThis);

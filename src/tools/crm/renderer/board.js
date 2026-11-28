// CRM: tablero pequeño de una tarea. La FEN la valida/obtiene el proceso principal (carousel/position.js vía window.crm.position).
(function () {
  const COLORS = { light: '#454c58', dark: '#1f242d', frame: '#2a303a' }; // tablero «noche» de board-video
  const pieces = {};
  const ready = Promise.all(['w', 'b'].flatMap((c) => ['K', 'Q', 'R', 'B', 'N', 'P'].map((p) => {
    const img = new Image();
    img.src = `../../board-video/renderer/pieces/${c + p}.svg`;
    pieces[c + p] = img;
    return img.decode().catch(() => {});
  })));
  const cache = new Map(); // texto → Promise<{ ok, fen, error }>

  function resolve(text) {
    if (!cache.has(text)) {
      cache.set(text, Promise.resolve(window.crm.position(text)).catch((e) => ({ ok: false, error: e.message })));
      if (cache.size > 500) cache.delete(cache.keys().next().value);
    }
    return cache.get(text);
  }

  function draw(canvas, fen) {
    const size = canvas.clientWidth || 150, k = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(size * k);
    const ctx = canvas.getContext('2d');
    ctx.scale(k, k);
    const sq = size / 8;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      ctx.fillStyle = (f + 7 - r) % 2 ? COLORS.light : COLORS.dark;
      ctx.fillRect(f * sq, r * sq, sq, sq);
    }
    fen.split(' ')[0].split('/').forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { f += Number(ch); continue; }
        const img = pieces[(ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase()];
        if (img && img.naturalWidth) ctx.drawImage(img, f * sq, r * sq, sq, sq);
        f++;
      }
    });
  }

  // Devuelve un elemento que se rellena solo: tablero, o texto si no hay posición o no es válida.
  function mini(text, label) {
    const box = document.createElement('div');
    box.className = 'mini';
    if (!text) { box.classList.add('empty'); box.textContent = 'Sin tablero'; return box; }
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label || 'Posición de la tarea');
    box.append(canvas);
    Promise.all([resolve(text), ready]).then(([r]) => {
      if (r && r.ok) requestAnimationFrame(() => draw(canvas, r.fen));
      else { box.classList.add('empty', 'bad'); box.textContent = (r && r.error) || 'Posición no válida'; }
    });
    return box;
  }

  window.CrmBoard = { mini, resolve };
})();

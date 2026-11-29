// Utilidades comunes del proceso principal (sin Electron, se prueban con node).
// crm/logic.js, torneos/logic.js y seguimiento/lichess.js también corren en la ventana (<script>) y conservan su propio todayISO.
const pad = (n) => String(n).padStart(2, '0');

// Fecha local AAAA-MM-DD.
const todayISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// «Ana Pérez» → «ana-perez» (máx. 40), o `fallback` si queda vacío. Espera un texto (no convierte).
const slug = (s, fallback = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || fallback;

module.exports = { todayISO, slug };

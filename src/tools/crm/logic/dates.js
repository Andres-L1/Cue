// CRM · lógica: fechas locales 'YYYY-MM-DD' y horas 'HH:MM'. Parte de ../logic.js (ver core.js).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});
  const { pad } = P ? P.core : require('./core');

  // ---------- Fechas (aritmética en días UTC para no depender del huso ni del cambio de hora) ----------
  function isDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }
  const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(typeof s === 'string' ? s : '');
  const toUTC = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const fromUTC = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  const todayISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (iso, n) => fromUTC(toUTC(iso) + n * 864e5);
  const dayDiff = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5); // b − a en días
  const weekStart = (iso) => addDays(iso, -((new Date(toUTC(iso)).getUTCDay() + 6) % 7)); // lunes
  const weekDays = (iso) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(iso), i));
  const monthOf = (iso) => iso.slice(0, 7);
  // Semanas (lunes a domingo) que cubren el mes de `iso`: [[{ date, inMonth }, ×7], …]
  function monthGrid(iso) {
    const first = monthOf(iso) + '-01';
    const weeks = [];
    for (let start = weekStart(first); weeks.length === 0 || monthOf(start) === monthOf(first); start = addDays(start, 7)) {
      weeks.push(weekDays(start).map((date) => ({ date, inMonth: monthOf(date) === monthOf(first) })));
    }
    return weeks;
  }
  const inRange = (d, from, to) => (!from || d >= from) && (!to || d <= to);
  const byDateTime = (a, b) => (a.date + a.time < b.date + b.time ? -1 : a.date + a.time > b.date + b.time ? 1 : 0);

  const api = { isDate, isTime, toUTC, fromUTC, todayISO, addDays, dayDiff, weekStart, weekDays, monthOf, monthGrid, inRange, byDateTime };
  if (P) P.dates = api; else module.exports = api;
})(this);

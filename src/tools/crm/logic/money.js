// CRM · lógica: importes en céntimos enteros. Parte de ../logic.js (ver core.js).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});
  const { pad } = P ? P.core : require('./core');

  // ---------- Dinero ----------
  // '45', '45,5', '45.50', '1.234,56' → céntimos; texto no válido → null.
  function parseEuros(text) {
    let s = String(text == null ? '' : text).replace(/[€\s]/g, '');
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    const [e, c = ''] = s.split('.');
    const cents = Number(e) * 100 + Number((c + '00').slice(0, 2));
    return Number.isSafeInteger(cents) ? cents : null;
  }
  function formatEuros(cents, currency = '€') {
    const n = Math.round(Number(cents) || 0), neg = n < 0, a = Math.abs(n);
    const euros = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${neg ? '−' : ''}${euros},${pad(a % 100)} ${currency}`;
  }

  const api = { parseEuros, formatEuros };
  if (P) P.money = api; else module.exports = api;
})(this);

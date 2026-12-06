// Lógica pura del launcher (sin DOM): estado del botón principal, textos de actualización y acceso, novedades.
// Se carga en la ventana (window.LauncherLogic) y en node para los tests.
(function (root) {
  const LOCK = {
    none: 'vincula tu cuenta de Chedex',
    revoked: 'tu acceso ya no está activo',
    offline: 'no se ha podido comprobar en 72 h',
  };
  const OPEN_ERROR = 'No se ha podido abrir la herramienta.';

  // «v1.7.5 · al día» solo cuando el updater ha dicho que no hay nada nuevo; si no se sabe, solo la versión.
  const verLine = (version, upd) => (version ? `v${version}${upd === 'none' ? ' · al día' : ''}` : '');
  const updLine = (upd) => (upd === 'available' || upd === 'downloading' ? 'Actualización pendiente'
    : upd === 'error' ? 'Error al actualizar · se reintentará' : '');

  // phase: 'idle' | 'busy' | 'error'. action: qué hace el botón al pulsarlo.
  function cta({ locked, reason, phase, error, version, upd }) {
    if (locked) return { label: 'Vincular cuenta', arrow: false, tone: 'bad', action: 'link', line: `Sin acceso: ${LOCK[reason] || LOCK.none}` };
    if (phase === 'busy') return { label: 'Abriendo…', arrow: false, tone: 'ok', action: 'none', line: 'Abriendo la herramienta…' };
    if (phase === 'error') return { label: 'Reintentar', arrow: false, tone: 'bad', action: 'launch', line: error || OPEN_ERROR };
    return { label: 'Iniciar', arrow: true, tone: 'ok', action: 'launch', line: verLine(version, upd) };
  }

  // Megabytes (base 1024, como ChedexUI.fmt.size) con coma decimal.
  const mb = (b) => (b / 1048576).toFixed(1).replace('.', ',');
  const sizeText = (b) => (b > 0 ? `${mb(b)} MB` : '');
  // «12,3 / 80,1 MB · 2,4 MB/s»; sin total conocido, nada (no se inventa).
  function progressText({ transferred, total, bytesPerSecond } = {}) {
    if (!(total > 0)) return '';
    return `${mb(transferred || 0)} / ${mb(total)} MB${bytesPerSecond > 0 ? ` · ${mb(bytesPerSecond)} MB/s` : ''}`;
  }

  function ago(ms) {
    const m = Math.floor(ms / 60000);
    if (!(m >= 1)) return 'hace un momento';
    if (m < 60) return `hace ${m} min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.floor(h / 24);
    return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
  }

  // Estado de acceso para el indicador de la barra lateral (misma semántica que access.decide).
  function accessView(s, now) {
    const when = s.lastCheck ? `comprobado ${ago(now - s.lastCheck)}` : '';
    if (s.state === 'ok') return s.offline ? { tone: 'warn', text: 'Sin conexión: se comprobará', when } : { tone: 'ok', text: 'Acceso activo', when };
    if (s.reason === 'revoked') return { tone: 'bad', text: 'Acceso retirado', when };
    if (s.reason === 'offline') return { tone: 'bad', text: 'Sin conexión: acceso en pausa', when };
    return { tone: 'bad', text: 'Sin vincular', when: '' };
  }

  // Novedades: se muestran una vez cuando la versión instalada no es la última vista.
  const shouldShowNews = (seen, version, entries) => Boolean(version && entries && entries.length && seen !== version);

  // Grupos de la barra lateral, en orden: lo de clientes, lo de profesores y, al final, lo que solo ve el admin.
  const GROUPS = [
    { label: 'Contenido', test: (r) => r.includes('cliente') },
    { label: 'Profesores', test: (r) => r.includes('profesor') },
    { label: 'Herramientas', test: () => true },
  ];
  const groupOf = (t) => GROUPS.findIndex((g) => g.test(t.roles || []));

  const api = { GROUPS, groupOf, cta, verLine, updLine, sizeText, progressText, ago, accessView, shouldShowNews };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LauncherLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);

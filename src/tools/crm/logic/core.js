// CRM · lógica: constantes y utilidades comunes. Parte de ../logic.js (fachada): en Node por require, en la ventana por <script>
// (cada parte se cuelga de window.CrmLogicParts y la fachada lo retira al montar window.CrmLogic).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});

  const VERSION = 1;
  const KINDS = ['students', 'lessons', 'payments', 'tasks', 'plans'];
  const STATUSES = ['programada', 'hecha', 'cancelada'];
  const TASK_KINDS = ['posicion', 'partida'];
  // notifyMinutes (v1.5.1): archivos antiguos sin el campo toman el valor por defecto; no cambia VERSION.
  // stallDays (v1.5.2): días sin cambios en el plan de estudio para considerar estancado a un alumno.
  const DEFAULT_SETTINGS = { teacher: '', currency: '€', reminderDays: 21, lowBalance: 1, notifyMinutes: 10, stallDays: 30 };
  const SERIES_MAX = 52;
  const TOPIC_STATUSES = ['pendiente', 'en curso', 'dominado'];
  const TOPICS_MAX = 300;

  const fail = (msg) => { throw new Error(msg); };
  const pad = (n) => String(n).padStart(2, '0');

  const api = { VERSION, KINDS, STATUSES, TASK_KINDS, DEFAULT_SETTINGS, SERIES_MAX, TOPIC_STATUSES, TOPICS_MAX, fail, pad };
  if (P) P.core = api; else module.exports = api;
})(this);

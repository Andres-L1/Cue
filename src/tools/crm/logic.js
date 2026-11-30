// CRM: lógica pura (sin Electron ni DOM). La usan el proceso principal y la interfaz (<script src="../logic.js">).
// Importes en céntimos enteros; fechas locales 'YYYY-MM-DD' y horas 'HH:MM'. Errores en español (Error.message).
// Fachada: el código está en logic/*.js. En Node se cargan con require; en la ventana, renderer/index.html carga antes
// cada parte con <script> en orden de dependencias (core, dates, money, validate, series, plans, mutations, reports, notices).
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const P = node ? null : root.CrmLogicParts;
  const part = (name) => (node ? require('./logic/' + name) : P[name]);
  const { VERSION, STATUSES, TASK_KINDS, DEFAULT_SETTINGS, SERIES_MAX, TOPIC_STATUSES } = part('core');
  const { isDate, isTime, todayISO, addDays, dayDiff, weekStart, weekDays, monthGrid, inRange } = part('dates');
  const { parseEuros, formatEuros } = part('money');
  const { empty, migrate, normalize, parseBackup } = part('validate');
  const { isoWeekday, planSeries, planRepeat, seriesFollowing } = part('series');
  const { PLAN_TEMPLATES, planFromTemplate, newPlanTopics, topicCounts, planProgress, nextTopic, stalledStudents, nextTopics } = part('plans');
  const { applyMutation } = part('mutations');
  const { balances, balance, lowBalanceStudents, lessonsBetween, stats, reminders, gestionReport, progresoReport, receiptInfo } = part('reports');
  const { todaySummary, dueNotices } = part('notices');

  const api = {
    VERSION, STATUSES, TASK_KINDS, DEFAULT_SETTINGS, SERIES_MAX,
    TOPIC_STATUSES, PLAN_TEMPLATES, planFromTemplate, newPlanTopics, topicCounts, planProgress, nextTopic, stalledStudents, nextTopics,
    isoWeekday, planSeries, planRepeat, seriesFollowing, receiptInfo, todaySummary, dueNotices,
    isDate, isTime, todayISO, addDays, dayDiff, weekStart, weekDays, monthGrid, inRange,
    parseEuros, formatEuros,
    empty, migrate, normalize, parseBackup, applyMutation,
    balances, balance, lowBalanceStudents, lessonsBetween, stats, reminders,
    gestionReport, progresoReport,
  };
  if (node) module.exports = api;
  else { root.CrmLogic = api; delete root.CrmLogicParts; } // las partes solo sirven para montar CrmLogic
})(this);

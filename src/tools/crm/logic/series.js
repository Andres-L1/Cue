// CRM · lógica: clases recurrentes (series semanales). Parte de ../logic.js (ver core.js).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});
  const { SERIES_MAX, fail } = P ? P.core : require('./core');
  const { isTime, toUTC, addDays, byDateTime } = P ? P.dates : require('./dates');
  const { text, int, date, obj } = P ? P.validate : require('./validate');

  // ---------- Clases recurrentes (v1.5.1) ----------
  // Una serie se guarda como clases concretas con el mismo seriesId (no hay «regla» guardada, el archivo sigue en versión 1).
  const isoWeekday = (iso) => ((new Date(toUTC(iso)).getUTCDay() + 6) % 7) + 1; // lunes 1 … domingo 7
  // spec = { studentId, weekdays: [1..7], time, minutes, start, until? | count?, note? }
  // → { dates (clases nuevas), skipped (ya existía una clase del alumno a esa fecha y hora), truncated (fin por fecha recortado a 52), item }
  // count y el máximo de 52 cuentan las fechas de la serie, también las que ya existían.
  function planSeries(data, spec) {
    obj(spec);
    if (!data.students.some((s) => s.id === spec.studentId)) fail('Elige un alumno.');
    const days = Array.isArray(spec.weekdays) ? [...new Set(spec.weekdays.map(Number))] : [];
    if (!days.length || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) fail('Elige al menos un día de la semana.');
    if (!isTime(spec.time)) fail('La hora de la clase no es válida (HH:MM).');
    const minutes = int(spec.minutes, 1, 600, 'La duración (minutos)', 60);
    const start = date(spec.start, 'de inicio');
    const byCount = spec.until == null || spec.until === '';
    const count = byCount ? int(spec.count, 1, SERIES_MAX, 'El número de clases') : SERIES_MAX;
    const until = byCount ? null : date(spec.until, 'de fin');
    if (until && until < start) fail('La fecha de fin es anterior a la de inicio.');
    const taken = new Set(data.lessons.filter((l) => l.studentId === spec.studentId).map((l) => l.date + ' ' + l.time));
    const dates = [], skipped = [];
    let truncated = false;
    for (let d = start; !until || d <= until; d = addDays(d, 1)) {
      if (!days.includes(isoWeekday(d))) continue;
      if (dates.length + skipped.length >= count) { truncated = !byCount; break; }
      (taken.has(d + ' ' + spec.time) ? skipped : dates).push(d);
    }
    return { dates, skipped, truncated, item: { studentId: spec.studentId, time: spec.time, minutes, note: text(spec.note, 2000, 'la nota de la clase') } };
  }
  // La clase y las siguientes de su serie (por fecha y hora), incluida ella. Sin serie: solo ella.
  function seriesFollowing(data, lesson) {
    if (!lesson.seriesId) return [lesson];
    const k = lesson.date + lesson.time;
    return data.lessons.filter((l) => l.seriesId === lesson.seriesId && l.date + l.time >= k).sort(byDateTime);
  }

  const api = { isoWeekday, planSeries, seriesFollowing };
  if (P) P.series = api; else module.exports = api;
})(this);

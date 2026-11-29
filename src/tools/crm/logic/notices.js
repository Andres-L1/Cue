// CRM · lógica: avisos del sistema (resumen del día y avisos antes de cada clase). Parte de ../logic.js (ver core.js).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});
  const { pad } = P ? P.core : require('./core');
  const { todayISO, addDays, byDateTime } = P ? P.dates : require('./dates');

  // ---------- Avisos del sistema (v1.5.1) ----------
  // Hora local de la clase: new Date(a, m, d, h, min) aplica el horario de verano/invierno de ese día.
  const lessonStart = (l) => new Date(+l.date.slice(0, 4), +l.date.slice(5, 7) - 1, +l.date.slice(8, 10), +l.time.slice(0, 2), +l.time.slice(3, 5));
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  // Resumen de las clases programadas que quedan hoy (null si no hay). Sin datos de contacto.
  function todaySummary(data, now = new Date()) {
    const today = todayISO(now), hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`, name = {};
    for (const s of data.students) name[s.id] = s.name;
    const list = data.lessons.filter((l) => l.date === today && l.status === 'programada' && l.time >= hm).sort(byDateTime);
    if (!list.length) return null;
    const shown = list.slice(0, 5).map((l) => `${l.time} ${name[l.studentId] || 'Alumno'}`).join(', ');
    return { count: list.length, title: `Hoy tienes ${count(list.length, 'clase', 'clases')}`, body: shown + (list.length > 5 ? ` y ${list.length - 5} más.` : '.') };
  }
  // Clases programadas que empiezan dentro de settings.notifyMinutes y no se han avisado (sent: Set de claves). 0 = sin avisos.
  // La clave incluye fecha y hora: si la clase se cambia de hora, se vuelve a avisar.
  function dueNotices(data, now = new Date(), sent = new Set()) {
    const min = data.settings.notifyMinutes;
    if (!min) return [];
    const t = now.getTime(), today = todayISO(now), tomorrow = addDays(today, 1), name = {};
    for (const s of data.students) name[s.id] = s.name;
    return data.lessons.filter((l) => l.status === 'programada' && (l.date === today || l.date === tomorrow)).sort(byDateTime).flatMap((l) => {
      const key = `${l.id}@${l.date}T${l.time}`, start = lessonStart(l).getTime();
      if (sent.has(key) || t < start - min * 6e4 || t >= start) return [];
      const left = Math.max(1, Math.ceil((start - t) / 6e4));
      return [{ key, title: `Clase a las ${l.time}`, body: `${name[l.studentId] || 'Alumno'} · ${l.minutes} min · empieza en ${count(left, 'minuto', 'minutos')}.` }];
    });
  }

  const api = { todaySummary, dueNotices };
  if (P) P.notices = api; else module.exports = api;
})(this);

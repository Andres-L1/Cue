// CRM · lógica: cálculos (saldos, cuadro de mando, recordatorios), informes y recibo. Parte de ../logic.js (ver core.js).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});
  const { fail, pad } = P ? P.core : require('./core');
  const { todayISO, addDays, dayDiff, weekDays, monthOf, inRange, byDateTime } = P ? P.dates : require('./dates');
  const { stalledStudents, nextTopics } = P ? P.plans : require('./plans');

  // ---------- Cálculos ----------
  // Saldo = clases compradas − clases hechas. charged = total cobrado (céntimos).
  function balances(data) {
    const b = {};
    for (const s of data.students) b[s.id] = { paid: 0, done: 0, balance: 0, charged: 0 };
    for (const p of data.payments) if (b[p.studentId]) { b[p.studentId].paid += p.lessons; b[p.studentId].charged += p.amount; }
    for (const l of data.lessons) if (l.status === 'hecha' && b[l.studentId]) b[l.studentId].done++;
    for (const k in b) b[k].balance = b[k].paid - b[k].done;
    return b;
  }
  const balance = (data, sid) => balances({ ...data, students: data.students.filter((s) => s.id === sid) })[sid] || null;

  // Saldo bajo: activo, con alguna clase ya dada y saldo ≤ lowBalance (un alumno recién dado de alta no avisa).
  function lowBalanceStudents(data, b = balances(data)) {
    return data.students.filter((s) => s.active && b[s.id].done > 0 && b[s.id].balance <= data.settings.lowBalance)
      .map((s) => ({ studentId: s.id, name: s.name, balance: b[s.id].balance }));
  }
  function lessonsBetween(data, from, to, studentId) {
    return data.lessons.filter((l) => inRange(l.date, from, to) && (!studentId || l.studentId === studentId)).sort(byDateTime);
  }

  // Cuadro de mando. Las clases canceladas no cuentan en hoy/semana.
  function stats(data, today = todayISO()) {
    const month = monthOf(today), week = weekDays(today);
    let monthIncome = 0, monthMinutes = 0, lessonsWeek = 0;
    const lessonsToday = [], upcoming = [];
    for (const p of data.payments) if (monthOf(p.date) === month) monthIncome += p.amount;
    for (const l of data.lessons) {
      if (l.status === 'hecha' && monthOf(l.date) === month) monthMinutes += l.minutes;
      if (l.status === 'cancelada') continue;
      if (l.date === today) lessonsToday.push(l);
      if (l.date >= week[0] && l.date <= week[6]) lessonsWeek++;
      if (l.status === 'programada' && l.date >= today) upcoming.push(l);
    }
    return {
      activeStudents: data.students.filter((s) => s.active).length,
      monthIncome, monthMinutes, monthHours: Math.round(monthMinutes / 6) / 10,
      lessonsToday: lessonsToday.sort(byDateTime), lessonsWeek,
      upcoming: upcoming.sort(byDateTime).slice(0, 10),
      lowBalance: lowBalanceStudents(data),
      nextTopics: nextTopics(data), stalled: stalledStudents(data, today), // v1.5.2
    };
  }

  // Recordatorios (calculados, no se guardan):
  //  · sin-clase: activo, sin clase hecha en los últimos reminderDays días (contando desde el alta) ni programada en los próximos.
  //  · saldo-bajo: ver lowBalanceStudents.
  //  · estancado (v1.5.2): ver stalledStudents.
  //  · sin-marcar: clase programada con fecha ya pasada.
  function reminders(data, today = todayISO()) {
    const N = data.settings.reminderDays, out = [];
    const last = {}, next = {}, name = {};
    for (const s of data.students) name[s.id] = s.name;
    for (const l of data.lessons) {
      if (l.status === 'hecha' && l.date <= today && !(last[l.studentId] >= l.date)) last[l.studentId] = l.date;
      if (l.status === 'programada' && l.date >= today && l.date <= addDays(today, N)) next[l.studentId] = true;
    }
    for (const s of data.students) {
      if (!s.active || next[s.id]) continue;
      const ref = last[s.id] && last[s.id] > s.createdAt ? last[s.id] : s.createdAt;
      const days = dayDiff(ref, today);
      if (days >= N) out.push({ type: 'sin-clase', studentId: s.id, text: `${s.name}: ${last[s.id] ? `sin clases desde hace ${days} días` : 'todavía sin ninguna clase'} y nada programado.` });
    }
    for (const x of lowBalanceStudents(data)) {
      out.push({ type: 'saldo-bajo', studentId: x.studentId, text: `${x.name}: saldo de ${x.balance} ${Math.abs(x.balance) === 1 ? 'clase' : 'clases'}.` });
    }
    for (const x of stalledStudents(data, today)) {
      out.push({ type: 'estancado', studentId: x.studentId, days: x.days, text: `${x.name}: plan de estudio sin cambios desde hace ${x.days} días.` });
    }
    for (const l of data.lessons.slice().sort(byDateTime)) {
      if (l.status === 'programada' && l.date < today) {
        out.push({ type: 'sin-marcar', studentId: l.studentId, lessonId: l.id, date: l.date, text: `${name[l.studentId] || 'Alumno'}: la clase del ${l.date} a las ${l.time} sigue sin marcar.` });
      }
    }
    return out;
  }

  // ---------- Informes (datos; el HTML lo hace report.js) ----------
  function gestionReport(data, from, to) {
    const b = balances(data);
    const rows = data.students.slice().sort((x, y) => x.name.localeCompare(y.name, 'es')).map((s) => ({
      name: s.name, level: s.level, active: s.active,
      done: data.lessons.filter((l) => l.studentId === s.id && l.status === 'hecha' && inRange(l.date, from, to)).length,
      balance: b[s.id].balance, charged: b[s.id].charged,
      income: data.payments.filter((p) => p.studentId === s.id && inRange(p.date, from, to)).reduce((t, p) => t + p.amount, 0),
    }));
    const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
    return { from, to, rows, totals: { done: sum('done'), charged: sum('charged'), income: sum('income') } };
  }
  function progresoReport(data, studentId, from, to) {
    const s = data.students.find((x) => x.id === studentId) || fail('El alumno no existe.');
    const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    return {
      from, to, student: s, balance: balance(data, studentId),
      notes: s.notes.filter((n) => inRange(n.date, from, to)).sort(byDate),
      lessons: lessonsBetween(data, from, to, studentId).filter((l) => l.status === 'hecha'),
      payments: data.payments.filter((p) => p.studentId === studentId && inRange(p.date, from, to)).sort(byDate),
      tasks: data.tasks.flatMap((t) => t.assigned.filter((a) => a.studentId === studentId && inRange(a.date, from, to))
        .map((a) => ({ title: t.title, kind: t.kind, note: t.note, date: a.date, done: a.done }))).sort(byDate),
    };
  }

  // Recibo informativo de un cobro: nº derivado (fecha + orden entre los cobros de ese día, en el orden del archivo)
  // y saldo del alumno tras ese cobro (clases pagadas hasta él − clases hechas hasta su fecha). No guarda nada.
  function receiptInfo(data, paymentId) {
    const p = data.payments.find((x) => x.id === paymentId) || fail('Ese cobro ya no existe.');
    const s = data.students.find((x) => x.id === p.studentId) || fail('El alumno no existe.');
    const idx = data.payments.indexOf(p);
    const number = `${p.date.replace(/-/g, '')}-${pad(data.payments.filter((x) => x.date === p.date).indexOf(p) + 1)}`;
    const paid = data.payments.reduce((t, x, i) => t + (x.studentId === p.studentId && (x.date < p.date || (x.date === p.date && i <= idx)) ? x.lessons : 0), 0);
    const done = data.lessons.filter((l) => l.studentId === p.studentId && l.status === 'hecha' && l.date <= p.date).length;
    return { number, payment: p, student: s, teacher: data.settings.teacher, balanceAfter: paid - done };
  }

  const api = { balances, balance, lowBalanceStudents, lessonsBetween, stats, reminders, gestionReport, progresoReport, receiptInfo };
  if (P) P.reports = api; else module.exports = api;
})(this);

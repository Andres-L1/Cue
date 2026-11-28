// CRM: exportar la agenda a calendario (.ics, RFC 5545). Puro (se prueba con node).
// Hora «flotante» (sin zona): la clase de las 18:00 sale a las 18:00 en el calendario de quien la importe, sin VTIMEZONE.
// UID estable por clase para que volver a importar actualice en vez de duplicar. Sin datos de contacto ni notas.
const L = require('./logic');

const STATUS = { programada: 'CONFIRMED', hecha: 'CONFIRMED', cancelada: 'CANCELLED' };

// TEXT de RFC 5545 §3.3.11: \ ; , y saltos de línea.
const escText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');

// Pliega a ≤ 75 octetos por línea (§3.1) sin partir caracteres UTF-8; las continuaciones empiezan por un espacio.
function fold(line) {
  const out = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > 75) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
}

const stamp = (iso, hm) => iso.replace(/-/g, '') + 'T' + hm.replace(':', '') + '00';
// Fin = inicio + minutos, en aritmética de calendario (hora flotante: no hay cambio de hora que aplicar).
function end(l) {
  const total = +l.time.slice(0, 2) * 60 + +l.time.slice(3, 5) + l.minutes;
  const day = L.addDays(l.date, Math.floor(total / 1440)), m = total % 1440;
  return stamp(day, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
}

// opts del renderer (datos no fiables): { from?, to?, studentId? }. Vacío = próximos 90 días desde hoy.
function checkOpts(o, data, today = L.todayISO()) {
  const opts = o && typeof o === 'object' ? o : {};
  const from = opts.from || today, to = opts.to || (opts.from ? '' : L.addDays(today, 90));
  if (!L.isDate(from) || (to && !L.isDate(to))) throw new Error('Las fechas del periodo no son válidas.');
  if (to && from > to) throw new Error('La fecha de inicio es posterior a la de fin.');
  if (to && L.dayDiff(from, to) > 3660) throw new Error('El periodo es demasiado largo (máx. 10 años).');
  if (opts.studentId && !data.students.some((s) => s.id === opts.studentId)) throw new Error('El alumno no existe.');
  return { from, to, studentId: opts.studentId || '' };
}

// → { text, count }. now = fecha de generación (DTSTAMP, en UTC).
function buildIcs(data, { from, to, studentId }, now = new Date()) {
  const name = {};
  for (const s of data.students) name[s.id] = s.name;
  const dtstamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lessons = L.lessonsBetween(data, from, to, studentId);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Chedex//CRM Launcher//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Clases (Chedex CRM)'];
  for (const l of lessons) {
    lines.push('BEGIN:VEVENT', `UID:${l.id}@crm.chedex.app`, `DTSTAMP:${dtstamp}`, `DTSTART:${stamp(l.date, l.time)}`, `DTEND:${end(l)}`,
      `SUMMARY:${escText(`Clase · ${name[l.studentId] || 'Alumno'}`)}`, `STATUS:${STATUS[l.status]}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return { text: lines.map(fold).join('\r\n') + '\r\n', count: lessons.length };
}

const fileName = (today = L.todayISO()) => `chedex-agenda-${today}.ics`;

module.exports = { escText, fold, checkOpts, buildIcs, fileName };

// CRM · lógica: validación de registros (clean*) y lectura de archivos y copias completos. Parte de ../logic.js (ver core.js).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});
  const { VERSION, KINDS, STATUSES, TASK_KINDS, DEFAULT_SETTINGS, TOPIC_STATUSES, TOPICS_MAX, fail } = P ? P.core : require('./core');
  const { isDate, isTime, todayISO } = P ? P.dates : require('./dates');

  // ---------- Validación ----------
  function text(v, max, label, required) {
    const s = v == null ? '' : String(v).trim();
    if (required && !s) fail(`Falta ${label}.`);
    if (s.length > max) fail(`${label[0].toUpperCase() + label.slice(1)} es demasiado largo (máx. ${max} caracteres).`);
    return s;
  }
  function int(v, min, max, label, def) {
    if ((v == null || v === '') && def !== undefined) return def;
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    if (!Number.isInteger(n) || n < min || n > max) fail(`${label} debe ser un número entero entre ${min} y ${max}.`);
    return n;
  }
  function date(v, label, def) {
    if ((v == null || v === '') && def) return def;
    return isDate(v) ? v : fail(`La fecha ${label} no es válida (AAAA-MM-DD).`);
  }
  function id(v, ctx) {
    if (v == null || v === '') return ctx.newId ? ctx.newId() : fail('Falta el identificador.');
    return typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : fail('Identificador no válido.');
  }
  const oneOf = (v, list, label, def) => (v == null || v === '' ? def : list.includes(v) ? v : fail(`${label} no válido.`));
  function student(ctx, sid) {
    if (!ctx.studentIds.has(sid)) fail('El alumno no existe.');
    return sid;
  }
  function list(v, max, label) {
    if (v == null) return [];
    if (!Array.isArray(v)) fail(`${label} no válido.`);
    if (v.length > max) fail(`Demasiados elementos en ${label} (máx. ${max}).`);
    return v;
  }
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : fail('Datos no válidos.'));
  // Compatibilidad hacia delante (v1.5.1): cada limpiador devuelve { ...original, ...campos conocidos validados }, así que los
  // campos desconocidos (de una 1.5.x posterior que no sube version) se conservan tal cual y los conocidos se validan igual de estrictos.

  function cleanSettings(v) {
    const s = { ...DEFAULT_SETTINGS, ...obj(v || {}) };
    return {
      ...s,
      teacher: text(s.teacher, 120, 'el nombre del profesor'),
      currency: text(s.currency, 3, 'la moneda', true),
      reminderDays: int(s.reminderDays, 1, 365, 'Los días de recordatorio'),
      lowBalance: int(s.lowBalance, 0, 100, 'El aviso de saldo bajo'),
      notifyMinutes: int(s.notifyMinutes, 0, 240, 'El aviso antes de cada clase (minutos)'),
      stallDays: int(s.stallDays, 1, 365, 'Los días sin cambios en el plan'),
    };
  }
  function cleanStudent(v, ctx) {
    obj(v);
    let lichess = text(v.lichess, 60, 'el usuario de Lichess').replace(/^https?:\/\/(www\.)?lichess\.org\/@\//i, '').replace(/^@/, '');
    if (lichess && !/^[A-Za-z0-9_-]{2,30}$/.test(lichess)) fail('El usuario de Lichess no es válido.');
    const out = {
      ...v,
      id: id(v.id, ctx),
      name: text(v.name, 120, 'el nombre', true),
      lichess,
      level: text(v.level, 40, 'el nivel'),
      goals: text(v.goals, 2000, 'el texto de objetivos'),
      contact: text(v.contact, 200, 'el contacto'),
      notes: list(v.notes, 2000, 'las notas').map((n) => (obj(n), {
        ...n, id: id(n.id, ctx), date: date(n.date, 'de la nota', ctx.today), text: text(n.text, 5000, 'el texto de la nota', true),
      })),
      active: v.active !== false,
      createdAt: date(v.createdAt, 'de alta', ctx.today),
      ...(v.plan == null ? {} : { plan: cleanStudentPlan(v.plan, ctx) }),
    };
    if (v.plan == null) delete out.plan; // plan: null en un upsert quita el plan
    return out;
  }
  function cleanLesson(v, ctx) {
    obj(v);
    if (!isTime(v.time)) fail('La hora de la clase no es válida (HH:MM).');
    const out = {
      ...v,
      id: id(v.id, ctx), studentId: student(ctx, v.studentId), date: date(v.date, 'de la clase'), time: v.time,
      minutes: int(v.minutes, 1, 600, 'La duración (minutos)', 60),
      status: oneOf(v.status, STATUSES, 'Estado de la clase', 'programada'),
      note: text(v.note, 2000, 'la nota de la clase'),
    };
    // seriesId (opcional, v1.5.1): clase generada por una serie semanal. Los archivos antiguos no lo tienen.
    delete out.seriesId;
    if (v.seriesId != null && v.seriesId !== '') out.seriesId = id(v.seriesId, {});
    return out;
  }
  function cleanPayment(v, ctx) {
    obj(v);
    return {
      ...v,
      id: id(v.id, ctx), studentId: student(ctx, v.studentId), date: date(v.date, 'del cobro'),
      amount: int(v.amount, 0, 1e8, 'El importe (céntimos)'),
      lessons: int(v.lessons, 0, 1000, 'El número de clases', 0),
      note: text(v.note, 500, 'la nota del cobro'),
    };
  }
  function cleanTask(v, ctx) {
    obj(v);
    const link = text(v.link, 500, 'el enlace');
    if (link && !/^https?:\/\/\S+$/i.test(link)) fail('El enlace debe empezar por https://');
    const seen = new Set();
    return {
      ...v,
      id: id(v.id, ctx),
      title: text(v.title, 200, 'el título', true),
      kind: oneOf(v.kind, TASK_KINDS, 'Tipo de tarea', 'posicion'),
      fen: text(v.fen, 120, 'la FEN'),
      pgn: text(v.pgn, 100000, 'el PGN'),
      link,
      note: text(v.note, 2000, 'la nota de la tarea'),
      assigned: list(v.assigned, 5000, 'las asignaciones').map((a) => {
        obj(a);
        const sid = student(ctx, a.studentId);
        if (seen.has(sid)) fail('La tarea está asignada dos veces al mismo alumno.');
        seen.add(sid);
        return { ...a, studentId: sid, date: date(a.date, 'de asignación', ctx.today), done: a.done === true };
      }),
    };
  }
  // ---------- Plan de estudio (v1.5.2; campos opcionales, version sigue en 1) ----------
  // Lista de temas con ids únicos; cada tema pasa por `each` (los campos desconocidos se conservan).
  function topicList(v, ctx, each) {
    const seen = new Set();
    return list(v, TOPICS_MAX, 'los temas').map((t, i) => {
      let out;
      try {
        obj(t);
        out = { ...t, id: id(t.id, ctx), block: text(t.block, 80, 'el bloque', true), title: text(t.title, 200, 'el título del tema', true), ...each(t) };
      } catch (e) { fail(`Tema ${i + 1}: ${e.message}`); }
      if (seen.has(out.id)) fail(`Tema ${i + 1}: identificador repetido.`);
      seen.add(out.id);
      return out;
    });
  }
  // plans[]: { id, name, level, topics: [{ id, block, title, description }] }
  function cleanPlan(v, ctx) {
    obj(v);
    return {
      ...v,
      id: id(v.id, ctx),
      name: text(v.name, 120, 'el nombre del plan', true),
      level: text(v.level, 40, 'el nivel'),
      topics: topicList(v.topics, ctx, (t) => ({ description: text(t.description, 2000, 'la descripción') })),
    };
  }
  // student.plan: copia del plan { planId, name, topics: [{ id, block, title, status, note, updated, taskIds }] }.
  // planId puede apuntar a un plan ya borrado (borrar un plan no toca a los alumnos). Los taskIds deben existir en la biblioteca (al leer, los colgantes se descartan).
  function cleanStudentPlan(v, ctx) {
    obj(v);
    return {
      ...v,
      planId: id(v.planId, {}),
      name: text(v.name, 120, 'el nombre del plan', true),
      topics: topicList(v.topics, {}, (t) => {
        let tids = list(t.taskIds, 100, 'las tareas vinculadas');
        if (new Set(tids).size !== tids.length) fail('Tarea vinculada dos veces.');
        const known = (x) => ctx.taskIds && ctx.taskIds.has(x);
        // Al leer se descartan los vínculos colgantes (la 1.5.1 puede borrar tareas vinculadas); al escribir, error.
        if (ctx.dropDangling) tids = tids.filter(known);
        else for (const x of tids) if (!known(x)) fail('Tarea vinculada que no existe.');
        return {
          status: oneOf(t.status, TOPIC_STATUSES, 'Estado del tema', 'pendiente'),
          note: text(t.note, 2000, 'la nota del tema'),
          updated: date(t.updated, 'del tema', ctx.today),
          taskIds: tids.slice(),
        };
      }),
    };
  }

  const CLEAN = { students: cleanStudent, lessons: cleanLesson, payments: cleanPayment, tasks: cleanTask, plans: cleanPlan };
  const LABEL = { students: 'Alumno', lessons: 'Clase', payments: 'Cobro', tasks: 'Tarea', plans: 'Plan' };

  const empty = () => ({ version: VERSION, settings: { ...DEFAULT_SETTINGS }, students: [], lessons: [], payments: [], tasks: [], plans: [] });

  // Sube un archivo antiguo a la versión actual. Para una versión 2: añadir aquí el paso 1 → 2.
  function migrate(raw) {
    obj(raw);
    if (!Number.isInteger(raw.version) || raw.version < 1) fail('El archivo no es una copia del CRM de Chedex.');
    if (raw.version > VERSION) fail('La copia es de una versión más nueva del Launcher. Actualiza el Launcher para abrirla.');
    return raw;
  }

  // Valida un archivo o copia completos. No inventa ids: los datos guardados siempre los tienen.
  // Campos desconocidos (en la raíz y en cada registro) se conservan; solo version > 1 se rechaza como «más nueva».
  function normalize(raw, today = todayISO()) {
    const src = migrate(raw);
    // taskIds de los planes de alumnos: se comprueban contra los ids de la biblioteca (las tareas se validan después igualmente).
    const ctx = { today, dropDangling: true, studentIds: new Set(), taskIds:new Set(list(src.tasks, 1e6, 'tasks').map((t) => t && t.id)) };
    const out = { ...src, version: VERSION, settings: cleanSettings(src.settings) };
    for (const kind of KINDS) {
      const ids = new Set();
      out[kind] = list(src[kind], 1e6, kind).map((item, i) => {
        let clean;
        try { clean = CLEAN[kind](item, ctx); } catch (e) { fail(`${LABEL[kind]} ${i + 1}: ${e.message}`); }
        if (ids.has(clean.id)) fail(`${LABEL[kind]} ${i + 1}: identificador repetido.`);
        ids.add(clean.id);
        return clean;
      });
      if (kind === 'students') ctx.studentIds = ids;
    }
    return out;
  }

  // Texto de una copia (exportada o automática) → datos válidos. Errores claros para el usuario.
  function parseBackup(json, today) {
    let raw;
    try { raw = JSON.parse(String(json).replace(/^﻿/, '')); } catch { fail('El archivo no es una copia válida (JSON dañado).'); }
    return normalize(raw, today);
  }

  const api = { text, int, date, id, oneOf, student, list, obj, cleanSettings, cleanStudent, cleanLesson, cleanPayment, cleanTask, cleanPlan, cleanStudentPlan, CLEAN, LABEL, empty, migrate, normalize, parseBackup };
  if (P) P.validate = api; else module.exports = api;
})(this);

// CRM: lógica pura (sin Electron ni DOM). La usan el proceso principal y la interfaz (<script src="../logic.js">).
// Importes en céntimos enteros; fechas locales 'YYYY-MM-DD' y horas 'HH:MM'. Errores en español (Error.message).
(function (root) {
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

  // ---------- Plan de estudio (v1.5.2) ----------
  // Plantillas de fábrica. Los ids de tema son estables y únicos entre plantillas: al copiar una plantilla (o duplicar un plan)
  // los temas conservan su id, y así «Añadir los temas nuevos del plan» reconoce qué temas tiene ya cada alumno.
  const T = (id, block, title, description) => ({ id, block, title, description });
  const PLAN_TEMPLATES = [
    { key: 'principiante', name: 'Plan principiante', level: 'Principiante', topics: [
      T('pri-tac-1', 'Tácticas', 'La clavada', 'Clavada absoluta y relativa; cómo aprovecharla y cómo deshacerla.'),
      T('pri-tac-2', 'Tácticas', 'Ataque doble y horquilla', 'Una pieza ataca dos objetivos a la vez; horquillas de caballo y de peón.'),
      T('pri-tac-3', 'Tácticas', 'Ataque a la descubierta', 'Mover una pieza para destapar el ataque de otra; el jaque a la descubierta.'),
      T('pri-tac-4', 'Tácticas', 'Mates en una jugada', 'Mate del pasillo, mate con la dama apoyada y patrones básicos.'),
      T('pri-fin-1', 'Finales', 'Mate con dama y rey', 'Técnica de la caja para llevar al rey rival al borde sin ahogarlo.'),
      T('pri-fin-2', 'Finales', 'Mate con torre y rey', 'Cortar al rey por filas o columnas y la oposición de los reyes.'),
      T('pri-fin-3', 'Finales', 'Regla del cuadrado', 'Saber si el rey alcanza a un peón pasado sin calcular jugada a jugada.'),
      T('pri-fin-4', 'Finales', 'Rey y peón contra rey', 'La oposición y las casillas clave para coronar o hacer tablas.'),
      T('pri-ape-1', 'Aperturas', 'Principios de apertura', 'Controlar el centro, desarrollar las piezas menores y enrocar pronto.'),
      T('pri-ape-2', 'Aperturas', 'Partida italiana', '1.e4 e5 2.Cf3 Cc6 3.Ac4: ideas para ambos bandos.'),
      T('pri-ape-3', 'Aperturas', 'Defenderse del mate del pastor', 'Reconocer el ataque a f7/f2 y desarrollarse defendiéndolo.'),
      T('pri-ape-4', 'Aperturas', 'Errores típicos de apertura', 'Sacar la dama pronto, mover la misma pieza varias veces, olvidar el enroque.'),
      T('pri-est-1', 'Estrategia', 'Valor de las piezas y cambios', 'Cuándo conviene cambiar y cómo contar el material.'),
      T('pri-est-2', 'Estrategia', 'Piezas colgadas', 'Revisar en cada jugada qué piezas quedan sin defensa, propias y rivales.'),
      T('pri-est-3', 'Estrategia', 'Coordinación de piezas', 'Que las piezas trabajen juntas en vez de atacar solas.'),
      T('pri-est-4', 'Estrategia', 'Un plan tras la apertura', 'Elegir un objetivo sencillo: una columna, una pieza mala del rival o un peón débil.'),
    ] },
    { key: 'intermedio', name: 'Plan intermedio', level: 'Intermedio', topics: [
      T('int-tac-1', 'Tácticas', 'Desviación y atracción', 'Obligar a una pieza a abandonar su defensa o a ocupar una casilla mala.'),
      T('int-tac-2', 'Tácticas', 'Eliminación del defensor', 'Capturar o desviar la pieza que sostiene la posición rival.'),
      T('int-tac-3', 'Tácticas', 'Rayos X y enfilada', 'Ataques a través de una pieza y piezas alineadas en la misma línea.'),
      T('int-tac-4', 'Tácticas', 'Patrones de mate', 'Mate de Anastasia, de Boden, de la coz y mate de Legal.'),
      T('int-fin-1', 'Finales', 'Finales de peones', 'Oposición distante, triangulación y peón pasado alejado.'),
      T('int-fin-2', 'Finales', 'Posición de Lucena', 'Construir el puente para coronar con torre y peón contra torre.'),
      T('int-fin-3', 'Finales', 'Posición de Philidor', 'Defensa con la torre en la tercera fila para hacer tablas.'),
      T('int-fin-4', 'Finales', 'Alfiles de distinto color', 'Por qué tienden a tablas y cuándo se pueden ganar.'),
      T('int-ape-1', 'Aperturas', 'Gambito de dama', 'Aceptado y rehusado: estructuras y planes típicos.'),
      T('int-ape-2', 'Aperturas', 'Defensa siciliana: ideas', 'Juego asimétrico, la columna c y el ataque en el flanco de rey.'),
      T('int-ape-3', 'Aperturas', 'Defensa francesa: estructura', 'La cadena de peones y la ruptura con …c5 y …f6.'),
      T('int-ape-4', 'Aperturas', 'Repertorio propio', 'Elegir y anotar una línea con blancas y otra contra 1.e4 y 1.d4.'),
      T('int-est-1', 'Estrategia', 'El peón aislado', 'Jugar con él (actividad) y contra él (bloqueo y cambios).'),
      T('int-est-2', 'Estrategia', 'Columnas abiertas y séptima fila', 'Ocupar columnas con las torres y entrar en la séptima.'),
      T('int-est-3', 'Estrategia', 'Casillas débiles y puestos avanzados', 'Crear y ocupar casillas que no pueden atacar los peones rivales.'),
      T('int-est-4', 'Estrategia', 'Alfil bueno y alfil malo', 'Relación entre los alfiles y la estructura de peones.'),
    ] },
    { key: 'avanzado', name: 'Plan avanzado', level: 'Avanzado', topics: [
      T('ava-tac-1', 'Tácticas', 'Cálculo de variantes', 'Jugadas candidatas, árbol de variantes y evaluación de la posición final.'),
      T('ava-tac-2', 'Tácticas', 'Sacrificio clásico en h7', 'Condiciones para el sacrificio del alfil y el ataque con caballo y dama.'),
      T('ava-tac-3', 'Tácticas', 'Jugada intermedia', 'Interponer una amenaza antes de la respuesta esperada.'),
      T('ava-tac-4', 'Tácticas', 'Sacrificio de calidad', 'Entregar torre por pieza menor a cambio de casillas, iniciativa o estructura.'),
      T('ava-fin-1', 'Finales', 'Finales de torres con peones', 'Torre activa, rey activo y peones en ambos flancos.'),
      T('ava-fin-2', 'Finales', 'Posición de Vancura', 'Defensa lateral contra el peón de torre.'),
      T('ava-fin-3', 'Finales', 'Dama contra torre', 'Técnica para separar rey y torre y ganar la torre.'),
      T('ava-fin-4', 'Finales', 'Fortalezas', 'Reconocer posiciones de tablas con material de menos.'),
      T('ava-ape-1', 'Aperturas', 'Preparación con bases de datos', 'Buscar partidas modelo y preparar contra un rival concreto.'),
      T('ava-ape-2', 'Aperturas', 'Transposiciones y orden de jugadas', 'Llegar a la estructura deseada evitando las líneas del rival.'),
      T('ava-ape-3', 'Aperturas', 'Defensa india de rey', 'Estructuras con cadena de peones y ataques en flancos opuestos.'),
      T('ava-ape-4', 'Aperturas', 'Gambitos y compensación', 'Valorar el desarrollo y la iniciativa frente al material.'),
      T('ava-est-1', 'Estrategia', 'Profilaxis', 'Preguntarse qué quiere el rival y anticiparse a su plan.'),
      T('ava-est-2', 'Estrategia', 'Peones colgantes y mayorías', 'Dinamismo frente a debilidad; la mayoría en el flanco de dama.'),
      T('ava-est-3', 'Estrategia', 'La pareja de alfiles', 'Abrir la posición y aprovechar la ventaja a largo plazo.'),
      T('ava-est-4', 'Estrategia', 'Transformar ventajas', 'Cambiar una ventaja por otra en el momento justo: material, estructura o ataque.'),
    ] },
  ];
  // Plan nuevo (sin id, se crea con upsert) copiado de una plantilla.
  function planFromTemplate(key) {
    const t = PLAN_TEMPLATES.find((x) => x.key === key) || fail('Plantilla no válida.');
    return { name: t.name, level: t.level, topics: t.topics.map((x) => ({ ...x })) };
  }
  const copyTopic = (today) => (t) => ({ id: t.id, block: t.block, title: t.title, status: 'pendiente', note: '', updated: today, taskIds: [] });
  // Temas del plan original que el alumno aún no tiene (por id). Plan original borrado → [].
  function newPlanTopics(data, s) {
    const plan = s.plan && (data.plans || []).find((p) => p.id === s.plan.planId);
    if (!plan) return [];
    const have = new Set(s.plan.topics.map((t) => t.id));
    return plan.topics.filter((t) => !have.has(t.id));
  }
  // Operaciones sobre student.plan: { kind: 'students', op, id: studentId, ... } → plan nuevo (lo valida cleanStudent).
  const PLAN_OPS = {
    // Copia el plan al alumno (sustituye el que tuviera; la interfaz pide confirmación).
    assignPlan: (data, s, m, today) => {
      const p = (data.plans || []).find((x) => x.id === m.planId) || fail('Ese plan ya no existe.');
      if (!p.topics.length) fail('El plan no tiene temas todavía.');
      return { planId: p.id, name: p.name, topics: p.topics.map(copyTopic(today)) };
    },
    // Añade al final los temas del plan original que el alumno no tiene. Lo ya asignado no cambia.
    addNewTopics: (data, s, m, today) => {
      if (!s.plan) fail('El alumno no tiene plan.');
      if (!(data.plans || []).some((p) => p.id === s.plan.planId)) fail('El plan original ya no existe.');
      const fresh = newPlanTopics(data, s);
      if (!fresh.length) fail('No hay temas nuevos en el plan.');
      return { ...s.plan, topics: [...s.plan.topics, ...fresh.map(copyTopic(today))] };
    },
    // Cambia estado, nota o tareas vinculadas de un tema (m.topicId, m.item). updated = hoy si cambian el estado o la nota.
    topic: (data, s, m, today) => {
      if (!s.plan) fail('El alumno no tiene plan.');
      const t = s.plan.topics.find((x) => x.id === m.topicId) || fail('Ese tema ya no existe.');
      const patch = {};
      for (const k of ['status', 'note', 'taskIds']) if (obj(m.item)[k] !== undefined) patch[k] = m.item[k];
      const next = { ...t, ...patch };
      if (next.status !== t.status || String(next.note == null ? '' : next.note).trim() !== t.note) next.updated = today;
      return { ...s.plan, topics: s.plan.topics.map((x) => (x === t ? next : x)) };
    },
  };

  // Recuentos de una lista de temas. pct = % dominado (entero).
  function topicCounts(topics) {
    const c = { total: topics.length, dominado: 0, enCurso: 0, pendiente: 0 };
    for (const t of topics) c[t.status === 'dominado' ? 'dominado' : t.status === 'en curso' ? 'enCurso' : 'pendiente']++;
    return { ...c, pct: c.total ? Math.round((c.dominado / c.total) * 100) : 0 };
  }
  // Avance por bloque, en el orden en que aparece cada bloque: { ...recuento total, blocks: [{ block, topics, ...recuento }] }
  function planProgress(plan) {
    const map = new Map();
    for (const t of (plan && plan.topics) || []) { if (!map.has(t.block)) map.set(t.block, []); map.get(t.block).push(t); }
    return { ...topicCounts((plan && plan.topics) || []), blocks: [...map].map(([block, topics]) => ({ block, topics, ...topicCounts(topics) })) };
  }
  // Próximo tema: el primero «en curso»; si no hay, el primero «pendiente»; null si todo está dominado.
  const nextTopic = (plan) => (plan && (plan.topics.find((t) => t.status === 'en curso') || plan.topics.find((t) => t.status === 'pendiente'))) || null;
  const lastPlanChange = (plan) => plan.topics.reduce((m, t) => (t.updated > m ? t.updated : m), '');
  const byName = (a, b) => a.name.localeCompare(b.name, 'es');
  // Estancado (derivado, no se guarda): alumno activo con plan, algún tema sin dominar y ningún cambio de tema en stallDays días o más.
  function stalledStudents(data, today = todayISO()) {
    const N = data.settings.stallDays || DEFAULT_SETTINGS.stallDays;
    return data.students.filter((s) => s.active && s.plan && s.plan.topics.some((t) => t.status !== 'dominado')).map((s) => {
      const last = lastPlanChange(s.plan);
      return { studentId: s.id, name: s.name, last, days: dayDiff(last, today) };
    }).filter((x) => x.days >= N).sort((a, b) => b.days - a.days || byName(a, b));
  }
  // Próximo tema de cada alumno activo con plan (sin los que lo tienen todo dominado), por nombre.
  function nextTopics(data) {
    return data.students.filter((s) => s.active && s.plan).map((s) => ({ studentId: s.id, name: s.name, topic: nextTopic(s.plan) }))
      .filter((x) => x.topic).sort(byName);
  }

  // Aplica un cambio. m = { kind, op: 'upsert'|'delete'|'set'|'series', item?, id?, scope? }. Devuelve { data, id } sin tocar `data`.
  // upsert sin id crea (ctx.newId); con id fusiona con el existente (permite cambios parciales, p. ej. { id, status }).
  // Borrar un alumno borra también sus clases, cobros y asignaciones de tareas.
  // Clases: op 'series' crea una serie (item = spec de planSeries; devuelve también created y skipped).
  // scope 'following' en delete/upsert de una clase con serie: también las siguientes de la serie, nunca las ya hechas.
  // En upsert solo se copian a las siguientes los campos cambiados entre hora, duración, estado (salvo «hecha») y nota.
  function applyMutation(data, m, ctx) {
    obj(m);
    const today = ctx.today || todayISO();
    if (m.kind === 'settings') {
      if (m.op !== 'set') fail('Operación no válida.');
      return { data: { ...data, settings: cleanSettings({ ...data.settings, ...obj(m.item) }) } };
    }
    if (!KINDS.includes(m.kind)) fail('Tipo de dato no válido.');
    const items = data[m.kind];
    const cleanCtx = () => ({ today, newId: ctx.newId, studentIds: new Set(data.students.map((s) => s.id)), taskIds: new Set(data.tasks.map((t) => t.id)) });
    if (m.kind === 'students' && PLAN_OPS[m.op]) {
      const i = items.findIndex((x) => x.id === m.id);
      if (i < 0) fail('Ese elemento ya no existe.');
      const plan = PLAN_OPS[m.op](data, items[i], m, today);
      const next = items.slice();
      next[i] = cleanStudent({ ...items[i], plan }, cleanCtx());
      return { data: { ...data, students: next }, id: m.id };
    }
    if (m.op === 'series') {
      if (m.kind !== 'lessons') fail('Operación no válida.');
      const p = planSeries(data, m.item);
      if (!p.dates.length) fail('No hay clases nuevas que crear: ya existen todas o el periodo no incluye esos días.');
      const seriesId = ctx.newId ? ctx.newId() : fail('Falta el identificador.');
      const cctx = cleanCtx();
      const created = p.dates.map((d) => cleanLesson({ ...p.item, date: d, status: 'programada', seriesId }, cctx));
      return { data: { ...data, lessons: [...items, ...created] }, id: seriesId, created: created.length, skipped: p.skipped.length };
    }
    const following = m.kind === 'lessons' && m.scope === 'following';
    if (m.op === 'delete' && following) {
      const l = items.find((x) => x.id === m.id) || fail('Ese elemento ya no existe.');
      const gone = new Set(seriesFollowing(data, l).filter((x) => x.status !== 'hecha').map((x) => x.id));
      if (!gone.size) fail('No hay clases que borrar: las ya hechas se conservan.');
      return { data: { ...data, lessons: items.filter((x) => !gone.has(x.id)) }, id: m.id, count: gone.size };
    }
    if (m.op === 'delete') {
      if (!items.some((x) => x.id === m.id)) fail('Ese elemento ya no existe.');
      const next = { ...data, [m.kind]: items.filter((x) => x.id !== m.id) };
      if (m.kind === 'students') {
        next.lessons = data.lessons.filter((x) => x.studentId !== m.id);
        next.payments = data.payments.filter((x) => x.studentId !== m.id);
        next.tasks = data.tasks.map((t) => (t.assigned.some((a) => a.studentId === m.id)
          ? { ...t, assigned: t.assigned.filter((a) => a.studentId !== m.id) } : t));
      }
      if (m.kind === 'tasks') { // quita los vínculos de esa tarea en los planes de los alumnos
        next.students = data.students.map((s) => (s.plan && s.plan.topics.some((t) => t.taskIds.includes(m.id))
          ? { ...s, plan: { ...s.plan, topics: s.plan.topics.map((t) => (t.taskIds.includes(m.id) ? { ...t, taskIds: t.taskIds.filter((x) => x !== m.id) } : t)) } } : s));
      }
      return { data: next, id: m.id };
    }
    if (m.op !== 'upsert') fail('Operación no válida.');
    const item = obj(m.item);
    const i = item.id ? items.findIndex((x) => x.id === item.id) : -1;
    if (item.id && i < 0) fail('Ese elemento ya no existe.');
    const cctx = cleanCtx();
    const clean = CLEAN[m.kind](i < 0 ? item : { ...items[i], ...item }, cctx);
    let nextItems = items.slice();
    if (i < 0) nextItems.push(clean); else nextItems[i] = clean;
    if (following && i >= 0 && items[i].seriesId) {
      const orig = items[i], patch = {};
      for (const k of ['time', 'minutes', 'status', 'note']) if (String(clean[k]) !== String(orig[k]) && !(k === 'status' && clean[k] === 'hecha')) patch[k] = clean[k];
      const others = new Set(seriesFollowing(data, orig).filter((x) => x.id !== orig.id && x.status !== 'hecha').map((x) => x.id));
      nextItems = nextItems.map((x) => (others.has(x.id) ? cleanLesson({ ...x, ...patch }, cctx) : x));
    }
    return { data: { ...data, [m.kind]: nextItems }, id: clean.id };
  }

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
  const byDateTime = (a, b) => (a.date + a.time < b.date + b.time ? -1 : a.date + a.time > b.date + b.time ? 1 : 0);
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

  const api = {
    VERSION, STATUSES, TASK_KINDS, DEFAULT_SETTINGS, SERIES_MAX,
    TOPIC_STATUSES, PLAN_TEMPLATES, planFromTemplate, newPlanTopics, topicCounts, planProgress, nextTopic, stalledStudents, nextTopics,
    isoWeekday, planSeries, seriesFollowing, receiptInfo, todaySummary, dueNotices,
    isDate, isTime, todayISO, addDays, dayDiff, weekStart, weekDays, monthGrid, inRange,
    parseEuros, formatEuros,
    empty, migrate, normalize, parseBackup, applyMutation,
    balances, balance, lowBalanceStudents, lessonsBetween, stats, reminders,
    gestionReport, progresoReport,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CrmLogic = api;
})(this);

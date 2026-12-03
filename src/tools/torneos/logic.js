// Torneos: lógica pura (sin Electron ni DOM). La usan el proceso principal y la interfaz (<script src="../logic.js">).
// Las llamadas al motor de emparejamientos llegan por ctx.engine (engine-adapter.js); aquí no se carga nada.
// Fechas 'AAAA-MM-DD', horas 'HH:MM'. Errores en español (Error.message; err.code si la interfaz debe reaccionar).
(function (root) {
  const VERSION = 1;
  const FORMATS = {
    suizo: ['Suizo', 'Todos juegan todas las rondas contra rivales con puntos parecidos. El más usado en clubes y abiertos.'],
    liga: ['Liga', 'Todos contra todos. Ideal para grupos pequeños; con «a dos partidas» se juega ida y vuelta.'],
    eliminatoria: ['Eliminatoria', 'Quien pierde queda fuera. Cuadro por rating, con pase directo si los números no cuadran.'],
    'doble-ko': ['Doble eliminatoria', 'Hay que perder dos veces para quedar fuera: cuadro de ganadores y de repesca.'],
  };
  const KO = ['eliminatoria', 'doble-ko'];
  const STATUSES = ['borrador', 'en curso', 'terminado'];
  const PACES = {
    bala: { label: 'Bala', minutes: 1, increment: 0 },
    blitz: { label: 'Blitz', minutes: 3, increment: 2 },
    rapidas: { label: 'Rápidas', minutes: 10, increment: 5 },
    clasicas: { label: 'Clásicas', minutes: 90, increment: 30 },
    otro: { label: 'Otro ritmo', minutes: 15, increment: 10 },
  };
  // Tipos de descanso del contrato del motor (black: null): pab = sin rival por número impar; el resto, solicitados.
  const BYES = { pab: 'Descansa (sin rival)', half: 'Descanso solicitado · ½', zero: 'Descansa · 0', full: 'Descanso · 1 punto' };
  const RESULTS = {
    '1-0': 'Ganan blancas', '0-1': 'Ganan negras', '1/2-1/2': 'Tablas',
    '+--': 'Blancas ganan por incomparecencia', '--+': 'Negras ganan por incomparecencia', '-/-': 'No se presenta ninguno',
  };
  // Orden por defecto y explicación de cada desempate (texto propio).
  const TIEBREAKS = {
    buchholzCut1: ['Buchholz recortado', 'Suma los puntos de tus rivales quitando el peor, para que un rival retirado no te hunda.'],
    buchholz: ['Buchholz', 'Suma los puntos de todos tus rivales: cuanto más fuertes fueron, más alto.'],
    buchholzMedian: ['Buchholz mediano', 'Como el Buchholz, pero sin contar ni el mejor ni el peor rival.'],
    sonnebornBerger: ['Sonneborn-Berger', 'Suma los puntos de los rivales a los que ganaste y la mitad de los que te hicieron tablas.'],
    directEncounter: ['Encuentro directo', 'Si los empatados jugaron entre sí, cuenta quién sacó más en esas partidas.'],
    wins: ['Victorias', 'Más partidas ganadas sobre el tablero, por delante.'],
    blacks: ['Partidas con negras', 'Más partidas jugadas con negras, por delante.'],
    progressive: ['Progresivo', 'Suma tu puntuación tras cada ronda: premia ir en cabeza desde el principio.'],
    standardPoints: ['Puntos estándar (1/½/0)', 'Vuelve a contar cada ronda como 1 si ganas, ½ si empatas y 0 si pierdes, valga lo que valga aquí una victoria o un descanso.'],
  };
  const DEFAULT_TB = {
    suizo: ['buchholzCut1', 'buchholz', 'sonnebornBerger', 'directEncounter', 'wins'],
    liga: ['sonnebornBerger', 'directEncounter', 'wins'],
    eliminatoria: [], 'doble-ko': [],
  };
  const POINTS = { win: 1, draw: 0.5, loss: 0, bye: 1 };
  const NAME_IDEAS = ['Abierto de Navidad', 'Torneo relámpago del club', 'Liga de los jueves', 'Copa de primavera', 'Blitz de fin de curso', 'Torneo de alumnos'];

  const fail = (msg, code) => { const e = new Error(msg); if (code) e.code = code; throw e; };
  const pad = (n) => String(n).padStart(2, '0');
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const obj = (v, msg) => (isObj(v) ? v : fail(msg || 'Datos no válidos.'));
  const arr = (v) => (Array.isArray(v) ? v : []);
  const todayISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function isDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }
  const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(typeof s === 'string' ? s : '');
  // Comparación sin tildes, mayúsculas ni espacios de más: «José  Pérez» = «jose perez».
  const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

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
  const optDate = (v) => (v == null || v === '' ? '' : isDate(v) ? v : fail('La fecha no es válida (AAAA-MM-DD).'));
  const optTime = (v) => (v == null || v === '' ? '' : isTime(v) ? v : fail('La hora no es válida (HH:MM).'));
  function link(v) {
    const s = text(v, 300, 'el enlace');
    return !s || /^https?:\/\/\S+$/i.test(s) ? s : fail('El enlace debe empezar por http:// o https://.');
  }
  const fide = (v) => { const s = text(v, 12, 'el FIDE ID'); return !s || /^\d{4,10}$/.test(s) ? s : fail('El FIDE ID son solo cifras (de 4 a 10).'); };
  function points(p) {
    const o = isObj(p) ? p : {};
    const out = {};
    for (const k of Object.keys(POINTS)) {
      const v = o[k] == null || o[k] === '' ? POINTS[k] : Number(o[k]);
      if (!Number.isFinite(v) || v < 0 || v > 10 || Math.round(v * 2) !== v * 2) fail('Los puntos van de 0 a 10, en medios puntos.');
      out[k] = v;
    }
    return { ...o, ...out };
  }
  function tiebreaks(v, format) {
    if (v == null) return DEFAULT_TB[format].slice();
    if (!Array.isArray(v) || v.some((k) => !TIEBREAKS[k])) fail('Hay un desempate que no existe.');
    return [...new Set(v)];
  }
  function estimateMinutes(minutes, increment) {
    // Dos jugadores, unas 40 jugadas de incremento cada uno, redondeado a 5 y 10 minutos de margen entre rondas.
    return Math.ceil((2 * (Number(minutes) || 0) + (2 * 40 * (Number(increment) || 0)) / 60) / 5) * 5 + 10;
  }

  function player(raw, ctx) {
    const p = obj(raw, 'El jugador no es válido.');
    return {
      ...p,
      id: p.id ? text(p.id, 64, 'el identificador del jugador', true) : ctx.newId(),
      name: text(p.name, 80, 'el nombre del jugador', true).replace(/\s+/g, ' '),
      rating: int(p.rating, 0, 3500, 'El rating', 0),
      fideId: fide(p.fideId),
      active: p.active !== false,
      byeRounds: [...new Set(arr(p.byeRounds).map((n) => int(n, 1, 99, 'La ronda del descanso')))].sort((a, b) => a - b),
    };
  }
  function round(raw) {
    const r = obj(raw, 'Una ronda no es válida.');
    return {
      ...r,
      n: int(r.n, 1, 999, 'El número de ronda'),
      pairings: arr(r.pairings).map((x) => {
        const p = obj(x, 'Un emparejamiento no es válido.');
        if (p.result != null && !RESULTS[p.result]) fail('Hay un resultado no válido.');
        return {
          ...p,
          board: p.board == null ? null : int(p.board, 1, 9999, 'La mesa'),
          white: text(p.white, 64, 'el jugador de blancas', true),
          black: p.black == null ? null : text(p.black, 64, 'el jugador de negras', true),
          result: p.result == null ? null : p.result,
          ...(p.black == null ? { bye: BYES[p.bye] ? p.bye : 'pab' } : {}),
        };
      }),
    };
  }

  // Normaliza un torneo (nuevo o leído del disco). Conserva los campos desconocidos en todos los niveles.
  function tournament(raw, ctx) {
    const t = obj(raw, 'El torneo no es válido.');
    const w = isObj(t.when) ? t.when : {}, pace = isObj(t.pace) ? t.pace : {}, rp = isObj(t.roundsPlan) ? t.roundsPlan : {}, o = isObj(t.options) ? t.options : {};
    const format = FORMATS[t.format] ? t.format : fail('Elige un formato de torneo.');
    const preset = PACES[pace.preset] ? pace.preset : 'otro';
    const minutes = int(pace.minutes, 1, 300, 'Los minutos por jugador', PACES[preset].minutes);
    const increment = int(pace.increment, 0, 180, 'El incremento (segundos)', PACES[preset].increment);
    const out = {
      ...t,
      id: t.id ? text(t.id, 64, 'el identificador', true) : ctx.newId(),
      name: text(t.name, 80, 'el nombre del torneo', true),
      createdAt: isDate(t.createdAt) ? t.createdAt : ctx.today,
      status: STATUSES.includes(t.status) ? t.status : 'borrador',
      when: {
        ...w, date: optDate(w.date), time: optTime(w.time), mode: w.mode === 'online' ? 'online' : 'presencial',
        place: text(w.place, 120, 'el lugar'), platform: text(w.platform, 60, 'la plataforma'), link: link(w.link), notes: text(w.notes, 1000, 'las notas'),
      },
      format,
      pace: { ...pace, preset, minutes, increment },
      roundsPlan: { ...rp, total: int(rp.total, 1, 30, 'El número de rondas', 5), minutesEach: int(rp.minutesEach, 5, 600, 'Los minutos por ronda', estimateMinutes(minutes, increment)) },
      capacity: int(t.capacity, 0, 1000, 'Las plazas', 0),
      options: { ...o, tiebreaks: tiebreaks(o.tiebreaks, format), pairing: 'dutch', twoGames: o.twoGames === true, points: points(o.points) },
      players: arr(t.players).map((p) => player(p, ctx)),
      rounds: arr(t.rounds).map(round),
    };
    const ids = new Set();
    for (const p of out.players) { if (ids.has(p.id)) fail('Hay jugadores repetidos en el torneo.'); ids.add(p.id); }
    out.rounds.forEach((r, i) => {
      if (r.n !== i + 1) fail('Las rondas no están en orden.');
      for (const p of r.pairings) if (!ids.has(p.white) || (p.black != null && !ids.has(p.black))) fail('Una ronda menciona a un jugador que no existe.');
    });
    return out;
  }

  const empty = () => ({ version: VERSION, tournaments: [] });
  function normalize(raw, today) {
    const d = obj(raw, 'El archivo no es una copia válida de Torneos.');
    if (typeof d.version === 'number' && d.version > VERSION) fail('La copia es de una versión más nueva de Torneos. Actualiza el Launcher.');
    if (d.version !== VERSION) fail('El archivo no es una copia válida de Torneos (falta la versión).');
    if (!Array.isArray(d.tournaments)) fail('El archivo no es una copia válida de Torneos (faltan los torneos).');
    const ctx = { today: today || todayISO(), newId: () => fail('Falta el identificador.') };
    const ids = new Set();
    return {
      ...d, version: VERSION,
      tournaments: d.tournaments.map((t) => { const n = tournament(t, ctx); if (ids.has(n.id)) fail('Hay torneos repetidos.'); ids.add(n.id); return n; }),
    };
  }
  function parseBackup(json, today) {
    let raw;
    try { raw = JSON.parse(String(json).replace(/^﻿/, '')); } catch { fail('El archivo no es una copia válida (JSON dañado).'); }
    return normalize(raw, today);
  }

  // ---------- Lista de jugadores pegada (texto o CSV) ----------
  // Una línea por jugador: «Nombre[;rating[;FIDE ID]]» con ; , o tabulador, o «Nombre 1850». Cabecera opcional.
  function parsePlayers(input) {
    const players = [], errors = [];
    const lines = String(input == null ? '' : input).replace(/^﻿/, '').split(/\r?\n/);
    let first = true;
    lines.forEach((raw, i) => {
      const s = raw.trim();
      if (!s) return;
      if (first && /\b(nombre|jugador|name)\b/i.test(s) && !/\d/.test(s)) { first = false; return; }
      first = false;
      let cells = (s.includes('\t') ? s.split('\t') : s.includes(';') ? s.split(';') : s.split(',')).map((c) => c.trim().replace(/^"|"$/g, ''));
      const nums = [];
      while (cells.length > 1 && /^\d*$/.test(cells[cells.length - 1])) nums.unshift(cells.pop());
      let name = cells.filter(Boolean).join(', ').replace(/\s+/g, ' ').trim();
      if (!nums.length) {
        const m = /^(.*\D)\s+(\d{3,4})(?:\s+(\d{5,10}))?$/.exec(name);
        if (m) { name = m[1].trim(); nums.push(m[2], m[3] || ''); }
      }
      const item = { name, rating: nums[0] || '', fideId: nums[1] || '' };
      try { player({ ...item, id: 'x' }, {}); players.push(item); } catch (e) { errors.push({ line: i + 1, text: s.slice(0, 80), reason: e.message }); }
    });
    return { players, errors };
  }

  // Añade sin repetir nombres (ignorando tildes y mayúsculas) y respetando las plazas. Muta t.
  function addPlayers(t, list, ctx) {
    if (t.rounds.length && t.format !== 'suizo') fail('La liga o el cuadro ya han empezado: no se pueden añadir jugadores.');
    const keys = new Set(t.players.map((p) => norm(p.name)));
    const added = [], skipped = [];
    for (const item of list) {
      const p = player({ ...item, id: null, active: true, byeRounds: [] }, ctx);
      const k = norm(p.name);
      if (keys.has(k)) { skipped.push({ name: p.name, reason: 'repetido' }); continue; }
      if (t.capacity && t.players.length >= t.capacity) { skipped.push({ name: p.name, reason: 'sin plaza' }); continue; }
      keys.add(k); t.players.push(p); added.push(p.id);
    }
    return { added, skipped };
  }

  // ---------- Rondas ----------
  const pendingIn = (r) => (r ? r.pairings.filter((p) => p.black != null && !p.result).length : 0);
  const pending = (t) => pendingIn(t.rounds[t.rounds.length - 1]);
  const lastRound = (t) => t.rounds[t.rounds.length - 1] || null;

  // Comprueba la salida del motor, numera las mesas y pone los descansos al final. Nada se guarda si algo no cuadra.
  function finalize(t, ps, n) {
    const ids = new Set(t.players.map((p) => p.id)), seen = new Set();
    const games = [], byes = [];
    for (const p of arr(ps)) {
      for (const id of [p && p.white, p && p.black]) {
        if (id == null) continue;
        if (!ids.has(id) || seen.has(id)) fail('El motor devolvió un emparejamiento no válido. No se ha guardado nada.');
        seen.add(id);
      }
      if (p.white == null) fail('El motor devolvió un emparejamiento no válido. No se ha guardado nada.');
      if (p.black == null) byes.push({ ...p, board: null, black: null, result: null, bye: BYES[p.bye] ? p.bye : 'pab' });
      else games.push({ ...p, board: games.length + 1, result: p.result || null });
    }
    if (!games.length && !byes.length) fail('El motor no devolvió emparejamientos.');
    return { n, pairings: [...games, ...byes] };
  }

  function nextPairings(t, E) {
    const n = t.rounds.length + 1;
    if (!E) fail('El motor de emparejamientos no está disponible.');
    if (t.format === 'suizo') {
      if (n > t.roundsPlan.total) fail(`Ya están las ${t.roundsPlan.total} rondas previstas. Cierra el torneo o sube el número de rondas.`, 'completo');
      const playing = t.players.filter((p) => p.active && !p.byeRounds.includes(n));
      if (playing.length < 2) fail('Hacen falta al menos dos jugadores activos para emparejar.');
      return E.swissPair(t); // el motor lee byeRounds y devuelve también los descansos solicitados (bye 'half')
    }
    if (t.format === 'liga') {
      if (!t.fixture) {
        const playing = t.players.filter((p) => p.active);
        if (playing.length < 2) fail('Hacen falta al menos dos jugadores activos para la liga.');
        t.fixture = E.roundRobin(playing, { double: t.options.twoGames });
      }
      const ps = t.fixture[n - 1];
      if (!ps) fail('La liga ya ha completado todas sus jornadas. Ciérrala para ver el podio.', 'completo');
      // Quien se retiró pierde sus partidas pendientes por incomparecencia.
      const off = new Set(t.players.filter((p) => !p.active).map((p) => p.id));
      return ps.map((p) => ({ ...p, bye: p.black == null ? 'zero' : undefined, result: p.black == null ? null : off.has(p.white) && off.has(p.black) ? '-/-' : off.has(p.white) ? '--+' : off.has(p.black) ? '+--' : null }));
    }
    if (t.players.filter((p) => p.active).length < 2 && !t.rounds.length) fail('Hacen falta al menos dos jugadores para el cuadro.');
    const ps = E.knockoutNext(t);
    if (!ps || !ps.length) fail('El cuadro ya tiene campeón. Cierra el torneo para ver el podio.', 'completo');
    return ps;
  }

  // ---------- Mutaciones ----------
  // m = { op, id?, ... }. Devuelve { data, id, ...extra } o lanza (sin guardar nada).
  function applyMutation(data, m, ctx) {
    obj(m, 'Datos no válidos.');
    const list = data.tournaments;
    if (m.op === 'create') {
      const t = tournament({ ...obj(m.item, 'Faltan los datos del torneo.'), id: null, createdAt: null, status: 'borrador', players: [], rounds: [] }, ctx);
      return { data: { ...data, tournaments: [...list, t] }, id: t.id };
    }
    const t0 = list.find((x) => x.id === m.id) || fail('Ese torneo ya no existe.');
    if (m.op === 'delete') return { data: { ...data, tournaments: list.filter((x) => x !== t0) }, id: t0.id };
    if (t0.status === 'terminado' && !['reopen', 'update'].includes(m.op)) fail('El torneo está cerrado. Reábrelo para hacer cambios.');
    const t = JSON.parse(JSON.stringify(t0));
    const out = { id: t.id };
    const findPlayer = (pid) => t.players.find((p) => p.id === pid) || fail('Ese jugador ya no existe.');
    const KO_ = KO.includes(t.format);
    // Cuadro sorteado antes de guardar la siembra: se fija ya, antes de que un cambio de rating o nombre la altere.
    if (KO_ && t.rounds.length && !Array.isArray(t.seeds) && ctx.engine) t.seeds = ctx.engine.seeds(t);

    switch (m.op) {
      case 'update': {
        const it = obj(m.item, 'Faltan los cambios.');
        if (t0.status === 'terminado' && Object.keys(it).some((k) => !['name', 'when'].includes(k))) fail('El torneo está cerrado: solo puedes cambiar el nombre y los datos de fecha y lugar.');
        if (t.rounds.length && ((it.format && it.format !== t.format) || (isObj(it.options) && it.options.twoGames != null && it.options.twoGames !== t.options.twoGames)))
          fail('Ya hay rondas generadas: no se puede cambiar el formato. Deshaz las rondas primero.');
        for (const k of ['name', 'format', 'capacity']) if (k in it) t[k] = it[k];
        for (const k of ['when', 'pace', 'roundsPlan', 'options']) if (isObj(it[k])) t[k] = { ...t[k], ...it[k] };
        if (it.format && it.format !== t0.format && !(isObj(it.options) && it.options.tiebreaks)) t.options.tiebreaks = DEFAULT_TB[it.format].slice();
        if (t.format === 'suizo' && t.roundsPlan.total < t.rounds.length) fail(`Ya hay ${t.rounds.length === 1 ? '1 ronda generada' : t.rounds.length + ' rondas generadas'}: no puedes dejar menos.`);
        break;
      }
      case 'addPlayer': {
        const r = addPlayers(t, [obj(m.item, 'Faltan los datos del jugador.')], ctx);
        if (r.skipped.length) fail(r.skipped[0].reason === 'repetido' ? `Ya hay un jugador llamado «${r.skipped[0].name}».` : 'No quedan plazas libres en el torneo.');
        out.playerId = r.added[0];
        break;
      }
      case 'importPlayers': {
        const parsed = parsePlayers(m.text);
        if (!parsed.players.length) fail(parsed.errors.length ? `No se ha podido leer ningún jugador (línea ${parsed.errors[0].line}: ${parsed.errors[0].reason})` : 'La lista está vacía.');
        const r = addPlayers(t, parsed.players, ctx);
        Object.assign(out, { added: r.added.length, skipped: r.skipped, errors: parsed.errors });
        break;
      }
      case 'importStudents': { // alumnos elegidos del CRM: solo nombre y rating (Torneos no tiene campo Lichess)
        const items = arr(m.items).map((x) => obj(x, 'Un alumno no es válido.')).map((x) => ({ name: x.name, rating: x.rating == null ? '' : x.rating }));
        if (!items.length) fail('No has elegido ningún alumno.');
        const r = addPlayers(t, items, ctx);
        Object.assign(out, { added: r.added.length, skipped: r.skipped });
        break;
      }
      case 'editPlayer': {
        const p = findPlayer(m.playerId), it = obj(m.item, 'Faltan los cambios.');
        const next = player({ ...p, ...it, id: p.id }, ctx);
        if (t.players.some((x) => x.id !== p.id && norm(x.name) === norm(next.name))) fail(`Ya hay un jugador llamado «${next.name}».`);
        Object.assign(p, next);
        break;
      }
      case 'removePlayer': {
        const p = findPlayer(m.playerId);
        if (KO_ && t.rounds.length) fail('El cuadro ya está sorteado: retíralo en lugar de borrarlo.');
        if (t.rounds.some((r) => r.pairings.some((x) => x.white === p.id || x.black === p.id))) fail('Ya ha jugado alguna ronda: retíralo en lugar de borrarlo.');
        t.players = t.players.filter((x) => x !== p);
        break;
      }
      case 'setActive': findPlayer(m.playerId).active = m.active !== false; break;
      case 'toggleBye': {
        if (t.format !== 'suizo') fail('Los descansos solicitados solo existen en el suizo.');
        const p = findPlayer(m.playerId), n = int(m.round, 1, 99, 'La ronda');
        if (n <= t.rounds.length) fail('Esa ronda ya está generada.');
        if (n > t.roundsPlan.total) fail(`El torneo tiene ${t.roundsPlan.total} rondas.`);
        p.byeRounds = p.byeRounds.includes(n) ? p.byeRounds.filter((x) => x !== n) : [...p.byeRounds, n];
        break;
      }
      case 'generateRound': {
        const left = pending(t);
        if (left) fail(`Faltan ${left === 1 ? '1 resultado' : left + ' resultados'} de la ronda ${t.rounds.length}. Anótalos antes de generar la siguiente.`, 'pendientes');
        const n = t.rounds.length + 1;
        if (KO_ && n === 1 && ctx.engine) t.seeds = ctx.engine.seeds(t); // siembra fija del cuadro
        const res = nextPairings(t, ctx.engine); // lista o { pairings, warnings } (suizo)
        t.rounds.push(finalize(t, Array.isArray(res) ? res : res.pairings, n));
        // Avisos del motor (p. ej. búsqueda limitada): el emparejamiento es válido; se explica con texto propio.
        if (!Array.isArray(res) && res.warnings && res.warnings.length) out.notice = 'Emparejamiento válido. En algún grupo había tantas combinaciones que el motor se quedó con la mejor que encontró sin revisarlas todas. Si quieres, echa un vistazo a las mesas antes de empezar.';
        t.status = 'en curso';
        out.round = n;
        break;
      }
      case 'setResult': {
        const r = t.rounds.find((x) => x.n === m.round) || fail('Esa ronda no existe.');
        if (KO_ && r !== lastRound(t)) fail('En el cuadro solo se puede corregir la última ronda. Deshaz las siguientes primero.');
        const p = r.pairings.find((x) => x.board != null && x.board === m.board) || fail('Esa mesa no existe.');
        const res = m.result == null || m.result === '' ? null : RESULTS[m.result] ? m.result : fail('Resultado no válido.');
        if (KO_ && (res === '1/2-1/2' || res === '-/-')) fail('En el cuadro cada mesa necesita un ganador. Si hubo desempate, anota quién pasó.');
        p.result = res;
        break;
      }
      case 'undoRound': {
        if (!t.rounds.length) fail('No hay rondas que deshacer.');
        t.rounds.pop();
        if (!t.rounds.length) { t.status = 'borrador'; delete t.fixture; delete t.seeds; }
        break;
      }
      case 'close': {
        if (!t.rounds.length) fail('Todavía no se ha jugado ninguna ronda.');
        const left = pending(t);
        if (left) fail(`Faltan ${left === 1 ? '1 resultado' : left + ' resultados'} de la ronda ${t.rounds.length}.`, 'pendientes');
        t.status = 'terminado';
        break;
      }
      case 'reopen': t.status = t.rounds.length ? 'en curso' : 'borrador'; break;
      default: fail('Operación no válida.');
    }
    const next = tournament(t, ctx);
    return { ...out, data: { ...data, tournaments: list.map((x) => (x === t0 ? next : x)) } };
  }

  // Datos derivados para la interfaz y la proyección (clasificación, cuadro, podio). Un fallo del motor no rompe el resto.
  function view(t, E) {
    const v = { pending: pending(t), standings: [], bracket: null, podium: [], error: '' };
    try {
      if (!E) fail('El motor de emparejamientos no está disponible.');
      if (t.players.length) v.standings = E.standings(t);
      if (KO.includes(t.format) && t.rounds.length) v.bracket = E.bracket(t);
      v.podium = v.bracket ? v.bracket.podium.slice(0, 3) : v.standings.slice(0, 3).map((s) => s.id);
    } catch (e) { v.error = e.message; }
    return v;
  }

  const api = {
    VERSION, FORMATS, KO, STATUSES, PACES, RESULTS, BYES, TIEBREAKS, DEFAULT_TB, POINTS, NAME_IDEAS,
    todayISO, isDate, isTime, norm, estimateMinutes,
    empty, normalize, parseBackup, parsePlayers, applyMutation, view, pending,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TorneosLogic = api;
})(this);

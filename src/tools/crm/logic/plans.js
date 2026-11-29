// CRM · lógica: plan de estudio (plantillas, operaciones sobre el plan del alumno y avance). Parte de ../logic.js (ver core.js).
(function (root) {
  const P = typeof module !== 'undefined' && module.exports ? null : (root.CrmLogicParts = root.CrmLogicParts || {});
  const { DEFAULT_SETTINGS, fail } = P ? P.core : require('./core');
  const { todayISO, dayDiff } = P ? P.dates : require('./dates');
  const { obj } = P ? P.validate : require('./validate');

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

  const api = { PLAN_TEMPLATES, planFromTemplate, newPlanTopics, PLAN_OPS, topicCounts, planProgress, nextTopic, stalledStudents, nextTopics };
  if (P) P.plans = api; else module.exports = api;
})(this);

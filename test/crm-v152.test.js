// CRM v1.5.2: plan de estudio (plantillas, copia por alumno, estados, estancados, cascadas, PDF y compatibilidad con la 1.5.1).
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const L = require('../src/tools/crm/logic');
const R = require('../src/tools/crm/report');
const { createStore } = require('../src/tools/crm/store');
// Lector de la 1.5.1: copia exacta de `git show 26d552f:src/tools/crm/logic.js` (se comprueba abajo si hay git).
const OLD = require('./fixtures/crm-logic-1.5.1');

let n = 0;
const TODAY = '2026-11-28';
const ctx = (today = TODAY) => ({ today, newId: () => 'id' + ++n });
const apply = (d, m, today) => L.applyMutation(d, m, ctx(today));
const err = (fn, re) => assert.throws(fn, (e) => re.test(e.message), String(re));
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- Plantillas ----------
assert.deepStrictEqual(L.PLAN_TEMPLATES.map((t) => t.key), ['principiante', 'intermedio', 'avanzado']);
const allIds = L.PLAN_TEMPLATES.flatMap((t) => t.topics.map((x) => x.id));
assert.strictEqual(new Set(allIds).size, allIds.length, 'ids de tema sin repetir entre plantillas');
for (const t of L.PLAN_TEMPLATES) {
  assert.deepStrictEqual([...new Set(t.topics.map((x) => x.block))], ['Tácticas', 'Finales', 'Aperturas', 'Estrategia'], t.key);
  assert.ok(t.topics.every((x) => /^[a-z]{3}-[a-z]{3}-\d$/.test(x.id) && x.title && x.description), t.key);
  assert.doesNotThrow(() => L.normalize({ version: 1, plans: [{ id: 'p', ...L.planFromTemplate(t.key) }] }, TODAY));
}
const tpl = L.planFromTemplate('principiante');
tpl.topics[0].title = 'cambiado';
assert.notStrictEqual(L.PLAN_TEMPLATES[0].topics[0].title, 'cambiado', 'la copia no altera la plantilla');
err(() => L.planFromTemplate('experto'), /Plantilla no válida/);

// ---------- Archivo 1.5.1 sin plan ----------
const v151 = { version: 1, settings: { teacher: 'Ana', currency: '€', reminderDays: 21, lowBalance: 1, notifyMinutes: 10 }, students: [{ id: 's1', name: 'Íñigo', createdAt: '2026-01-01' }], lessons: [], payments: [], tasks: [] };
let d = L.parseBackup(JSON.stringify(v151), TODAY);
assert.deepStrictEqual([d.plans, d.settings.stallDays, 'plan' in d.students[0], d.version], [[], 30, false, 1]);
assert.deepStrictEqual(L.stats(d, TODAY).stalled, []);
assert.deepStrictEqual(L.stats(d, TODAY).nextTopics, []);
assert.deepStrictEqual(L.empty().plans, []);

// ---------- Planes: crear, duplicar, validar ----------
d = L.empty();
d = apply(d, { kind: 'students', op: 'upsert', item: { name: 'Lucía Peña', createdAt: '2026-01-01' } }).data;
const S1 = d.students[0].id;
d = apply(d, { kind: 'students', op: 'upsert', item: { name: 'Álvaro Ruiz', createdAt: '2026-01-01' } }).data;
const S2 = d.students[1].id;
d = apply(d, { kind: 'tasks', op: 'upsert', item: { title: 'Clavada 1', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1' } }).data;
const T1 = d.tasks[0].id;
d = apply(d, { kind: 'tasks', op: 'upsert', item: { title: 'Lucena', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1' } }).data;
const T2 = d.tasks[1].id;
let r = apply(d, { kind: 'plans', op: 'upsert', item: L.planFromTemplate('principiante') });
d = r.data;
const P1 = r.id;
assert.deepStrictEqual(d.plans[0].topics.map((t) => t.id), L.PLAN_TEMPLATES[0].topics.map((t) => t.id), 'conserva ids estables');
// Duplicar = upsert sin id de una copia: los temas mantienen su id; el plan tiene otro.
r = apply(d, { kind: 'plans', op: 'upsert', item: { ...clone(d.plans[0]), id: undefined, name: 'Copia' } });
assert.ok(r.id !== P1 && r.data.plans[1].topics[0].id === 'pri-tac-1');
// Tema nuevo sin id: se le asigna uno.
r = apply(d, { kind: 'plans', op: 'upsert', item: { id: P1, topics: [...d.plans[0].topics, { block: 'Finales', title: 'Ahogado' }] } });
assert.ok(/^id\d+$/.test(r.data.plans[0].topics.at(-1).id) && r.data.plans[0].topics.at(-1).description === '');
err(() => apply(d, { kind: 'plans', op: 'upsert', item: { id: P1, topics: [d.plans[0].topics[0], d.plans[0].topics[0]] } }), /Tema 2: identificador repetido/);
err(() => apply(d, { kind: 'plans', op: 'upsert', item: { id: P1, topics: [{ block: 'Finales', title: '' }] } }), /Tema 1: Falta el título del tema/);
err(() => apply(d, { kind: 'plans', op: 'upsert', item: { id: P1, topics: [{ block: '', title: 'x' }] } }), /Tema 1: Falta el bloque/);
err(() => apply(d, { kind: 'plans', op: 'upsert', item: { name: '' } }), /Falta el nombre del plan/);
err(() => apply(d, { kind: 'plans', op: 'upsert', item: { name: 'x', topics: Array.from({ length: 301 }, (_, i) => ({ block: 'B', title: 't' + i })) } }), /máx. 300/);
err(() => apply(d, { kind: 'plans', op: 'upsert', item: { name: 'x', topics: 'no' } }), /los temas no válido/);

// ---------- Asignar (copia) y temas nuevos ----------
err(() => apply(d, { kind: 'students', op: 'assignPlan', id: S1, planId: 'nadie' }), /Ese plan ya no existe/);
err(() => apply(d, { kind: 'students', op: 'assignPlan', id: 'nadie', planId: P1 }), /ya no existe/);
let e = apply(d, { kind: 'plans', op: 'upsert', item: { name: 'Vacío' } });
err(() => apply(e.data, { kind: 'students', op: 'assignPlan', id: S1, planId: e.id }), /no tiene temas/);
d = apply(d, { kind: 'students', op: 'assignPlan', id: S1, planId: P1 }, '2026-11-01').data;
const sp = () => d.students.find((s) => s.id === S1).plan;
assert.deepStrictEqual([sp().planId, sp().name, sp().topics.length], [P1, 'Plan principiante', 16]);
assert.deepStrictEqual(sp().topics[0], { id: 'pri-tac-1', block: 'Tácticas', title: 'La clavada', status: 'pendiente', note: '', updated: '2026-11-01', taskIds: [] });
assert.ok(!('description' in sp().topics[0]));
// Editar el plan no altera la copia ya asignada.
const edited = clone(d.plans[0]);
edited.name = 'Principiante 2'; edited.topics[0].title = 'Clavadas'; edited.topics.push({ block: 'Finales', title: 'Ahogado', description: '' });
d = apply(d, { kind: 'plans', op: 'upsert', item: edited }).data;
assert.deepStrictEqual([sp().name, sp().topics[0].title, sp().topics.length], ['Plan principiante', 'La clavada', 16]);
const st1 = () => d.students.find((s) => s.id === S1);
assert.deepStrictEqual(L.newPlanTopics(d, st1()).map((t) => t.title), ['Ahogado']);
d = apply(d, { kind: 'students', op: 'addNewTopics', id: S1 }, '2026-11-02').data;
assert.deepStrictEqual([sp().topics.length, sp().topics.at(-1).title, sp().topics.at(-1).status, sp().topics.at(-1).updated], [17, 'Ahogado', 'pendiente', '2026-11-02']);
assert.strictEqual(sp().topics[0].title, 'La clavada', 'los temas ya asignados no cambian');
err(() => apply(d, { kind: 'students', op: 'addNewTopics', id: S1 }), /No hay temas nuevos/);
err(() => apply(d, { kind: 'students', op: 'addNewTopics', id: S2 }), /no tiene plan/);
assert.deepStrictEqual(L.newPlanTopics(d, d.students.find((s) => s.id === S2)), []);

// ---------- Estados, notas y tareas vinculadas ----------
const topic = (item, tid = 'pri-tac-1', today = '2026-11-10') => apply(d, { kind: 'students', op: 'topic', id: S1, topicId: tid, item }, today);
d = topic({ status: 'en curso' }).data;
assert.deepStrictEqual([sp().topics[0].status, sp().topics[0].updated], ['en curso', '2026-11-10']);
d = topic({ taskIds: [T1] }, 'pri-tac-1', '2026-11-12').data;
assert.deepStrictEqual([sp().topics[0].taskIds, sp().topics[0].updated], [[T1], '2026-11-10'], 'vincular tarea no cuenta como cambio de tema');
d = topic({ note: '  Bien con clavadas absolutas  ' }, 'pri-tac-1', '2026-11-13').data;
assert.deepStrictEqual([sp().topics[0].note, sp().topics[0].updated], ['Bien con clavadas absolutas', '2026-11-13']);
d = topic({ note: 'Bien con clavadas absolutas' }, 'pri-tac-1', '2026-11-20').data;
assert.strictEqual(sp().topics[0].updated, '2026-11-13', 'la misma nota no cambia la fecha');
d = topic({ status: 'dominado', taskIds: [T1, T2] }, 'pri-fin-1', '2026-11-14').data;
err(() => topic({ status: 'hecho' }), /Estado del tema no válido/);
err(() => topic({ taskIds: ['nadie'] }), /Tarea vinculada que no existe/);
err(() => topic({ taskIds: [T1, T1] }), /Tarea vinculada dos veces/);
err(() => topic({ taskIds: 'x' }), /las tareas vinculadas no válido/);
err(() => topic({ note: 'x'.repeat(2001) }), /demasiado largo/);
err(() => topic({ status: 'dominado' }, 'nadie'), /Ese tema ya no existe/);
err(() => apply(d, { kind: 'students', op: 'topic', id: S2, topicId: 'pri-tac-1', item: { status: 'dominado' } }), /no tiene plan/);
// El título o el bloque no se cambian desde el alumno.
assert.strictEqual(topic({ title: 'otro', block: 'otro', status: 'en curso' }).data.students[0].plan.topics[0].title, 'La clavada');
// Editar la ficha (upsert de alumno) conserva el plan; plan: null lo quita.
d = apply(d, { kind: 'students', op: 'upsert', item: { id: S1, level: '1200' } }).data;
assert.strictEqual(sp().topics.length, 17);
assert.ok(!('plan' in apply(d, { kind: 'students', op: 'upsert', item: { id: S1, plan: null } }).data.students[0]));

// ---------- Progreso por bloque y próximo tema ----------
let pr = L.planProgress(sp());
assert.deepStrictEqual(pr.blocks.map((b) => b.block), ['Tácticas', 'Finales', 'Aperturas', 'Estrategia']);
assert.deepStrictEqual([pr.total, pr.dominado, pr.enCurso, pr.pendiente, pr.pct], [17, 1, 1, 15, 6]);
assert.deepStrictEqual(pr.blocks[1], { ...pr.blocks[1], total: 5, dominado: 1, enCurso: 0, pendiente: 4, pct: 20 }, 'Ahogado cae en su bloque');
assert.deepStrictEqual(L.planProgress({ topics: [] }), { total: 0, dominado: 0, enCurso: 0, pendiente: 0, pct: 0, blocks: [] });
assert.deepStrictEqual(L.planProgress(null).blocks, []);
assert.strictEqual(L.nextTopic(sp()).id, 'pri-tac-1', 'prefiere el primero en curso');
const allDone = { topics: sp().topics.map((t) => ({ ...t, status: 'dominado' })) };
assert.strictEqual(L.nextTopic(allDone), null);
assert.strictEqual(L.nextTopic({ topics: [{ ...sp().topics[1] }, { ...sp().topics[2] }] }).id, 'pri-tac-2', 'sin en curso → primer pendiente');
assert.strictEqual(L.nextTopic(null), null);

// ---------- Estancados (límites) ----------
// Última modificación del plan de Lucía: 2026-11-14 (el resto de temas, antes). stallDays por defecto 30.
assert.deepStrictEqual(L.stalledStudents(d, L.addDays('2026-11-14', 29)), [], '29 días: aún no');
assert.deepStrictEqual(L.stalledStudents(d, L.addDays('2026-11-14', 30)).map((x) => [x.studentId, x.days, x.last]), [[S1, 30, '2026-11-14']], '30 días: estancado');
assert.deepStrictEqual(L.stalledStudents(d, '2026-11-01'), [], 'fecha futura (reloj atrasado) no cuenta');
let d2 = apply(d, { kind: 'settings', op: 'set', item: { stallDays: 1 } }).data;
assert.strictEqual(L.stalledStudents(d2, '2026-11-15').length, 1);
assert.strictEqual(L.stalledStudents(d2, '2026-11-14').length, 0);
err(() => apply(d, { kind: 'settings', op: 'set', item: { stallDays: 0 } }), /entre 1 y 365/);
err(() => apply(d, { kind: 'settings', op: 'set', item: { stallDays: 366 } }), /entre 1 y 365/);
err(() => apply(d, { kind: 'settings', op: 'set', item: { stallDays: 'x' } }), /entre 1 y 365/);
// Inactivo, todo dominado o plan sin temas: no estancado.
assert.deepStrictEqual(L.stalledStudents(apply(d, { kind: 'students', op: 'upsert', item: { id: S1, active: false } }).data, '2027-06-01'), []);
d2 = clone(d); d2.students[0].plan.topics.forEach((t) => { t.status = 'dominado'; });
assert.deepStrictEqual(L.stalledStudents(d2, '2027-06-01'), []);
d2.students[0].plan.topics = [];
assert.deepStrictEqual(L.stalledStudents(d2, '2027-06-01'), []);
// Recordatorio derivado y cuadro de mando.
const late = L.addDays('2026-11-14', 45);
const rem = L.reminders(d, late).filter((x) => x.type === 'estancado');
assert.deepStrictEqual(rem, [{ type: 'estancado', studentId: S1, days: 45, text: 'Lucía Peña: plan de estudio sin cambios desde hace 45 días.' }]);
const sts = L.stats(d, late);
assert.deepStrictEqual([sts.stalled.length, sts.nextTopics.map((x) => [x.name, x.topic.id])], [1, [['Lucía Peña', 'pri-tac-1']]]);
assert.ok(!JSON.stringify(d).includes('estancado'), 'estancado no se guarda');

// ---------- Cascadas ----------
let c = apply(d, { kind: 'tasks', op: 'delete', id: T1 }).data;
assert.deepStrictEqual([c.students[0].plan.topics[0].taskIds, c.students[0].plan.topics[4].taskIds], [[], [T2]], 'borrar tarea quita sus vínculos');
assert.strictEqual(c.students[0].plan.topics[0].updated, sp().topics[0].updated, 'sin tocar la fecha');
assert.doesNotThrow(() => L.normalize(c, TODAY));
c = apply(d, { kind: 'students', op: 'delete', id: S1 }).data;
assert.ok(!c.students.some((s) => s.id === S1) && c.plans.length === 1, 'borrar alumno borra su plan, no el plan general');
c = apply(d, { kind: 'plans', op: 'delete', id: P1 }).data;
assert.deepStrictEqual([c.plans.length, c.students[0].plan.planId, c.students[0].plan.topics.length], [0, P1, 17], 'borrar plan no toca alumnos');
err(() => apply(c, { kind: 'students', op: 'addNewTopics', id: S1 }), /plan original ya no existe/);
assert.deepStrictEqual(L.newPlanTopics(c, c.students[0]), []);
assert.doesNotThrow(() => L.normalize(c, TODAY), 'planId huérfano es válido');
err(() => apply(c, { kind: 'plans', op: 'delete', id: P1 }), /ya no existe/);

// ---------- Validación estricta al leer ----------
const good = clone(d);
const bad = (fn, re) => { const x = clone(good); fn(x); err(() => L.parseBackup(JSON.stringify(x), TODAY), re); };
bad((x) => { x.students[0].plan.topics[0].status = 'hecho'; }, /Alumno 1: Tema 1: Estado del tema no válido/);
bad((x) => { x.students[0].plan.topics[1].id = 'pri-tac-1'; }, /Alumno 1: Tema 2: identificador repetido/);
{ // vínculo colgante al leer: se descarta sin error; los vínculos válidos se conservan
  const x = clone(good); const t0 = x.students[0].plan.topics[0]; const valid = t0.taskIds.slice();
  assert.ok(valid.length > 0); t0.taskIds = ['nadie', ...valid];
  assert.deepStrictEqual(L.parseBackup(JSON.stringify(x), TODAY).students[0].plan.topics[0].taskIds, valid);
}
bad((x) => { x.students[0].plan.topics[0].updated = '2026-02-30'; }, /Tema 1: La fecha del tema no es válida/);
bad((x) => { delete x.students[0].plan.topics[0].id; }, /Tema 1: Falta el identificador/);
bad((x) => { x.students[0].plan.name = ''; }, /Alumno 1: Falta el nombre del plan/);
bad((x) => { x.students[0].plan.planId = 'no vale!'; }, /Alumno 1: Identificador no válido/);
bad((x) => { x.students[0].plan = 'pl1'; }, /Alumno 1: Datos no válidos/);
bad((x) => { x.plans.push(clone(x.plans[0])); }, /Plan 2: identificador repetido/);
bad((x) => { x.plans[0].topics[1].id = 'pri-tac-1'; }, /Plan 1: Tema 2: identificador repetido/);
bad((x) => { x.plans = {}; }, /plans no válido/);
bad((x) => { x.settings.stallDays = 0; }, /días sin cambios en el plan/);
// Campos desconocidos dentro de planes y temas se conservan.
const fut = clone(good);
fut.plans[0].color = 'azul'; fut.plans[0].topics[0].video = 'x'; fut.students[0].plan.extra = 1; fut.students[0].plan.topics[0].stars = 3;
const futR = L.parseBackup(JSON.stringify(fut), TODAY);
assert.deepStrictEqual([futR.plans[0].color, futR.plans[0].topics[0].video, futR.students[0].plan.extra, futR.students[0].plan.topics[0].stars], ['azul', 'x', 1, 3]);
assert.deepStrictEqual(L.parseBackup(JSON.stringify(futR), TODAY), futR, 'ida y vuelta estable');

// ---------- Compatibilidad: archivo con plan procesado por el lector 1.5.1 ----------
{
  try { // si hay git, el fixture debe ser idéntico al lector publicado en 26d552f
    const src = require('child_process').execFileSync('git', ['show', '26d552f:src/tools/crm/logic.js'], { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    assert.strictEqual(fs.readFileSync(path.join(__dirname, 'fixtures', 'crm-logic-1.5.1.js'), 'utf8').replace(/\r\n/g, '\n'), src.replace(/\r\n/g, '\n'), 'fixture = 1.5.1');
  } catch (x) { if (x instanceof assert.AssertionError) throw x; }
  const file = clone(good);
  file.settings.stallDays = 45;
  const keep = (x) => {
    assert.deepStrictEqual(x.plans, file.plans);
    assert.deepStrictEqual(x.students.find((s) => s.id === S1).plan, file.students[0].plan);
    assert.strictEqual(x.settings.stallDays, 45);
  };
  let o = OLD.parseBackup(JSON.stringify(file), TODAY);
  keep(o);
  const octx = { today: TODAY, newId: () => 'old' + ++n };
  o = OLD.applyMutation(o, { kind: 'students', op: 'upsert', item: { id: S1, name: 'Lucía Peña Sáez' } }, octx).data;
  o = OLD.applyMutation(o, { kind: 'tasks', op: 'upsert', item: { id: T2, note: 'Construye el puente' } }, octx).data;
  o = OLD.applyMutation(o, { kind: 'lessons', op: 'upsert', item: { studentId: S1, date: TODAY, time: '18:00' } }, octx).data;
  o = OLD.applyMutation(o, { kind: 'settings', op: 'set', item: { reminderDays: 14 } }, octx).data;
  keep(o);
  // Y la 1.5.2 vuelve a abrirlo con todo.
  const back = L.parseBackup(JSON.stringify(OLD.parseBackup(JSON.stringify(o), TODAY)), TODAY);
  keep(back);
  assert.deepStrictEqual([back.students[0].name, back.settings.reminderDays], ['Lucía Peña Sáez', 14]);
  // Si la 1.5.1 borra una tarea vinculada deja el vínculo; la 1.5.2 abre el archivo y descarta solo ese vínculo.
  const dangling = OLD.applyMutation(o, { kind: 'tasks', op: 'delete', id: T1 }, octx).data;
  const oldPlan = dangling.students.find((s) => s.id === S1).plan;
  assert.ok(oldPlan.topics.some((t) => t.taskIds.includes(T1)), 'la 1.5.1 deja el vínculo colgante');
  const fixed = L.parseBackup(JSON.stringify(dangling), TODAY);
  const want = { ...oldPlan, topics: oldPlan.topics.map((t) => ({ ...t, taskIds: t.taskIds.filter((x) => x !== T1) })) };
  assert.deepStrictEqual(fixed.students.find((s) => s.id === S1).plan, want);
  assert.deepStrictEqual(fixed.plans, file.plans);
  assert.ok(fixed.tasks.some((t) => t.id === T2) && !fixed.tasks.some((t) => t.id === T1));
}

// ---------- Almacenamiento: importar copias con y sin plan, exportar ----------
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-crm-v152-'));
  const st = createStore(dir, { now: () => new Date(2026, 10, 28, 10) });
  const withPlan = path.join(dir, 'con-plan.json'), noPlan = path.join(dir, 'sin-plan.json'), out = path.join(dir, 'export.json');
  fs.writeFileSync(withPlan, JSON.stringify(good));
  fs.writeFileSync(noPlan, JSON.stringify(v151));
  st.importFrom(withPlan);
  assert.deepStrictEqual([st.get().plans.length, st.get().students[0].plan.topics.length], [1, 17]);
  st.mutate({ kind: 'students', op: 'topic', id: S1, topicId: 'pri-tac-2', item: { status: 'en curso' } });
  st.exportTo(out);
  const exported = L.parseBackup(fs.readFileSync(out, 'utf8'), TODAY);
  assert.strictEqual(exported.students[0].plan.topics[1].status, 'en curso');
  st.importFrom(noPlan);
  assert.deepStrictEqual([st.get().plans, 'plan' in st.get().students[0]], [[], false]);
  st.importFrom(out);
  assert.strictEqual(st.get().students[0].plan.topics[1].status, 'en curso', 'restablecer la copia exportada recupera el plan');
  // Una copia con un estado no válido no se importa y no cambia nada.
  const broken = clone(good); broken.students[0].plan.topics[0].status = 'listo';
  fs.writeFileSync(noPlan, JSON.stringify(broken));
  err(() => st.importFrom(noPlan), /Estado del tema no válido/);
  assert.strictEqual(st.get().students[0].plan.topics[1].status, 'en curso');
  // Mutación no válida: no se escribe nada.
  const before = fs.readFileSync(st.file, 'utf8');
  err(() => st.mutate({ kind: 'students', op: 'topic', id: S1, topicId: 'pri-tac-1', item: { status: 'x' } }), /no válido/);
  assert.strictEqual(fs.readFileSync(st.file, 'utf8'), before);
  fs.rmSync(dir, { recursive: true, force: true });
}

// ---------- PDF de progreso ----------
{
  const pd = clone(d);
  pd.students[0].contact = 'Madre 600 111 222';
  pd.students[0].plan.name = 'Plan <b>de</b> Lucía';
  pd.students[0].plan.topics[0].note = 'Nota <i>privada</i> del tema';
  const html = R.buildHtml(pd, R.checkOpts({ kind: 'progreso', studentId: S1 }, pd));
  assert.ok(html.includes('Plan de estudio · Plan &lt;b&gt;de&lt;/b&gt; Lucía'));
  assert.ok(html.includes('La clavada') && html.includes('Tareas: Clavada 1') && html.includes('>En curso<') && html.includes('>Dominado<'));
  assert.ok(html.includes('<td>Finales</td><td class="num">1 / 5</td><td class="num">20 %</td>'), 'resumen por bloque');
  assert.ok(!html.includes('privada'), 'sin «Incluir notas» no salen las notas de tema');
  assert.ok(!html.includes('600 111 222'), 'sin contacto');
  const withNotes = R.buildHtml(pd, R.checkOpts({ kind: 'progreso', studentId: S1, includeNotes: true }, pd));
  assert.ok(withNotes.includes('Nota &lt;i&gt;privada&lt;/i&gt; del tema'));
  assert.ok(!withNotes.includes('600 111 222'));
  assert.strictEqual(R.checkOpts({ kind: 'progreso', studentId: S1, includeNotes: 'sí' }, pd).includeNotes, false);
  assert.ok(!R.buildHtml(pd, R.checkOpts({ kind: 'progreso', studentId: S2 }, pd)).includes('Plan de estudio'), 'sin plan, sin sección');
}

console.log('crm v1.5.2 OK');

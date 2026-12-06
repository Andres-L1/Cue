(function () {
  const $ = (id) => document.getElementById(id);
  const nav = $('tools');
  let tools = [];
  let current = 0;
  let locked = true;
  let role = null, listSeq = 0;
  const L = window.LauncherLogic;
  let version = '', upd = '', reason = 'none', phase = 'idle', launchErr = '';
  let access = null; // último estado de acceso recibido

  const VIEWS = ['detail', 'empty', 'profile', 'news'];
  const view = (name) => VIEWS.forEach((v) => { $(v).hidden = v !== name; });
  // Herramienta activa: aria-current y tabindex itinerante (solo ella entra en el orden de Tab; ↑/↓ mueven).
  function markActive(i) {
    nav.querySelectorAll('.tool').forEach((b) => {
      const on = Number(b.dataset.i) === i;
      b.classList.toggle('active', on);
      b.tabIndex = on || (i < 0 && b.dataset.i === '0') ? 0 : -1;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }
  // Botón principal y línea de motivo: un único sitio que decide qué se ve.
  function paintCta() {
    const c = L.cta({ locked, reason, phase, error: launchErr, version, upd });
    $('launchLbl').textContent = c.label;
    $('launch').querySelector('.arrow').hidden = !c.arrow;
    $('launch').dataset.action = c.action;
    $('why').dataset.tone = c.tone;
    $('whyText').textContent = c.line;
  }
  function paintFoot() {
    $('ver').textContent = L.verLine(version, upd);
    $('updState').textContent = L.updLine(upd);
    $('updState').hidden = !L.updLine(upd);
  }
  function paintAccess() {
    if (!access) return;
    const a = L.accessView(access, Date.now());
    $('acc').dataset.tone = a.tone;
    $('accText').textContent = a.text;
    $('accWhen').textContent = a.when;
  }

  function show(i) {
    current = i;
    const t = tools[i];
    markActive(i);
    $('profileBtn').classList.remove('active');
    view('detail');
    if (phase === 'error') { phase = 'idle'; launchErr = ''; }
    paintCta();
    $('dKicker').textContent = `Herramienta ${String(i + 1).padStart(2, '0')}`;
    $('dName').textContent = t.name;
    $('dTagline').textContent = t.tagline;
    $('dDesc').textContent = t.description;
    $('dFeatures').replaceChildren(...t.features.map((f) => {
      const li = document.createElement('li'); li.textContent = f; return li;
    }));
    $('dKeys').replaceChildren(...t.shortcuts.map((s) => {
      const w = document.createElement('span');
      s.keys.forEach((k, n) => {
        if (n) w.append('+');
        const kb = document.createElement('kbd'); kb.textContent = k; w.append(kb);
      });
      const em = document.createElement('em'); em.textContent = s.label; w.append(em);
      return w;
    }));
    $('dPreview').innerHTML = t.preview; // HTML propio de cada herramienta (manifest.js)
    const d = $('detail'); d.style.animation = 'none'; void d.offsetWidth; d.style.animation = '';
  }

  function showProfile() {
    markActive(-1);
    $('profileBtn').classList.add('active');
    view('profile');
    if (locked) $('pCode').focus();
  }

  const NEWS_SEEN = 'chedex.novedadesVistas';
  const fecha = (iso) => ChedexUI.fmt.date(iso);
  function showNews() {
    const [top, ...rest] = window.NOVEDADES;
    markActive(-1);
    $('profileBtn').classList.remove('active');
    $('nVer').textContent = ` · v${top.version}`;
    $('nTag').textContent = top.etiqueta;
    $('nHead').textContent = top.titulo;
    $('nDate').textContent = fecha(top.fecha);
    $('nDate').dateTime = top.fecha;
    $('nList').replaceChildren(...rest.map((n) => ChedexUI.h('li', null,
      ChedexUI.h('span', { class: 'news-tag', text: n.etiqueta }), ChedexUI.h('span', { text: n.titulo }),
      ChedexUI.h('time', { datetime: n.fecha, text: fecha(n.fecha) }))));
    view('news');
    try { localStorage.setItem(NEWS_SEEN, version); } catch { /* sin almacenamiento: se volverá a mostrar */ }
  }
  // Una vez tras cambiar de versión, y solo con acceso (sin acceso manda el Perfil).
  function maybeNews() {
    let seen = null;
    try { seen = localStorage.getItem(NEWS_SEEN); } catch { /* idem */ }
    if (!locked && L.shouldShowNews(seen, version, window.NOVEDADES)) showNews();
  }
  function leaveNews() {
    if (tools.length) show(current);
    else view('empty');
  }

  // Enter, doble clic e «Iniciar» comparten el botón: busy evita abrir dos veces mientras se espera.
  function launch() {
    if (locked) return showProfile(); // «Vincular cuenta»
    if (!tools[current]) return;
    const i = current, id = tools[i].id;
    return ChedexUI.busy($('launch'), async () => {
      phase = 'busy'; launchErr = ''; paintCta();
      const r = await window.launcher.launch(id).catch(() => ({ error: 'No se ha podido abrir la herramienta. Reinicia el launcher e inténtalo de nuevo.' }));
      const err = (r && r.error) || '';
      // Si mientras tanto se eligió otra herramienta, el error no es suyo.
      phase = err && i === current ? 'error' : 'idle'; launchErr = phase === 'error' ? err : '';
      paintCta();
    });
  }

  function build() {
    current = 0;
    tools.sort((a, b) => L.groupOf(a) - L.groupOf(b)); // estable: ↑/↓ y la numeración siguen el orden que se ve
    const buttons = tools.map((t, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tool'; b.dataset.i = i;
      b.innerHTML = '<span class="ico"></span><span class="txt"><b></b><small></small></span>';
      b.querySelector('.ico').innerHTML = t.icon;
      b.querySelector('b').textContent = t.name;
      b.querySelector('small').textContent = t.tagline;
      b.addEventListener('click', () => show(i));
      b.addEventListener('dblclick', launch);
      return b;
    });
    // Con una sola categoría no hace falta título; el admin ve Contenido, Profesores y Herramientas (solo admin).
    const groupOf = L.groupOf;
    const used = new Set(tools.map(groupOf));
    const nodes = [];
    L.GROUPS.forEach(({ label }, g) => {
      if (!used.has(g)) return;
      if (used.size > 1) { const h = document.createElement('p'); h.className = 'group'; h.textContent = label; nodes.push(h); }
      tools.forEach((t, i) => { if (groupOf(t) === g) nodes.push(buttons[i]); });
    });
    nav.replaceChildren(...nodes);
    markActive(-1);
    if (!$('profile').hidden || !$('news').hidden) return;
    if (tools.length) show(0);
    else view('empty'); // rol sin herramientas
  }

  $('launch').addEventListener('click', launch);
  window.addEventListener('keydown', (e) => {
    if (!tools.length || locked || !$('profile').hidden || !$('news').hidden || !$('upgate').hidden) return;
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move) {
      e.preventDefault();
      show(Math.max(0, Math.min(tools.length - 1, current + move)));
      if (nav.contains(document.activeElement)) nav.querySelector(`.tool[data-i="${current}"]`).focus();
    } else if (e.key === 'Enter' && document.activeElement.id !== 'launch') launch();
  });

  $('updBtn').addEventListener('click', () => window.launcher.installUpdate());
  $('upClose').addEventListener('click', () => { $('upgate').hidden = true; });
  // Actualización obligatoria: capa sin «más tarde»; si falla, se ve el error y se puede cerrar (la app vuelve a ser usable).
  window.launcher.onUpdate((s) => {
    const gate = $('upgate'), btn = $('updBtn'), prog = $('upProg'), close = $('upClose');
    gate.hidden = !['available', 'downloading', 'error'].includes(s.state);
    upd = s.state; paintFoot(); paintCta();
    prog.hidden = s.state !== 'downloading';
    close.hidden = s.state !== 'error';
    if (s.state === 'available') {
      $('upTitle').textContent = `Hay una versión nueva (v${s.version})`;
      const size = L.sizeText(s.size); // solo si el servidor de actualizaciones lo indica
      $('upText').textContent = `Actualiza para seguir usando el Launcher. Se reiniciará solo.${size ? ` Descarga: ${size}.` : ''}`;
      btn.hidden = false;
      btn.focus();
    } else if (s.state === 'downloading') {
      btn.hidden = true;
      prog.value = s.percent || 0;
      const p = L.progressText(s);
      $('upText').textContent = `Descargando… ${s.percent || 0}%${p ? ` · ${p}` : ''}`;
    } else if (s.state === 'error') {
      btn.hidden = true;
      $('upTitle').textContent = 'No se pudo actualizar';
      $('upText').textContent = 'Se reintentará más tarde. Mientras, puedes seguir usando el Launcher.';
      close.focus();
    }
  });
  window.launcher.version().then((v) => { version = v; paintFoot(); paintCta(); maybeNews(); });

  // La lista depende del rol: se pide al empezar y cada vez que el rol cambia (sin reiniciar).
  function loadTools() {
    const seq = ++listSeq;
    window.launcher.list().then((l) => { if (seq === listSeq) { tools = l; build(); } });
  }

  // Acceso privado: sin código verificado de Chedex no se puede usar el launcher.
  const REASONS = {
    none: 'Esta app es solo para clientes de Chedex. Genera tu código en chedex.app/launcher (con tu usuario de Lichess) y pégalo aquí.',
    revoked: 'Tu acceso ya no está activo. Si crees que es un error, escríbenos. Si vuelves a ser cliente, genera un código nuevo en chedex.app/launcher.',
    offline: 'No se puede comprobar tu acceso desde hace tiempo. Conéctate a internet y vuelve a intentarlo.',
  };
  function render(s) {
    const wasLocked = locked;
    locked = s.state !== 'ok';
    reason = s.reason || 'none';
    access = { ...access, ...s }; // los avisos de cambio no traen lastCheck: se conserva el último
    paintAccess();
    if (s.role !== role) { role = s.role; loadTools(); }
    const user = s.username ? `@${s.username}` : '';
    $('profileUser').textContent = user || 'Sin vincular';
    $('pTitle').textContent = locked ? 'Vincula tu Launcher' : user || 'Cuenta vinculada';
    $('pHint').textContent = '••••••••' + (s.codeHint || '');
    $('pLinked').hidden = locked;
    $('cloud').hidden = locked;
    if (!locked) cloudStatus();
    $('pForm').hidden = !locked;
    paintCta();
    if (wasLocked && !locked) maybeNews();
    if (locked) {
      $('pText').textContent = REASONS[s.reason] || REASONS.none;
      $('pError').hidden = true;
      showProfile();
    }
  }
  $('pForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('pLink').disabled = true;
    const r = await window.launcher.access.link($('pCode').value);
    $('pLink').disabled = false;
    if (r.ok) { $('pCode').value = ''; render(await window.launcher.access.status()); return; }
    $('pError').textContent = r.error; $('pError').hidden = false;
  });
  $('pSite').addEventListener('click', () => window.launcher.access.openSite());
  $('pUnlink').addEventListener('click', () => window.launcher.access.unlink());
  $('pRefresh').addEventListener('click', async () => {
    const note = $('pRefreshNote');
    $('pRefresh').disabled = true;
    note.textContent = 'Comprobando…'; note.hidden = false;
    const r = await window.launcher.access.refresh();
    $('pRefresh').disabled = false;
    refreshAccess();
    note.textContent = r === 'valid' ? 'Acceso actualizado.' : r === 'invalid' ? '' : 'No se ha podido conectar con Chedex. Se mantiene tu acceso anterior.';
    note.hidden = !note.textContent;
  });
  // Por si la comprobación automática falla. Si hay versión nueva, la capa de actualización aparece sola (update:status).
  const UPD = {
    available: (r) => `Hay una versión nueva (v${r.version}).`, none: () => `Ya tienes la última versión (v${version}).`,
    downloading: () => 'Ya se está descargando una actualización.', dev: () => 'En modo desarrollo no hay actualizaciones.',
    error: () => 'No se ha podido comprobar. Revisa tu conexión a internet e inténtalo de nuevo.',
  };
  $('pUpdate').addEventListener('click', async () => {
    const note = $('pUpdateNote'), btn = $('pUpdate');
    btn.disabled = true; note.textContent = 'Buscando…'; note.hidden = false;
    const r = await window.launcher.checkUpdate().catch(() => ({ state: 'error' }));
    btn.disabled = false;
    note.textContent = (UPD[r && r.state] || UPD.error)(r || {});
    if (r && r.state === 'none') { upd = 'none'; paintFoot(); paintCta(); }
  });
  // Copia en la nube: la contraseña no se guarda; el código de copia (distinto del del launcher) se queda en el proceso principal.
  const cloud = window.launcher.cloud;
  let cloudBackup = null; // metadatos de la copia actual (null = no hay)
  let cloudLinked = false, cloudHint = '', cloudUnknown = false; // cloudUnknown: no se pudo consultar la copia
  const when = (b) => `${new Date(b.createdAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })} · ${b.device === 'pc' ? 'PC' : 'móvil'}${b.app ? ` (v${b.app})` : ''}`;
  function cloudMsg(error, note) {
    $('cError').textContent = error || ''; $('cError').hidden = !error;
    $('cNote').textContent = note || ''; $('cNote').hidden = !note;
  }
  function cloudRender() {
    $('cUnlinked').hidden = cloudLinked;
    $('cLinked').hidden = !cloudLinked;
    $('cHint').textContent = '••••••••' + cloudHint;
    $('cLast').textContent = !cloudLinked ? 'Vincula tu código de copia para usar la copia en la nube'
      : cloudUnknown ? '' : cloudBackup ? `Última copia: ${when(cloudBackup)}` : 'Todavía no hay ninguna copia en la nube.';
    $('cPass2').hidden = $('cPass2Label').hidden = !cloudLinked || Boolean(cloudBackup); // la primera vez se pide dos veces
    $('cUpload').disabled = !cloudLinked;
    $('cDownload').disabled = $('cDelete').disabled = !cloudLinked || !cloudBackup;
  }
  async function cloudStatus() {
    const r = await cloud.status().catch(() => ({ ok: false, error: 'No se ha podido conectar con Chedex. Inténtalo de nuevo.' }));
    if (r.ok) cloudSet(r); else { $('cLast').textContent = ''; cloudMsg(r.error); }
  }
  function cloudSet(r) {
    cloudLinked = r.linked; cloudHint = r.hint || ''; cloudBackup = r.backup; cloudUnknown = Boolean(r.error);
    cloudRender();
    if (r.error) cloudMsg(r.error); // p. ej. 401: el servidor dice que generes otro código en chedex.app/copia
  }
  async function cloudLink() {
    $('cLink').disabled = true;
    const r = await cloud.link($('cCode').value).catch(() => ({ ok: false, error: 'No se ha podido guardar el código.' }));
    $('cLink').disabled = false;
    if (!r.ok) return cloudMsg(r.error);
    $('cCode').value = '';
    cloudMsg('', 'Código de copia vinculado.');
    cloudSet(r);
  }
  $('cLink').addEventListener('click', cloudLink);
  $('cCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cloudLink(); } });
  $('cSite').addEventListener('click', () => cloud.openSite());
  // Generar el código desde el Perfil: el main abre chedex.app/copia, sondea y avisa por onPair (el secret no llega aquí).
  const pairWait = (on) => { $('cPairIdle').hidden = on; $('cPairWait').hidden = !on; };
  const PAIR = {
    waiting: (s) => { $('cCheck').textContent = s.check; pairWait(true); },
    done: (s) => { pairWait(false); cloudMsg('', 'Código de copia vinculado.'); cloudSet(s.status); },
    expired: () => { pairWait(false); cloudMsg('El emparejamiento ha caducado. Vuelve a intentarlo.'); },
    error: (s) => { pairWait(false); cloudMsg(s.message); },
  };
  cloud.onPair((s) => { $('cPair').disabled = false; (PAIR[s && s.state] || PAIR.error)(s || {}); });
  $('cPair').addEventListener('click', async () => {
    $('cPair').disabled = true; cloudMsg('');
    const r = await cloud.pairStart().catch(() => ({ ok: false, error: 'No se ha podido conectar con Chedex. Inténtalo de nuevo.' }));
    if (!r.ok) { $('cPair').disabled = false; cloudMsg(r.error); }
  });
  $('cPairCancel').addEventListener('click', () => { cloud.pairCancel(); pairWait(false); $('cPair').disabled = false; });
  $('cUnlink').addEventListener('click', async () => {
    if (!(await ChedexUI.ask({ title: '¿Desvincular el código de copia?', text: 'Se quita de este PC. La copia de la nube no se borra y el launcher sigue vinculado.', ok: 'Desvincular', danger: false }))) return;
    const r = await cloud.unlink();
    if (!r.ok) return cloudMsg(r.error);
    cloudSet({ linked: false, hint: '', backup: null });
    cloudMsg('', 'Código de copia desvinculado.');
  });
  async function cloudBusy(note, fn) {
    const btns = ['cUpload', 'cDownload', 'cDelete'].map($);
    btns.forEach((b) => { b.disabled = true; });
    cloudMsg('', note);
    try { return await fn(); } finally { btns.forEach((b) => { b.disabled = false; }); cloudRender(); }
  }
  const ASK = ['CONFIRM_REPLACE', 'CONFIRM_OVERWRITE']; // otra contraseña / sustituir la copia actual: confirmar y repetir con force
  const clearPass = () => { $('cPass').value = ''; $('cPass2').value = ''; };
  $('cloud').addEventListener('submit', (e) => {
    e.preventDefault();
    cloudBusy('Cifrando y subiendo…', async () => {
      const o = { password: $('cPass').value, repeat: $('cPass2').value };
      let r = await cloud.upload(o);
      if (!r.ok && ASK.includes(r.code) && await ChedexUI.ask({ title: '¿Sustituir la copia de la nube?', text: r.error, ok: 'Sustituir' })) r = await cloud.upload({ ...o, force: true });
      if (!r.ok) return cloudMsg(ASK.includes(r.code) ? '' : r.error);
      clearPass();
      await cloudStatus();
      cloudMsg('', 'Copia subida.');
    });
  });
  $('cDownload').addEventListener('click', async () => {
    if (!cloudBackup) return;
    if (!$('cPass').value) return cloudMsg('Escribe la contraseña de copia.');
    if (!(await ChedexUI.ask({ title: '¿Sustituir los datos de este PC?', text: `Copia del ${when(cloudBackup)}. Se guarda una copia local de los datos actuales en cada herramienta.`, ok: 'Descargar' }))) return;
    cloudBusy('Descargando y descifrando…', async () => {
      const r = await cloud.download({ password: $('cPass').value });
      if (!r.ok) return cloudMsg(r.error);
      clearPass();
      cloudMsg('', 'Copia descargada. Se ha guardado una copia local de los datos anteriores en cada herramienta.');
    });
  });
  $('cDelete').addEventListener('click', async () => {
    if (!(await ChedexUI.ask({ title: '¿Borrar la copia de la nube?', text: 'Se borran la copia actual y la anterior. Tus datos de este PC no cambian.' }))) return;
    cloudBusy('Borrando…', async () => {
      const r = await cloud.remove();
      if (!r.ok) return cloudMsg(r.error);
      cloudBackup = null;
      cloudMsg('', 'Copia de la nube borrada.');
    });
  });
  $('profileBtn').addEventListener('click', showProfile);
  $('lSite').addEventListener('click', () => window.launcher.access.openSite());
  $('lCopy').addEventListener('click', () => cloud.openSite());
  $('lNews').addEventListener('click', showNews);
  $('nClose').addEventListener('click', leaveNews);
  // «comprobado hace X»: se relee el estado (las comprobaciones sin cambios no avisan) y se refresca el texto.
  const refreshAccess = () => window.launcher.access.status().then((s) => { access = { ...access, ...s }; paintAccess(); });
  setInterval(refreshAccess, 60 * 1000);
  window.launcher.access.onChange(render);
  window.launcher.access.status().then(render);
})();

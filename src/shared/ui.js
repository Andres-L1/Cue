// Chedex · utilidades de interfaz comunes de las herramientas (CRM, Torneos): DOM, formatos, avisos y diálogos.
// Los datos del usuario se insertan siempre como texto. Expone window.ChedexUI.
(function () {
  // Fecha ISO real (AAAA-MM-DD). Misma regla que CrmLogic.isDate, copiada para no depender de ninguna herramienta.
  function isDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  // h('button', { class, text, onclick, 'aria-label': … }, …hijos). Nunca usa innerHTML.
  const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'tabIndex']);
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (PROPS.has(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : String(k));
    return el;
  }

  // ---------- Formatos (es-ES) ----------
  const toDate = (iso) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const F = (o) => new Intl.DateTimeFormat('es-ES', o);
  const FMT = {
    short: F({ day: 'numeric', month: 'short', year: 'numeric' }),
    dm: F({ day: 'numeric', month: 'short' }),
    long: F({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    wdm: F({ weekday: 'short', day: 'numeric', month: 'short' }),
    month: F({ month: 'long', year: 'numeric' }),
    wd: F({ weekday: 'short' }),
    stamp: F({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
  };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const fmt = {
    date: (iso) => (isDate(iso) ? FMT.short.format(toDate(iso)) : '—'),
    dm: (iso) => FMT.dm.format(toDate(iso)),
    long: (iso) => cap(FMT.long.format(toDate(iso))),
    wdm: (iso) => cap(FMT.wdm.format(toDate(iso))),
    month: (iso) => cap(FMT.month.format(toDate(iso))),
    wd: (iso) => cap(FMT.wd.format(toDate(iso)).replace('.', '')),
    stamp: (isoTime) => FMT.stamp.format(new Date(isoTime)),
    hours: (min) => { const h = Math.round(min / 6) / 10; return `${String(h).replace('.', ',')} h`; },
    minutes: (m) => (m % 60 === 0 ? `${m / 60} h` : m > 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`),
    count: (n, one, many) => `${n} ${Math.abs(n) === 1 ? one : many}`,
    size: (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 102.4) / 10} KB`.replace('.', ',') : `${Math.round(b / 104857.6) / 10} MB`.replace('.', ',')),
    euroInput: (cents) => (cents / 100).toFixed(2).replace('.', ','),
  };
  // Comparación sin tildes ni mayúsculas para el buscador.
  const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

  // ---------- Avisos ----------
  function notify(text, kind = 'ok') {
    const box = document.getElementById('toasts');
    const t = h('div', { class: 'toast ' + kind, role: kind === 'error' ? 'alert' : 'status' },
      h('span', { text }),
      h('button', { class: 'x', type: 'button', 'aria-label': 'Cerrar aviso', text: '×', onclick: () => t.remove() }));
    for (const old of [...box.children]) if (old.classList.contains(kind) && old.firstChild.textContent === text) old.remove(); // mismo aviso repetido: solo uno
    box.append(t);
    while (box.children.length > 4) box.firstChild.remove();
    if (kind !== 'error') setTimeout(() => t.remove(), 4500); // los errores se quedan hasta cerrarlos
  }

  // ---------- Acciones en curso ----------
  // busy(botón, fn): mientras fn corre (síncrona o promesa) el botón queda deshabilitado, con aria-busy y .is-busy.
  // Una segunda llamada con el mismo botón ocupado no ejecuta fn (devuelve undefined). Restaura aunque fn lance
  // (el error se propaga) y aunque el botón se haya desconectado. Devuelve lo mismo que fn.
  const BUSY = new WeakSet();
  async function busy(el, fn) {
    if (BUSY.has(el)) return undefined;
    BUSY.add(el);
    const wasDisabled = el.disabled;
    const hadFocus = document.activeElement === el;
    el.disabled = true; el.setAttribute('aria-busy', 'true'); el.classList.add('is-busy');
    try {
      return await fn();
    } finally {
      BUSY.delete(el);
      el.disabled = wasDisabled; el.removeAttribute('aria-busy'); el.classList.remove('is-busy');
      // Al deshabilitarlo el navegador le quita el foco: se lo devuelve si nadie lo ha movido a otro sitio.
      if (hadFocus && el.isConnected && !wasDisabled && (!document.activeElement || document.activeElement === document.body)) el.focus();
    }
  }

  // Entrada corta del contenido nuevo de una vista (.view-in en el CSS). Reinicia la animación si ya la tenía.
  function viewIn(el) {
    if (!el) return el;
    el.classList.remove('view-in');
    void el.offsetWidth; // fuerza el recálculo para que la animación vuelva a empezar
    el.classList.add('view-in');
    return el;
  }

  // ---------- Diálogos ----------
  // Devuelve el foco al elemento que abrió el diálogo; si ese elemento se rehízo, al que tenga su mismo data-k.
  function modal(cls, build) {
    const opener = document.activeElement;
    const key = opener && opener.dataset ? opener.dataset.k : '';
    const dlg = h('dialog', { class: 'dlg ' + cls });
    document.body.append(dlg);
    build(dlg);
    dlg.addEventListener('close', () => {
      dlg.remove();
      const back = opener && opener.isConnected ? opener : key && document.querySelector(`[data-k="${CSS.escape(key)}"]`);
      (back || document.getElementById('viewTitle') || document.body).focus();
    });
    dlg.showModal();
    return dlg;
  }

  // Confirmación propia (no confirm()): Cancelar tiene el foco; Esc cancela.
  function ask({ title, text, ok = 'Borrar', danger = true }) {
    return new Promise((resolve) => {
      let yes = false;
      modal('confirm', (d) => {
        const cancel = h('button', { class: 'btn small ghost', type: 'button', text: 'Cancelar', onclick: () => d.close() });
        add(d, [
          h('h2', { id: 'askT', text: title }),
          h('p', { id: 'askP', text }),
          h('div', { class: 'row end' }, cancel,
            h('button', { class: 'btn small' + (danger ? ' danger' : ''), type: 'button', text: ok, onclick: () => { yes = true; d.close(); } })),
        ]);
        d.setAttribute('aria-labelledby', 'askT'); d.setAttribute('aria-describedby', 'askP');
        d.addEventListener('close', () => resolve(yes));
        setTimeout(() => cancel.focus());
      });
    });
  }

  // Elegir una opción entre varias (p. ej. «Solo esta» / «Esta y las siguientes»). Esc o Cancelar → null. Foco en la primera.
  function choose({ title, text, options }) {
    return new Promise((resolve) => {
      let value = null;
      modal('confirm', (d) => {
        const btns = options.map(([v, label, cls]) => h('button', { class: 'btn small ' + (cls || ''), type: 'button', text: label, onclick: () => { value = v; d.close(); } }));
        add(d, [
          h('h2', { id: 'chT', text: title }),
          h('p', { id: 'chP', text }),
          h('div', { class: 'row end' }, h('button', { class: 'btn small ghost', type: 'button', text: 'Cancelar', onclick: () => d.close() }), btns),
        ]);
        d.setAttribute('aria-labelledby', 'chT'); d.setAttribute('aria-describedby', 'chP');
        d.addEventListener('close', () => resolve(value));
        setTimeout(() => btns[0].focus());
      });
    });
  }

  // Formulario en diálogo.
  // spec = { title, intro?, fields: [{ name, label, type, options?, required?, hint?, placeholder?, half?, mono?, rows?, show?(v), validate?(value, v) }],
  //          values, submit: 'Guardar', onSubmit(v) → { ok, error?, field? }, onDelete?, deleteLabel?, preview?(v) → texto en vivo }
  // type 'checks': casillas de options; su valor es la lista de valores marcados.
  let uid = 0;
  function form(spec) {
    return modal('form-dlg', (d) => {
      const f = h('form', { novalidate: true });
      const els = {};
      const err = h('p', { class: 'form-error', role: 'alert' });
      const grid = h('div', { class: 'fields' });
      for (const fd of spec.fields) {
        const id = 'f' + (++uid);
        const v = spec.values[fd.name];
        let input;
        if (fd.type === 'textarea') input = h('textarea', { id, rows: fd.rows || 3, class: fd.mono ? 'mono' : null, spellcheck: fd.mono ? 'false' : null, placeholder: fd.placeholder, value: v == null ? '' : v });
        else if (fd.type === 'select') {
          input = h('select', { id }, fd.options.map(([val, lab]) => h('option', { value: val, text: lab })));
          input.value = v == null ? '' : v;
          if (input.selectedIndex < 0) input.selectedIndex = 0;
        } else if (fd.type === 'checks') {
          input = h('div', { class: 'checks' + (fd.inline ? ' inline-checks' : ''), role: 'group', 'aria-labelledby': id + 'l' },
            fd.options.map(([val, lab]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: val, checked: (v || []).includes(val) }), h('span', { text: lab }))));
        } else if (fd.type === 'checkbox') input = h('input', { id, type: 'checkbox', checked: Boolean(v) });
        else input = h('input', {
          id, type: fd.type === 'money' ? 'text' : fd.type || 'text', inputmode: fd.type === 'money' ? 'decimal' : null,
          min: fd.min, max: fd.max, step: fd.step, placeholder: fd.placeholder, autocomplete: 'off', class: fd.mono ? 'mono' : null, value: v == null ? '' : v,
        });
        const msg = h('p', { class: 'field-msg', id: id + 'm' });
        input.setAttribute('aria-describedby', id + 'm');
        const wrap = fd.type === 'checks'
          ? h('div', { class: 'field' + (fd.half ? ' half' : '') }, h('span', { class: 'flabel', id: id + 'l', text: fd.label + (fd.required ? ' *' : '') }), input,
            fd.hint ? h('p', { class: 'field-hint', text: fd.hint }) : null, msg)
          : fd.type === 'checkbox'
          ? h('div', { class: 'field check' + (fd.half ? ' half' : '') }, h('label', { for: id }, input, h('span', { text: fd.label })), msg)
          : h('div', { class: 'field' + (fd.half ? ' half' : '') }, h('label', { for: id, text: fd.label + (fd.required ? ' *' : '') }), input,
            fd.hint ? h('p', { class: 'field-hint', text: fd.hint }) : null, msg);
        grid.append(wrap);
        els[fd.name] = { fd, input, msg, wrap };
        if (fd.type === 'select') window.chedexSelect(input);
        if ((fd.type === 'date' || fd.type === 'time') && window.chedexPicker) window.chedexPicker(input); // sin picker.js: el nativo
      }
      const values = () => {
        const o = {};
        for (const k in els) { const { fd, input } = els[k]; o[k] = fd.type === 'checkbox' ? input.checked : fd.type === 'checks' ? [...input.querySelectorAll('input:checked')].map((i) => i.value) : fd.type === 'textarea' ? input.value : input.value.trim(); }
        return o;
      };
      const visible = (fd) => !fd.show || fd.show(values());
      const preview = spec.preview ? h('p', { class: 'preview', role: 'status' }) : null;
      const refresh = () => {
        for (const k in els) els[k].wrap.hidden = !visible(els[k].fd);
        if (preview) preview.textContent = spec.preview(values()) || '';
      };
      f.addEventListener('change', refresh); f.addEventListener('input', refresh); refresh();
      const setMsg = (k, text) => {
        const e = els[k]; e.msg.textContent = text || '';
        const target = e.input.hidden ? e.wrap.querySelector('.cs-button') : e.input; // select y fecha/hora con botón propio
        target.setAttribute('aria-invalid', String(Boolean(text)));
      };
      const focusField = (k) => { const e = els[k]; (e.input.hidden ? e.wrap.querySelector('.cs-button') : e.fd.type === 'checks' ? e.input.querySelector('input') : e.input).focus(); };

      const submit = h('button', { class: 'btn small', type: 'submit', text: spec.submit || 'Guardar' });
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.textContent = '';
        const v = values();
        let first = null;
        for (const k in els) {
          const { fd } = els[k];
          let m = '';
          if (visible(fd)) {
            if (fd.required && (v[k] === '' || v[k] == null || (Array.isArray(v[k]) && !v[k].length))) m = typeof fd.required === 'string' ? fd.required : `Falta ${fd.label.toLowerCase()}.`;
            else if (fd.validate) m = fd.validate(v[k], v) || '';
          }
          setMsg(k, m);
          if (m && !first) first = k;
        }
        if (first) { focusField(first); return; }
        submit.disabled = true;
        try {
          const r = await spec.onSubmit(v);
          if (r && r.ok) { d.close(); return; }
          if (r && r.field && els[r.field]) { setMsg(r.field, r.error); focusField(r.field); } else if (r && !r.canceled) err.textContent = (r && r.error) || 'No se pudo guardar.';
        } finally { submit.disabled = false; }
      });

      const titleId = 'dt' + (++uid);
      d.setAttribute('aria-labelledby', titleId);
      add(f, [
        h('h2', { id: titleId, text: spec.title }),
        spec.intro ? h('p', { class: 'dlg-intro', text: spec.intro }) : null,
        grid, preview, err,
        h('div', { class: 'row end' },
          spec.onDelete ? h('button', { class: 'btn small ghost danger-text push', type: 'button', text: spec.deleteLabel || 'Borrar', onclick: async () => { if (await spec.onDelete()) d.close(); } }) : null,
          h('button', { class: 'btn small ghost', type: 'button', text: 'Cancelar', onclick: () => d.close() }),
          submit),
      ]);
      d.append(f);
      setTimeout(() => { const k = spec.fields.find((fd) => visible(fd)); if (k) focusField(k.name); });
    });
  }

  window.ChedexUI = { h, add, fmt, norm, notify, modal, ask, choose, form, toDate, busy, viewIn };
})();

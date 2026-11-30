// Selector de fecha y hora con el diseño de Chedex (mismo modelo que select.js). Oculta el <input type=date|time>,
// que sigue siendo la fuente del valor (ISO AAAA-MM-DD / HH:MM) y recibe 'input' y 'change' al elegir: form() no cambia.
// El foco se queda siempre en el botón (aria-activedescendant); el popup se crea al abrir y se vacía al cerrar.
// shortcut: no observa .value cambiado por código sin lanzar 'input'/'change'; quien lo haga llama a sync().
(() => {
  let uid = 0;
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parse(s)) === s;
  const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d/.test(s);
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const addMonths = (s, n) => {
    const d = parse(s), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return iso(d);
  };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const MONTH = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
  const LONG = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const WD = [['L', 'lunes'], ['M', 'martes'], ['X', 'miércoles'], ['J', 'jueves'], ['V', 'viernes'], ['S', 'sábado'], ['D', 'domingo']];
  const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
  const el = (tag, cls, text, attrs) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    return e;
  };

  function enhance(input) {
    if (input.dataset.cp || (input.type !== 'date' && input.type !== 'time')) return;
    input.dataset.cp = '1';
    const dateKind = input.type === 'date';
    const id = 'cp' + (++uid);
    const wrap = el('div', 'cs cp');
    const btn = el('button', 'cs-button cp-button', null, {
      type: 'button', role: 'combobox', 'aria-haspopup': dateKind ? 'grid' : 'listbox', 'aria-expanded': 'false', 'aria-controls': id + '-pop',
    });
    // en una microtarea: form() llama antes de meter el campo en el documento y aún no hay input.labels
    queueMicrotask(() => { const l = input.labels && input.labels[0]; if (l) btn.setAttribute('aria-label', l.textContent.replace(/ \*$/, '').trim()); });
    const pop = el('div', 'cp-pop ' + (dateKind ? 'cp-date' : 'cp-time'), null, { id: id + '-pop', role: 'dialog', 'aria-label': dateKind ? 'Elegir fecha' : 'Elegir hora' });
    pop.hidden = true;
    pop.addEventListener('mousedown', (e) => e.preventDefault()); // el foco se queda en el botón

    function sync() {
      const v = input.value;
      const empty = dateKind ? !isDate(v) : !isTime(v);
      btn.textContent = empty ? input.placeholder || (dateKind ? 'dd/mm/aaaa' : '--:--') : dateKind ? `${v.slice(8)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : v.slice(0, 5);
      btn.classList.toggle('cp-empty', empty);
      btn.disabled = input.disabled;
    }
    function choose(v) {
      if (v === input.value) return;
      input.value = v;
      sync();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // ---------- Fecha ----------
    let view = ''; // día activo (ISO)
    const okDate = (s) => (!input.min || s >= input.min) && (!input.max || s <= input.max);
    const clamp = (s) => (input.min && s < input.min ? input.min : input.max && s > input.max ? input.max : s);
    function renderDate() {
      const first = parse(view.slice(0, 8) + '01');
      const start = addDays(iso(first), -((first.getDay() + 6) % 7));
      const today = iso(new Date());
      const title = el('div', 'cp-title', cap(MONTH.format(first)), { id: id + '-t', 'aria-live': 'polite' });
      const nav = (text, aria, n) => {
        const b = el('button', 'cp-nav', text, { type: 'button', tabindex: '-1', 'aria-label': aria });
        b.addEventListener('click', () => move(addMonths(view, n)));
        return b;
      };
      const grid = el('table', 'cp-grid', null, { role: 'grid', 'aria-labelledby': id + '-t' });
      const head = el('tr', null, null, { role: 'row' });
      for (const [s, full] of WD) head.append(el('th', null, s, { abbr: full, scope: 'col', role: 'columnheader' }));
      grid.append(el('thead'), el('tbody'));
      grid.tHead.append(head);
      for (let r = 0; r < 6; r++) {
        const tr = el('tr', null, null, { role: 'row' });
        for (let c = 0; c < 7; c++) {
          const s = addDays(start, r * 7 + c);
          const td = el('td', 'cp-day', String(+s.slice(8)), {
            id: `${id}-${s}`, role: 'gridcell', 'aria-label': cap(LONG.format(parse(s))), 'aria-selected': String(s === input.value),
          });
          td.classList.toggle('out', s.slice(0, 7) !== view.slice(0, 7));
          td.classList.toggle('today', s === today);
          td.classList.toggle('active', s === view);
          if (!okDate(s)) td.setAttribute('aria-disabled', 'true');
          else td.addEventListener('click', () => { choose(s); close(); });
          tr.append(td);
        }
        grid.tBodies[0].append(tr);
      }
      const todayBtn = el('button', 'cp-today', 'Hoy', { type: 'button', tabindex: '-1' });
      todayBtn.addEventListener('click', () => (okDate(today) ? (choose(today), close()) : move(today)));
      pop.replaceChildren(el('div', 'cp-head'), grid, el('div', 'cp-foot'));
      pop.firstChild.append(nav('‹', 'Mes anterior', -1), title, nav('›', 'Mes siguiente', 1));
      pop.lastChild.append(todayBtn);
      btn.setAttribute('aria-activedescendant', `${id}-${view}`);
    }
    function move(s) { view = clamp(s); renderDate(); }
    function keyDate(k, shift) {
      const d = parse(view), dow = (d.getDay() + 6) % 7;
      const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -dow, End: 6 - dow };
      if (k in steps) move(addDays(view, steps[k]));
      else if (k === 'PageUp' || k === 'PageDown') move(addMonths(view, (k === 'PageUp' ? -1 : 1) * (shift ? 12 : 1)));
      else if (k === 'Enter' || k === ' ') { if (okDate(view)) { choose(view); close(); } }
      else return false;
      return true;
    }

    // ---------- Hora ----------
    let mins = [], col = 0, ah = 0, am = 0, cols = [];
    function buildTime() {
      const now = new Date();
      const [vh, vm] = isTime(input.value) ? input.value.slice(0, 5).split(':') : [pad(now.getHours()), pad(Math.floor(now.getMinutes() / 5) * 5)];
      mins = Array.from({ length: 12 }, (_, i) => pad(i * 5));
      if (!mins.includes(vm)) mins = [...mins, vm].sort(); // minuto suelto (p. ej. 10:32): se muestra y se conserva
      ah = HOURS.indexOf(vh); am = mins.indexOf(vm); col = 0;
      cols = [[HOURS, 'Horas', 'h'], [mins, 'Minutos', 'm']].map(([vals, aria, p], ci) => {
        const ul = el('ul', 'cp-col', null, { role: 'listbox', 'aria-label': aria });
        vals.forEach((v, i) => {
          const li = el('li', 'cp-opt', v, { id: `${id}-${p}${v}`, role: 'option' });
          li.addEventListener('click', () => {
            col = ci; if (ci) am = i; else ah = i;
            commit(); if (ci) close(); else paintTime();
          });
          ul.append(li);
        });
        return ul;
      });
      pop.replaceChildren(...cols);
      paintTime(true);
    }
    function paintTime(center) {
      const [vh, vm] = isTime(input.value) ? input.value.slice(0, 5).split(':') : [];
      cols.forEach((ul, ci) => {
        const act = ci ? am : ah, sel = ci ? vm : vh;
        ul.classList.toggle('cur', ci === col);
        [...ul.children].forEach((li, i) => { li.classList.toggle('active', i === act); li.setAttribute('aria-selected', String(li.textContent === sel)); });
        // scrollTop a mano: scrollIntoView movería también el diálogo y cerraría el popup
        const li = ul.children[act], top = li.offsetTop - ul.offsetTop;
        if (center) ul.scrollTop = top - (ul.clientHeight - li.offsetHeight) / 2;
        else if (top < ul.scrollTop) ul.scrollTop = top;
        else if (top + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = top + li.offsetHeight - ul.clientHeight;
      });
      btn.setAttribute('aria-activedescendant', cols[col].children[col ? am : ah].id);
    }
    const commit = () => choose(`${HOURS[ah]}:${mins[am]}`);
    function keyTime(k) {
      const n = col ? mins.length : 24, cur = col ? am : ah;
      const to = { ArrowUp: cur - 1, ArrowDown: cur + 1, Home: 0, End: n - 1, PageUp: cur - 6, PageDown: cur + 6 }[k];
      if (to != null) { const v = Math.max(0, Math.min(n - 1, to)); if (col) am = v; else ah = v; }
      else if (k === 'ArrowLeft' || k === 'ArrowRight') col = k === 'ArrowLeft' ? 0 : 1;
      else if (k === 'Enter' || k === ' ') { commit(); close(); return true; }
      else return false;
      paintTime();
      return true;
    }

    // ---------- Abrir y cerrar ----------
    const outside = (e) => { if (!wrap.contains(e.target)) close(); };
    const scrolled = (e) => { if (!pop.contains(e.target)) close(); };
    function open() {
      if (!pop.hidden || btn.disabled) return;
      pop.hidden = false;
      if (dateKind) move(isDate(input.value) ? input.value : iso(new Date())); else buildTime();
      // fixed: no lo recortan los paneles con overflow ni el <dialog> (vive dentro de él, en la capa superior)
      const r = btn.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
      const below = innerHeight - r.bottom - 8;
      pop.style.top = Math.max(8, below >= pop.offsetHeight || below >= r.top ? r.bottom + 6 : r.top - 6 - pop.offsetHeight) + 'px';
      if (!dateKind) paintTime(true); // ya con tamaño real
      btn.setAttribute('aria-expanded', 'true');
      wrap.classList.add('open');
      document.addEventListener('pointerdown', outside);
      addEventListener('resize', close);
      addEventListener('scroll', scrolled, true);
    }
    function close() {
      if (pop.hidden) return;
      pop.hidden = true;
      pop.replaceChildren();
      btn.setAttribute('aria-expanded', 'false');
      btn.removeAttribute('aria-activedescendant');
      wrap.classList.remove('open');
      document.removeEventListener('pointerdown', outside);
      removeEventListener('resize', close);
      removeEventListener('scroll', scrolled, true);
    }

    btn.addEventListener('click', () => (pop.hidden ? open() : close()));
    btn.addEventListener('blur', close);
    btn.addEventListener('keydown', (e) => {
      const k = e.key;
      if (pop.hidden) {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(k)) { e.preventDefault(); open(); }
        return;
      }
      if (k === 'Tab') { close(); return; }
      if (k === 'Escape') { close(); e.stopPropagation(); } // Esc cierra el popup, no el diálogo
      else if (!(dateKind ? keyDate(k, e.shiftKey) : keyTime(k))) return;
      e.preventDefault();
    });
    input.addEventListener('input', sync);
    input.addEventListener('change', sync);

    input.hidden = true;
    input.tabIndex = -1;
    input.after(wrap);
    wrap.append(btn, pop);
    sync();
    return { sync };
  }

  window.chedexPicker = enhance;
})();

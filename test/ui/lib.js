// Utilidades comunes de los arneses de interfaz (se cargan desde el proceso principal de Electron).
// Deben requerirse ANTES que la herramienta: registran los canales IPC y fijan un userData temporal.
const { app, ipcMain, dialog, shell, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');

const ROOT = path.resolve(__dirname, '..', '..');
const UPDATE = process.argv.includes('--update');

function setup(name) {
  // userData temporal: nunca los datos reales de %APPDATA%. Chromium lo mantiene abierto hasta salir: se borran los de ejecuciones previas.
  for (const d of fs.readdirSync(os.tmpdir())) if (d.startsWith(`chedex-ui-${name}-`)) fs.rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true, maxRetries: 2 });
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), `chedex-ui-${name}-`));
  app.setPath('userData', userData);
  const out = path.join(userData, 'salida'); fs.mkdirSync(out);

  const channels = new Set();
  for (const m of ['handle', 'handleOnce', 'on', 'once']) {
    const orig = ipcMain[m].bind(ipcMain);
    ipcMain[m] = (ch, ...rest) => { channels.add(`${m}:${ch}`); return orig(ch, ...rest); };
  }

  // Diálogos y apertura de archivos simulados.
  const H = { nextSave: null, nextOpen: null, opened: [] };
  dialog.showSaveDialog = async () => ({ canceled: !H.nextSave, filePath: H.nextSave });
  dialog.showOpenDialog = async () => ({ canceled: !H.nextOpen, filePaths: H.nextOpen ? [H.nextOpen] : [] });
  dialog.showMessageBox = async () => ({ response: 0 });
  shell.openPath = async (p) => { H.opened.push(p); return ''; };
  shell.openExternal = async (u) => { H.opened.push(u); };

  // Errores: consola (nivel error) de cualquier ventana, excepciones del proceso principal y renderizadores caídos.
  const errs = [], warns = [];
  app.on('web-contents-created', (_e, wc) => {
    wc.on('console-message', (_ev, level, msg, line, src) => {
      if (level >= 3) errs.push(`consola: ${msg} (${src}:${line})`); else if (level === 2) warns.push(msg);
    });
    wc.on('render-process-gone', (_ev, d) => errs.push('renderizador caído: ' + d.reason));
    wc.on('preload-error', (_ev, p, err) => errs.push(`preload ${p}: ${err.message}`));
  });
  process.on('uncaughtException', (e) => errs.push('principal: ' + e.stack));
  process.on('unhandledRejection', (e) => errs.push('principal (promesa): ' + (e && e.stack || e)));

  let fails = 0;
  const ok = (c, msg) => { console.log(c ? 'PASS' : 'FAIL', msg); if (!c) fails++; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(120); } return false; };

  // Herramientas sobre una ventana.
  const ui = (win) => {
    const js = (s) => win.webContents.executeJavaScript(s);
    const send = (e) => win.webContents.sendInputEvent(e);
    const click = async (sel, i = 0) => {
      const r = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})][${i}]; if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);
      if (!r) throw new Error('no existe ' + sel + '[' + i + ']');
      send({ type: 'mouseMove', ...r }); send({ type: 'mouseDown', ...r, button: 'left', clickCount: 1 }); send({ type: 'mouseUp', ...r, button: 'left', clickCount: 1 });
      await wait(250);
    };
    const k = (dk, i = 0) => click(`[data-k="${dk}"]`, i);
    const clickText = async (sel, text) => {
      const i = await js(`[...document.querySelectorAll(${JSON.stringify(sel)})].findIndex((e) => e.textContent.trim() === ${JSON.stringify(text)})`);
      if (i < 0) throw new Error(`no existe ${sel} «${text}»`);
      return click(sel, i);
    };
    const key = async (keyCode) => { send({ type: 'keyDown', keyCode }); if (keyCode.length === 1) send({ type: 'char', keyCode }); if (keyCode === 'Return') send({ type: 'char', keyCode: '\r' }); send({ type: 'keyUp', keyCode }); await wait(150); };
    const type = async (text) => { for (const ch of text) { send({ type: 'char', keyCode: ch }); await wait(6); } await wait(80); };
    const setVal = (sel, v) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const has = (sel) => js(`!!document.querySelector(${JSON.stringify(sel)})`);
    const count = (sel) => js(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
    const texts = (sel) => js(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim()).filter(Boolean)`);
    const dlg = () => has('dialog[open]');
    // Lista ordenada de claves de un objeto global expuesto por el preload (anidadas como «a.b»).
    const apiKeys = (g) => js(`(() => { const out = []; const walk = (o, p) => { for (const k of Object.keys(o)) { out.push(p + k + ':' + typeof o[k]); if (o[k] && typeof o[k] === 'object') walk(o[k], p + k + '.'); } }; if (window[${JSON.stringify(g)}]) walk(window[${JSON.stringify(g)}], ''); return out.sort(); })()`);
    return { js, send, click, k, clickText, key, type, setVal, has, count, texts, dlg, apiKeys };
  };

  const openTool = async (rel) => {
    require(path.join(ROOT, rel)).open();
    const win = BrowserWindow.getAllWindows()[0];
    await new Promise((r) => (win.webContents.isLoading() ? win.webContents.once('did-finish-load', r) : r()));
    win.setSize(1280, 860);
    await wait(700);
    return win;
  };

  // Compara la API con test/ui/snapshots/<name>.json (lo crea si no existe; --update lo reescribe).
  const snapshot = (data) => {
    const file = path.join(__dirname, 'snapshots', name + '.json');
    const now = { ...data, ipc: [...channels].sort() };
    if (UPDATE || !fs.existsSync(file)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(now, null, 2) + '\n');
      ok(true, `snapshot ${UPDATE ? 'reescrito' : 'creado'}: ${path.relative(ROOT, file)}`);
      return;
    }
    const prev = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const key of new Set([...Object.keys(prev), ...Object.keys(now)])) {
      const a = prev[key] || [], b = now[key] || [];
      const gone = a.filter((x) => !b.includes(x)), added = b.filter((x) => !a.includes(x));
      ok(!gone.length && !added.length, `API ${key} igual al snapshot` + (gone.length ? ` · faltan ${gone.join(', ')}` : '') + (added.length ? ` · nuevas ${added.join(', ')}` : ''));
    }
  };

  // Ejecuta el recorrido, informa y cierra con código 0/1.
  const run = (steps) => app.whenReady().then(async () => {
    try { await steps(); } catch (e) { ok(false, 'excepción del arnés: ' + e.stack); }
    await wait(300);
    if (warns.length) console.log(`(avisos de consola, no cuentan como fallo: ${warns.length})`);
    ok(!errs.length, 'sin errores de consola ni excepciones' + (errs.length ? ':\n  ' + errs.join('\n  ') : ''));
    console.log(fails ? `\n${fails} FALLO(S)` : '\nTODO OK');
    app.exit(fails ? 1 : 0);
  });

  return { ROOT, H, out, userData, ok, wait, until, ui, openTool, snapshot, run, errs };
}

module.exports = { setup };

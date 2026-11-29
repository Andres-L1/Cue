// Arranque común de las ventanas de herramientas. Solo lo que hacen todas igual;
// atajos, proyección, always-on-top, avisos, etc. se quedan en el index.js de cada una.
const { BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');

const ICON = path.join(__dirname, '..', '..', 'build', 'icon.png');

// Ventana única: si ya existe la muestra y la enfoca (true); si no, false.
function reuse(win) {
  if (!win || win.isDestroyed()) return false;
  win.show(); win.focus();
  return true;
}

// Ventana endurecida: sandbox, sin menú, sin ventanas nuevas ni navegación. preload/html relativos a dir.
function createWindow(dir, { preload = 'preload.js', html = path.join('renderer', 'index.html'), partition, webPreferences, ...opts }) {
  const win = new BrowserWindow({
    backgroundColor: '#0a0a0b', icon: ICON, autoHideMenuBar: true, ...opts,
    webPreferences: { preload: path.join(dir, preload), ...(partition ? { partition } : {}), sandbox: true, contextIsolation: true, nodeIntegration: false, ...webPreferences },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(dir, html));
  return win;
}

// Sesión propia: se bloquea toda petición que no sea a archivos locales y se deniegan los permisos (salvo allow(perm)).
function lockPartition(name, allow = () => false) {
  const ses = session.fromPartition(name);
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools):/i.test(d.url) }));
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(allow(perm)));
}

// Los canales IPC son del proceso, no de la ventana: se registran una sola vez (flag ipcReady).
function once(fn) {
  let ready = false;
  return (...args) => { if (ready) return; ready = true; return fn(...args); };
}

const owns = (win, sender) => Boolean(win && !win.isDestroyed() && sender === win.webContents);

// handle(canal, fn, flag): solo responde si allowed(remitente, flag); errores como { ok: false, error[, code] }.
function guardedHandle(allowed, { withCode = false } = {}) {
  return (ch, fn, flag) => ipcMain.handle(ch, async (e, ...args) => {
    if (!allowed(e.sender, flag)) return { ok: false, error: 'Ventana no autorizada.' };
    try { return await fn(...args); } catch (err) { return withCode ? { ok: false, error: err.message, code: err.code } : { ok: false, error: err.message }; }
  });
}

module.exports = { ICON, reuse, createWindow, lockPartition, once, owns, guardedHandle };

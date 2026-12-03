const { app, BrowserWindow, ipcMain, safeStorage, shell } = require('electron');
const path = require('path');
const tools = require('./src/tools');
const { setupUpdater } = require('./src/updater');
const { createAccess, SITE_URL } = require('./src/access');
const { createCloudBackup, createBackupCode, createPairing, anyToolOpen, SITE: COPY_SITE } = require('./src/cloud-backup');

let launcherWin = null;
let access = null;

function createLauncher() {
  const win = launcherWin = new BrowserWindow({
    width: 1080, height: 680, minWidth: 780, minHeight: 520,
    backgroundColor: '#0a0a0b', title: 'Chedex Launcher', icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'src', 'launcher', 'preload.js'),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('focus', () => access && access.onFocus());
  win.loadFile(path.join(__dirname, 'src', 'launcher', 'index.html'));
}

// Una sola instancia: si ya hay un launcher abierto, se le pasa el foco y esta se cierra.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => {
  if (!app.isReady()) return;
  if (!launcherWin || launcherWin.isDestroyed()) return createLauncher();
  if (launcherWin.isMinimized()) launcherWin.restore();
  launcherWin.show();
  launcherWin.focus();
});

app.whenReady().then(() => {
  if (!gotLock) return;
  ipcMain.handle('tools:list', () => tools.list(access.status().role));
  access = createAccess({
    file: path.join(app.getPath('userData'), 'access.json'),
    safeStorage,
    send: (s) => { if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send('access:status', s); },
  });
  // Sin acceso verificado no se abre ninguna herramienta; y solo las del rol actual.
  ipcMain.handle('tools:launch', (_e, id) => access.status().state === 'ok' && tools.launch(String(id), access.status().role));
  ipcMain.handle('access:status', () => access.status());
  ipcMain.handle('access:link', (_e, code) => access.link(code));
  ipcMain.handle('access:unlink', () => access.unlink());
  ipcMain.handle('access:refresh', () => access.refresh());
  ipcMain.handle('access:site', () => shell.openExternal(SITE_URL));
  // Copia en la nube: mismos archivos que las herramientas; solo responde a la ventana del launcher.
  const data = (id) => path.join(app.getPath('userData'), id);
  const backupCode = createBackupCode({ file: path.join(app.getPath('userData'), 'cloud-code.json'), safeStorage });
  const cloud = createCloudBackup({
    token: backupCode.get,
    stores: {
      crm: require('./src/tools/crm/store').createStore(data('crm')),
      torneos: require('./src/tools/torneos/store').createStore(data('torneos')),
      seguimiento: require('./src/tools/seguimiento/store').createStore(data('seguimiento')),
    },
    version: app.getVersion(),
    toolsOpen: () => anyToolOpen(BrowserWindow.getAllWindows(), launcherWin, [require('./src/tools/seguimiento').isBusy]), // refresco de Seguimiento en curso
  });
  const cloudHandle = (ch, fn) => ipcMain.handle(ch, async (e, arg) => {
    if (!launcherWin || launcherWin.isDestroyed() || e.sender !== launcherWin.webContents) return { ok: false, error: 'Ventana no autorizada.' };
    try { return { ok: true, ...(await fn(arg && typeof arg === 'object' ? arg : {})) }; } catch (err) { return { ok: false, error: err.message, code: err.code }; }
  });
  cloudHandle('cloud:status', () => cloud.status());
  // Solo se queda guardado un código que el servidor acepta (401 o sin red → no se guarda).
  const linkCode = async (code) => {
    backupCode.link(code);
    const s = await cloud.status();
    if (s.error) { backupCode.unlink(); throw Object.assign(new Error(s.error), { code: s.code }); }
    return s;
  };
  cloudHandle('cloud:link', (a) => linkCode(a.code));
  // Generar el código desde el Perfil: el código recibido se guarda por el mismo camino que uno pegado.
  const pairing = createPairing({
    open: (u) => shell.openExternal(u),
    link: linkCode,
    send: (s) => { if (launcherWin && !launcherWin.isDestroyed()) launcherWin.webContents.send('cloud:pair', s); },
  });
  cloudHandle('cloud:pairStart', () => { pairing.start(); return {}; });
  cloudHandle('cloud:pairCancel', () => { pairing.cancel(); return {}; });
  cloudHandle('cloud:unlink', () => { backupCode.unlink(); return {}; });
  ipcMain.handle('cloud:site', () => shell.openExternal(COPY_SITE));
  cloudHandle('cloud:upload', (a) => cloud.upload({ password: a.password, repeat: a.repeat, force: a.force === true }));
  cloudHandle('cloud:download', (a) => cloud.download({ password: a.password }));
  cloudHandle('cloud:delete', () => cloud.remove());
  createLauncher();
  access.init();
  setupUpdater(() => launcherWin);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createLauncher(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// Estados de la actualización obligatoria. Sin `electron` para poder probarla con node.
function createUpdateFlow({ autoUpdater, send }) {
  let busy = false; // desde «Actualizar ahora» hasta un error
  let seen = null;  // resultado de la última comprobación (para el botón manual del perfil)

  const fail = (e) => {
    console.warn('Updater:', e && e.message);
    if (!busy) return; // sin red al comprobar: la app entra normal
    busy = false;
    send({ state: 'error' });
  };

  autoUpdater.on('update-available', (i) => {
    seen = { state: 'available', version: i.version };
    if (busy) return;
    // Tamaño del instalador si latest.yml lo trae (en Windows, el .exe); si no, no se envía.
    const files = i.files || [], f = files.find((x) => /\.exe$/i.test(x.url)) || files[0];
    send(f && f.size > 0 ? { state: 'available', version: i.version, size: f.size } : { state: 'available', version: i.version });
  });
  autoUpdater.on('update-not-available', () => { seen = { state: 'none' }; if (!busy) send({ state: 'none' }); });
  autoUpdater.on('download-progress', (p) => send({ state: 'downloading', percent: Math.round(p.percent), transferred: p.transferred, total: p.total, bytesPerSecond: p.bytesPerSecond }));
  autoUpdater.on('update-downloaded', () => autoUpdater.quitAndInstall());
  autoUpdater.on('error', fail);

  return {
    async check() {
      try { await autoUpdater.checkForUpdates(); } catch (e) { fail(e); }
    },
    // Comprobación pedida por el usuario: devuelve { state: 'available'|'none'|'error'|'downloading', version? }.
    async checkNow() {
      if (busy) return { state: 'downloading' };
      seen = null;
      try { await autoUpdater.checkForUpdates(); } catch (e) { console.warn('Updater:', e && e.message); return { state: 'error' }; }
      return seen || { state: 'error' };
    },
    install() {
      if (busy) return;
      busy = true;
      send({ state: 'downloading', percent: 0 });
      autoUpdater.downloadUpdate().catch(fail);
    },
  };
}

module.exports = { createUpdateFlow };

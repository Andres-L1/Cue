const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  list: () => ipcRenderer.invoke('tools:list'),
  launch: (id) => ipcRenderer.invoke('tools:launch', id),
  version: () => ipcRenderer.invoke('app:version'),
  onUpdate: (cb) => ipcRenderer.on('update:status', (_e, s) => cb(s)),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  cloud: {
    status: () => ipcRenderer.invoke('cloud:status'),
    upload: (o) => ipcRenderer.invoke('cloud:upload', o),
    download: (o) => ipcRenderer.invoke('cloud:download', o),
    remove: () => ipcRenderer.invoke('cloud:delete'),
    link: (code) => ipcRenderer.invoke('cloud:link', { code }),
    unlink: () => ipcRenderer.invoke('cloud:unlink'),
    openSite: () => ipcRenderer.invoke('cloud:site'),
    pairStart: () => ipcRenderer.invoke('cloud:pairStart'),
    pairCancel: () => ipcRenderer.invoke('cloud:pairCancel'),
    onPair: (cb) => ipcRenderer.on('cloud:pair', (_e, s) => cb(s)),
  },
  access: {
    status: () => ipcRenderer.invoke('access:status'),
    link: (code) => ipcRenderer.invoke('access:link', code),
    unlink: () => ipcRenderer.invoke('access:unlink'),
    refresh: () => ipcRenderer.invoke('access:refresh'),
    openSite: () => ipcRenderer.invoke('access:site'),
    onChange: (cb) => ipcRenderer.on('access:status', (_e, s) => cb(s)),
  },
});

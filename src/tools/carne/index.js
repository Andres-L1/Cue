const { reuse, createWindow, lockPartition, once } = require('../../shared/tool-window');

const PARTITION = 'persist:carne'; // persistente: el progreso (localStorage) sobrevive al cerrar la app
let win = null;

const setup = once(() => lockPartition(PARTITION));

function open() {
  if (reuse(win)) return;
  setup();
  win = createWindow(__dirname, { width: 1100, height: 760, minWidth: 760, minHeight: 560, title: 'Chedex · Carnet', partition: PARTITION });
  win.on('closed', () => { win = null; });
}

module.exports = { open };

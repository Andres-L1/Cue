const { BrowserWindow, ipcMain, dialog } = require('electron');
const { reuse, createWindow, once } = require('../../shared/tool-window');
const fs = require('fs/promises');
const { parsePgn, fetchLichessPgn, fetchStudyPgn } = require('../../shared/pgn');
const { gameIdFromLink, studyFromLink } = require('./renderer/logic');

let win = null;

const setupIpc = once(() => {
  ipcMain.handle('board-video:load', async (_e, req) => {
    try {
      let text = String((req && req.text) || '');
      if (req && req.source === 'link') {
        const study = studyFromLink(text);
        if (study) {
          if (!study.chapterId) throw new Error('Abre un capítulo del estudio y copia su enlace (termina en /idCapítulo).');
          text = await fetchStudyPgn(study.studyId, study.chapterId);
        } else {
          const id = gameIdFromLink(text);
          if (!id) throw new Error('Ese enlace de Lichess no es válido.');
          text = await fetchLichessPgn(id);
        }
      }
      return { ok: true, game: parsePgn(text) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
  ipcMain.handle('board-video:save', async (e, buf) => {
    if (!(buf instanceof ArrayBuffer) || !buf.byteLength) return { ok: false, error: 'El vídeo está vacío.' };
    const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: 'chedex-clip.mp4', filters: [{ name: 'Vídeo MP4', extensions: ['mp4'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    try {
      await fs.writeFile(filePath, Buffer.from(buf));
      return { ok: true, path: filePath };
    } catch {
      return { ok: false, error: 'No se pudo guardar el vídeo en esa carpeta.' };
    }
  });
});

function open() {
  if (reuse(win)) return;
  setupIpc();

  win = createWindow(__dirname, {
    width: 1120, height: 800, minWidth: 860, minHeight: 620, title: 'Chedex · Tablero a vídeo',
    // Sin throttling: la grabación va en tiempo real y no debe frenarse en segundo plano.
    webPreferences: { backgroundThrottling: false },
  });
  win.on('closed', () => { win = null; });
}

module.exports = { open };

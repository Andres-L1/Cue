// Arnés del Perfil (bloque «Copia en la nube» con y sin código de copia). Uso: node_modules\.bin\electron test/ui/perfil.ui.js
// Carga el main.js real con fetch falso: nada sale a chedex.app. Capturas en <userData>/salida (se imprime la ruta).
const T = require('./lib.js').setup('perfil');
const path = require('path'), fs = require('fs');
const { BrowserWindow } = require('electron');

const LAUNCHER = 'L'.repeat(39) + 'LNCH', COPY = 'C'.repeat(39) + 'WXYZ';
const calls = [];
let revoked = false; // el servidor deja de aceptar el código de copia
const PAIR = 'P'.repeat(43), SECRET = 'S'.repeat(43);
const pairSrv = { create: 201, claim: 202 }; // respuestas del emparejamiento (claim 200 = confirmado en la web)
globalThis.fetch = async (url, o = {}) => {
  const auth = (o.headers && o.headers.Authorization) || '';
  calls.push({ url, auth });
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
  if (url.endsWith('/api/launcher/verify')) return res(200, { username: 'ana_lichess', role: 'cliente' });
  if (url.endsWith('/api/backup/pair')) return pairSrv.create === 201 ? res(201, { pair: PAIR, secret: SECRET, check: 'AB2C', url: 'https://chedex.app/copia?pair=' + PAIR, expiresIn: 600 }) : res(pairSrv.create, { error: 'Demasiadas peticiones. Espera unos minutos.' });
  if (url.endsWith('/api/backup/pair/claim')) return pairSrv.claim === 200 ? res(200, { token: COPY }) : res(pairSrv.claim, pairSrv.claim === 202 ? { pending: true } : { error: 'Caducado' });
  if (url.includes('/api/backup')) return auth === 'Bearer ' + COPY && !revoked ? res(404, { error: 'No hay' }) : res(401, { error: 'El código de copia no es válido. Genera uno nuevo en chedex.app/copia.' });
  return res(404, {});
};
// Launcher ya vinculado (sin cifrar, como cuando safeStorage no está disponible).
fs.writeFileSync(path.join(T.userData, 'access.json'), JSON.stringify({ token: LAUNCHER, enc: false, username: 'ana_lichess', role: 'cliente', lastOk: Date.now() }));
require('../../main.js');

T.run(async () => {
  const { ok, until, wait } = T;
  await until(() => BrowserWindow.getAllWindows().length);
  const win = BrowserWindow.getAllWindows()[0];
  await until(() => !win.webContents.isLoading());
  const u = T.ui(win);
  const vis = (id) => u.js(`!document.getElementById('${id}').hidden`);
  const dis = (id) => u.js(`document.getElementById('${id}').disabled`);
  const txt = (id) => u.js(`document.getElementById('${id}').textContent.trim()`);
  const shot = async (name) => { const f = path.join(T.out, name + '.png'); fs.writeFileSync(f, (await win.webContents.capturePage()).toPNG()); console.log('captura:', f); };

  await u.click('#profileBtn');
  ok(await until(async () => (await txt('profileUser')) === '@ana_lichess'), 'nombre del Perfil desde verify del launcher');
  ok(await until(() => vis('cUnlinked')), 'sin código de copia: campo y Vincular');
  ok(!(await vis('cLinked')), 'sin código: no se muestra código vinculado');
  ok(await dis('cUpload') && await dis('cDownload'), 'sin código: Subir y Descargar desactivados');
  ok((await txt('cLast')) === 'Vincula tu código de copia para usar la copia en la nube', 'sin código: texto de aviso');
  ok(!calls.some((c) => c.url.includes('/api/backup')), 'sin código no se llama a /api/backup');
  await shot('perfil-sin-codigo');

  await u.click('#cSite');
  ok(T.H.opened.includes('https://chedex.app/copia'), 'enlace abre chedex.app/copia en el navegador externo');

  await u.setVal('#cCode', 'corto');
  await u.click('#cLink');
  ok(await vis('cError') && /43 caracteres/.test(await txt('cError')), 'formato inválido rechazado');
  ok(!fs.existsSync(path.join(T.userData, 'cloud-code.json')), 'formato inválido no guarda nada');

  await u.setVal('#cCode', COPY);
  await u.click('#cLink');
  ok(await until(() => vis('cLinked')), 'vinculado: se muestra el código');
  ok((await txt('cHint')) === '••••••••WXYZ', 'vinculado: •••••••• + 4 últimos');
  ok(!(await dis('cUpload')), 'vinculado: Subir activo');
  ok(await until(async () => (await txt('cLast')) === 'Todavía no hay ninguna copia en la nube.'), 'vinculado: estado de la copia');
  const bearer = calls.filter((c) => c.url.includes('/api/backup')).map((c) => c.auth);
  ok(bearer.length && bearer.every((a) => a === 'Bearer ' + COPY), 'Bearer con el código de copia, nunca el del launcher');
  ok(!fs.readFileSync(path.join(T.userData, 'cloud-code.json'), 'utf8').includes(COPY) || !require('electron').safeStorage.isEncryptionAvailable(), 'código de copia cifrado si el sistema lo permite');
  await shot('perfil-con-codigo');

  await u.click('#pUnlink'); // desvincular el launcher no borra el código de copia
  await wait(400);
  ok(fs.existsSync(path.join(T.userData, 'cloud-code.json')) && JSON.parse(fs.readFileSync(path.join(T.userData, 'cloud-code.json'), 'utf8')).code, 'desvincular el launcher conserva el código de copia');
  await u.setVal('#pCode', LAUNCHER);
  await u.click('#pLink');
  ok(await until(() => vis('cLinked')), 'al volver a vincular el launcher sigue el código de copia');

  // confirmación propia (ChedexUI.ask): Esc cancela, como confirm() → false
  await u.click('#cUnlink');
  ok(await until(() => u.has('dialog[open] #askT')), 'desvincular la copia: pide confirmación con diálogo propio');
  await wait(200); await shot('perfil-confirmar');
  await u.key('Escape');
  ok(!(await u.dlg()) && await vis('cLinked'), 'Esc cancela: el código de copia sigue vinculado');
  await u.click('#cUnlink');
  await u.clickText('dialog[open] button', 'Desvincular');
  ok(await until(() => vis('cUnlinked')), 'desvincular la copia: vuelve el campo');
  ok(await dis('cUpload') && await dis('cDownload'), 'desvinculado: botones desactivados');
  ok(JSON.parse(fs.readFileSync(path.join(T.userData, 'access.json'), 'utf8')).token, 'desvincular la copia conserva el código del launcher');
  ok(await vis('pLinked'), 'el launcher sigue vinculado');

  // un código con formato válido que el servidor rechaza (401): se muestra su mensaje
  await u.setVal('#cCode', 'X'.repeat(43));
  await u.click('#cLink');
  ok(await until(async () => (await txt('cError')) === 'El código de copia no es válido. Genera uno nuevo en chedex.app/copia.'), '401: mensaje del servidor');
  ok(await vis('cUnlinked') && await dis('cUpload'), '401 al vincular: sigue sin código');
  ok(!JSON.parse(fs.readFileSync(path.join(T.userData, 'cloud-code.json'), 'utf8')).code, '401 al vincular: el código no se guarda');
  await shot('perfil-401');

  // generar el código desde el Perfil (emparejamiento): espera, cancelar, caducado, 429 y confirmado
  const claims = () => calls.filter((c) => c.url.endsWith('/pair/claim')).length;
  ok(await vis('cPairIdle') && (await txt('cPair')) === 'Generar código de copia', 'sin código: botón Generar código de copia');
  await u.click('#cPair');
  ok(await until(() => vis('cPairWait')) && !(await vis('cPairIdle')), 'emparejamiento: panel de espera sustituye al campo');
  ok((await txt('cCheck')) === 'AB2C', 'emparejamiento: código de comprobación grande');
  ok(T.H.opened.includes('https://chedex.app/copia?pair=' + PAIR), 'emparejamiento: abre chedex.app/copia?pair= en el navegador');
  ok(!(await u.js('document.documentElement.outerHTML')).includes(SECRET), 'el secret no llega al renderer');
  ok(await until(() => claims() >= 1, 8000), 'emparejamiento: sondea /pair/claim');
  await shot('perfil-emparejando');
  await u.click('#cPairCancel');
  ok(await vis('cPairIdle') && !(await vis('cPairWait')), 'cancelar: vuelve el botón y el campo');
  const n = claims(); await wait(4000);
  ok(claims() === n, 'cancelar: deja de sondear');

  pairSrv.claim = 410;
  await u.click('#cPair');
  ok(await until(async () => (await txt('cError')) === 'El emparejamiento ha caducado. Vuelve a intentarlo.', 8000), 'caducado: mensaje');
  ok(await vis('cPairIdle') && !(await dis('cPair')), 'caducado: se puede reintentar');

  pairSrv.create = 429;
  await u.click('#cPair');
  ok(await until(async () => (await txt('cError')) === 'Demasiadas peticiones. Espera unos minutos.'), '429: mensaje del servidor');
  ok(await vis('cPairIdle') && !(await dis('cPair')), '429: se puede reintentar');
  await shot('perfil-emparejamiento-429');

  pairSrv.create = 201; pairSrv.claim = 202;
  await u.click('#cPair');
  ok(await until(() => vis('cPairWait')), 'otra vez esperando');
  pairSrv.claim = 200; // el usuario confirma en la web
  ok(await until(() => vis('cLinked'), 8000) && (await txt('cHint')) === '••••••••WXYZ', 'confirmado: Perfil vinculado con el código recibido');
  ok(await until(async () => (await txt('cLast')) === 'Todavía no hay ninguna copia en la nube.'), 'confirmado: estado de la copia');
  const saved = fs.readFileSync(path.join(T.userData, 'cloud-code.json'), 'utf8');
  ok(!saved.includes(SECRET) && (!saved.includes(COPY) || !require('electron').safeStorage.isEncryptionAvailable()), 'confirmado: código cifrado y sin secret');
  await u.click('#cUnlink');
  await u.clickText('dialog[open] button', 'Desvincular');
  ok(await until(() => vis('cUnlinked')), 'desvincular tras emparejar');

  // código guardado que luego el servidor rechaza: se sigue viendo vinculado (para poder desvincularlo) con el mensaje
  await u.setVal('#cCode', COPY);
  await u.click('#cLink');
  ok(await until(() => vis('cLinked')), 'vuelve a vincular');
  revoked = true;
  win.webContents.reload();
  await wait(500); await until(() => !win.webContents.isLoading());
  await u.click('#profileBtn');
  ok(await until(async () => (await txt('cError')).startsWith('El código de copia no es válido')) && await vis('cLinked') && (await txt('cHint')) === '••••••••WXYZ', 'código revocado: vinculado + mensaje del servidor');
  ok((await txt('cLast')) === '', 'código revocado: sin «Todavía no hay ninguna copia»');
});

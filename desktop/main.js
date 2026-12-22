// Zahi Mandi Admin for Windows: opens the site's admin panel, saves a full backup on this computer once a day,
// and shows a Windows notification when something needs the admin. It holds no password; you log in inside it.
const { app, BrowserWindow, Menu, Notification, dialog, shell } = require('electron');
const fs = require('fs'), path = require('path');
const site = new URL(require('./site.json').url).origin, KEEP = 60;
let win, last = '', asked = 0;
const folder = () => path.join(app.getPath('documents'), 'Zahi Mandi Backup');
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);

/** Asks the open page, which is already logged in. Gives null when no admin is logged in. */
const ask = (url) => win.webContents.executeJavaScript(`(async () => { const t = localStorage.getItem('zm_token'); if (!t) return null; const r = await fetch(${JSON.stringify('/api/admin/' + url)}, { headers: { authorization: 'Bearer ' + t } }); return r.ok ? await r.text() : null; })()`).catch(() => null);

async function backup(byHand) {
  const dir = folder(), file = path.join(dir, `zahi-mandi-${today()}.json`);
  if (!byHand && fs.existsSync(file)) return file;
  const text = await ask('backup');
  let ok = false; try { ok = JSON.parse(text).product === 'Zahi Mandi'; } catch { /* not a backup */ }
  if (!ok) { if (byHand) dialog.showMessageBox(win, { message: 'Pehle Super Admin se login karein, phir backup lein.' }); return null; }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file + '.part', text); fs.renameSync(file + '.part', file); // never leaves a half-written backup
  const old = fs.readdirSync(dir).filter((f) => /^zahi-mandi-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().slice(0, -KEEP);
  for (const f of old) fs.unlinkSync(path.join(dir, f));
  if (byHand) dialog.showMessageBox(win, { message: 'Backup ho gaya:\n' + file });
  return file;
}
async function check() {
  if (!win || win.isDestroyed()) return;
  let s; try { s = JSON.parse(await ask('stats')); } catch { return; }
  if (!s) return;
  const n = [s.pending, s.vehicles_pending, s.tips, s.orders, s.reports], sum = n.reduce((a, b) => a + (b || 0), 0), key = n.join();
  if (sum > asked && key !== last) { const x = new Notification({ title: 'Zahi Mandi', body: `${sum} kaam aap ke muntazir hain` }); x.on('click', () => { win.show(); win.loadURL(site + '/#admin'); }); x.show(); }
  asked = sum; last = key;
  await backup(false);
}
function open() {
  win = new BrowserWindow({ width: 1240, height: 860, icon: path.join(__dirname, 'icon.png'), backgroundColor: '#0f5a32', title: 'Zahi Mandi Admin', webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.loadURL(site + '/#admin');
  const out = (u) => { if (/^(https|tel|mailto):/.test(u)) shell.openExternal(u); };
  win.webContents.on('will-navigate', (e, u) => { if (new URL(u).origin !== site) { e.preventDefault(); out(u); } });
  win.webContents.setWindowOpenHandler(({ url }) => { out(url); return { action: 'deny' }; });
  win.webContents.on('did-fail-load', (e, code, text, url, main) => { if (main && code !== -3) win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<body style="font:20px sans-serif;background:#0f5a32;color:#fff;display:grid;place-content:center;height:100vh;text-align:center"><p>Internet nahi mil raha.<br>Menu se "Dobara kholein" dabayein.</p>`)); });
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('pk.zahi.mandi.admin');
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    open();
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Zahi Mandi', submenu: [{ label: 'Admin panel', accelerator: 'Ctrl+1', click: () => win.loadURL(site + '/#admin') }, { label: 'Dobara kholein', accelerator: 'F5', click: () => win.loadURL(site + '/#admin') }, { type: 'separator' }, { label: 'Abhi backup lein', accelerator: 'Ctrl+B', click: () => backup(true) }, { label: 'Backup ka folder', click: () => { fs.mkdirSync(folder(), { recursive: true }); shell.openPath(folder()); } }, { type: 'separator' }, { role: 'quit', label: 'Band karein' }] }, { label: 'Edit', submenu: [{ role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] }, { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }] }]));
    setTimeout(check, 20e3); setInterval(check, 60e3);
  });
}
module.exports = { backup, check, open };

// Runs the Windows app's own code with a stand-in for Electron: backup file, clean-up, notifications, outside links.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const docs = fs.mkdtempSync(path.join(os.tmpdir(), 'zm-')), on = {}, opened = [], notes = []; let answer = {}, nav, winOpen;
class BrowserWindow { constructor() { this.webContents = { on: (k, f) => (on[k] = f), setWindowOpenHandler: (f) => (winOpen = f), executeJavaScript: async (js) => answer[/admin\/(\w+)/.exec(js)[1]] ?? null }; } loadURL(u) { nav = u; } isDestroyed() { return false; } show() {} }
class Notification { constructor(o) { this.o = o; } on() {} show() { notes.push(this.o.body); } }
const fake = { app: { getPath: () => docs, requestSingleInstanceLock: () => true, setAppUserModelId() {}, on() {}, whenReady: () => new Promise(() => {}), quit() {} }, BrowserWindow, Menu: {}, Notification, dialog: { showMessageBox() {} }, shell: { openExternal: (u) => opened.push(u) } };
const load = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? fake : load.call(this, r, ...a); };
const d = createRequire(import.meta.url)('../desktop/main.js'), dir = path.join(docs, 'Zahi Mandi Backup');
test('Windows app: daily backup, only real ones, old ones trimmed', async () => {
  d.open(); assert.equal(nav, 'https://mandi.zahi.pk/#admin'); assert.equal(await d.backup(false), null); assert.ok(!fs.existsSync(dir));
  answer.backup = '<html>login</html>'; assert.equal(await d.backup(false), null);
  fs.mkdirSync(dir); for (let i = 0; i < 70; i++) fs.writeFileSync(path.join(dir, `zahi-mandi-${new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)}.json`), '{}'); fs.writeFileSync(path.join(dir, 'meri-file.json'), 'x');
  answer.backup = '{"product":"Zahi Mandi","users":[]}'; const f = await d.backup(false); assert.equal(fs.readFileSync(f, 'utf8'), answer.backup);
  assert.equal(fs.readdirSync(dir).length, 61); assert.ok(fs.existsSync(path.join(dir, 'meri-file.json')), 'other files are left alone');
});
test('Windows app: tells once about new work, outside links open in the browser', async () => {
  answer.stats = '{"pending":2,"vehicles_pending":0,"tips":1,"orders":0,"reports":0}'; await d.check(); await d.check(); assert.deepEqual(notes, ['3 kaam aap ke muntazir hain']);
  let stopped = 0; on['will-navigate']({ preventDefault: () => stopped++ }, 'https://evil.example/'); on['will-navigate']({ preventDefault: () => stopped++ }, 'https://mandi.zahi.pk/#home'); assert.equal(stopped, 1); assert.deepEqual(winOpen({ url: 'file:///c:/x' }), { action: 'deny' }); assert.deepEqual(opened, ['https://evil.example/']);
});

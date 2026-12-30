const { app, BrowserWindow } = require('electron'); const fs = require('fs');
const log = (...a) => fs.appendFileSync('/tmp/probe.log', a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
log('start');
app.on('open-file', (e, p) => { e.preventDefault(); log('open-file', p); });
app.on('open-url', (e, u) => { e.preventDefault(); log('open-url', u); });
app.on('activate', (e, v) => log('activate', String(v)));
app.whenReady().then(() => { log('ready');
  if (fs.existsSync('/tmp/login')) { try { app.setLoginItemSettings({ openAtLogin: true }); } catch (e) { log('login error', e.message); } log('login', app.getLoginItemSettings()); app.setLoginItemSettings({ openAtLogin: false }); log('login off', app.getLoginItemSettings()); }
  new BrowserWindow({ width: 300, height: 200 }); });
app.on('window-all-closed', () => {});

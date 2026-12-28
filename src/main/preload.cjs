const { contextBridge, ipcRenderer, webUtils } = require('electron');

const EVENTS = new Set(['changed', 'job', 'question', 'task', 'history', 'settings', 'clipboard', 'window-state', 'command', 'focus', 'pause', 'locate']);

contextBridge.exposeInMainWorld('exploraa', {
  call: (method, ...args) => ipcRenderer.invoke('call', method, args),
  on: (event, fn) => { if (EVENTS.has(event)) ipcRenderer.on(event, (_e, data) => fn(data)); },
  drag: (files) => ipcRenderer.send('drag', files),
  pathOf: (file) => webUtils.getPathForFile(file),
});

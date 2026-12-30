import { app, Menu } from 'electron';

/** The macOS menu bar. Items send the same command ids the toolbar uses. */
export function buildMenu(send, openWindow, openGuide) {
  const c = (label, id, accelerator) => ({ label, accelerator, click: (_i, win) => (win ? send(win, id) : id === 'newWindow' && openWindow()) });
  const sep = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about' }, sep, c('Settings…', 'settings', 'CmdOrCtrl+,'), sep, { role: 'services' }, sep,
      { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, sep, { role: 'quit' },
    ] },
    { label: 'File', submenu: [
      c('New Tab', 'newTab', 'CmdOrCtrl+T'), c('New Window', 'newWindow', 'CmdOrCtrl+N'), c('New Folder', 'newFolder', 'CmdOrCtrl+Shift+N'), sep,
      c('Open', 'open'), c('Open in New Tab', 'openTab', 'CmdOrCtrl+Return'), c('Rename', 'rename'), c('Compress to ZIP file', 'compress'), c('Properties', 'properties', 'Alt+Return'), sep,
      c('Move to Trash', 'trash', 'CmdOrCtrl+Backspace'), sep, c('Close Tab', 'closeTab', 'CmdOrCtrl+W'), { role: 'close', accelerator: 'CmdOrCtrl+Shift+W', label: 'Close Window' },
    ] },
    { label: 'Edit', submenu: [
      c('Undo', 'undo', 'CmdOrCtrl+Z'), c('Redo', 'redo', 'CmdOrCtrl+Shift+Z'), sep,
      c('Cut', 'cut', 'CmdOrCtrl+X'), c('Copy', 'copy', 'CmdOrCtrl+C'), c('Paste', 'paste', 'CmdOrCtrl+V'), c('Copy as path', 'copyPath', 'CmdOrCtrl+Shift+C'), sep,
      c('Select All', 'selectAll', 'CmdOrCtrl+A'), c('Invert Selection', 'invertSelection'), sep, c('Find', 'search', 'CmdOrCtrl+F'),
    ] },
    { label: 'View', submenu: [
      ...['Extra large icons', 'Large icons', 'Medium icons', 'Small icons', 'List', 'Details', 'Tiles', 'Content']
        .map((l, i) => c(l, `view:${['xl', 'l', 'm', 's', 'list', 'details', 'tiles', 'content'][i]}`, `CmdOrCtrl+Shift+${i + 1}`)), sep,
      c('Preview Pane', 'previewPane', 'Alt+P'), c('Details Pane', 'detailsPane', 'Alt+Shift+P'), c('Hidden Items', 'toggleHidden', 'CmdOrCtrl+Shift+.'), sep,
      c('Refresh', 'refresh', 'CmdOrCtrl+R'), { role: 'togglefullscreen' },
      ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }]),
    ] },
    { label: 'Go', submenu: [
      c('Back', 'back', 'Alt+Left'), c('Forward', 'forward', 'Alt+Right'), c('Up', 'up', 'CmdOrCtrl+Up'), sep,
      c('Home', 'go:home:'), c('Gallery', 'go:gallery:'), c('This Mac', 'go:mac:'), c('Trash', 'go:trash:'), sep, c('Go to Folder…', 'address', 'CmdOrCtrl+L'),
    ] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'User Guide', click: () => openGuide() }, c('Keyboard Shortcuts', 'shortcuts', 'F1')] },
  ]));
}

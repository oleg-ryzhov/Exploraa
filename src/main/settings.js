import fs from 'node:fs';
import path from 'node:path';

export const DEFAULTS = {
  theme: 'system',            // system | light | dark
  windowButtons: 'windows',   // windows | mac
  startPage: 'home:',
  restoreTabs: true,
  singleClick: false,
  backspace: 'back',          // back | trash
  ctrlClick: 'select',        // select | menu
  confirmTrash: false,
  showHidden: false,
  showExtensions: true,
  showCheckboxes: false,
  compact: false,
  foldersFirst: true,
  folderSizes: false,
  globalShortcut: false,
  photoViewer: true,          // open pictures, videos and music in Exploraá's own viewer
  tips: true,                 // the “Getting started” card, until it is closed
  replaceFinder: true,        // open folders for other apps, and start with the Mac
  startsWithMac: false,       // whether the line above was carried out for the start, so that it can be undone in System Settings
  askToMove: true,            // offer to move to Applications when opened from somewhere else
  trashTip: true,             // the card about Full Disk Access, until it is closed
  showSidebar: true,
  sidePane: 'preview',        // '' | preview | details
  sidebarWidth: 232,
  paneWidth: 340,
  defaultView: { mode: 'details', sort: 'name', desc: false, group: 'none' },
  folderViews: {},
  columns: [
    { id: 'name', width: 250 }, { id: 'mtime', width: 140 }, { id: 'type', width: 130 }, { id: 'size', width: 76 },   // fit next to the preview pane
  ],
  pinned: null,               // filled with the standard folders on first run
  galleryFolders: null,
  recents: [],
  session: [],
  window: null,
  viewerWindow: null,
};

export class Settings {
  constructor(file) {
    this.file = file;
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run or damaged file: use defaults */ }
    this.data = { ...structuredClone(DEFAULTS) };
    for (const k of Object.keys(DEFAULTS)) {
      const ok = DEFAULTS[k] === null || (typeof saved[k] === typeof DEFAULTS[k] && Array.isArray(saved[k]) === Array.isArray(DEFAULTS[k]) && saved[k] !== null);
      if (k in saved && ok) this.data[k] = saved[k];
    }
  }
  set(patch) {
    for (const [k, v] of Object.entries(patch)) if (k in DEFAULTS) this.data[k] = v;
    const views = Object.entries(this.data.folderViews);
    if (views.length > 1000) this.data.folderViews = Object.fromEntries(views.slice(-800));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }
  flush() {
    clearTimeout(this.timer);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 1));
      fs.renameSync(`${this.file}.tmp`, this.file);
    } catch (e) { console.error('Could not save settings:', e.message); }
  }
}

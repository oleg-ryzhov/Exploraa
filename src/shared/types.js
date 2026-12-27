// File-type knowledge shared by the main process and the interface.

const sets = {
  image: 'jpg jpeg jfif png gif webp bmp svg ico avif heic heif tif tiff dng cr2 cr3 nef arw raf orf rw2 nrw pef srw psd jp2',
  video: 'mp4 m4v mov qt webm mkv avi divx wmv asf mpg mpeg mpe m1v m2v vob mts m2ts 3gp 3g2 flv f4v ogv dv mxf',
  audio: 'mp3 m4a aac wav flac ogg oga opus aif aiff aifc wma caf amr ac3 mp2 mka ape wv m4b m4r',
  pdf: 'pdf',
  document: 'doc docx odt rtf rtfd pages tex epub',
  sheet: 'xls xlsx ods csv tsv numbers',
  slides: 'ppt pptx odp key',
  archive: 'zip tar gz tgz bz2 xz 7z rar',
  diskimage: 'dmg iso pkg mpkg',
  code: 'js mjs cjs jsx ts tsx json html htm css scss less xml yaml yml toml ini conf py rb php java kt swift c h cc cpp hpp m mm cs go rs sh bash zsh fish bat ps1 sql lua r pl vue svelte gradle plist',
  text: 'txt md markdown log text rst srt vtt',
  font: 'ttf otf woff woff2 ttc',
  app: 'app exe',
};

const KIND_BY_EXT = new Map();
for (const [kind, list] of Object.entries(sets)) for (const ext of list.split(' ')) KIND_BY_EXT.set(ext, kind);

// Directories that macOS presents as a single file.
export const PACKAGE_EXTS = new Set(
  'app bundle framework photoslibrary musiclibrary tvlibrary rtfd pages numbers key xcodeproj xcworkspace playground pkg mpkg plugin kext prefpane qlgenerator saver fcpbundle logicx band sketch'.split(' ')
);

// Image formats Chromium can decode by itself; the rest are converted by macOS.
export const WEB_IMAGES = new Set('jpg jpeg jfif png gif webp bmp svg ico avif'.split(' '));
export const WEB_VIDEOS = new Set('mp4 m4v mov qt webm mkv 3gp ogv'.split(' '));
export const WEB_AUDIO = new Set('mp3 m4a aac wav flac ogg oga opus m4b m4r'.split(' '));

const TYPE_NAMES = {
  jpg: 'JPEG image', jpeg: 'JPEG image', png: 'PNG image', gif: 'GIF image', webp: 'WebP image', heic: 'HEIC image',
  svg: 'SVG image', tif: 'TIFF image', tiff: 'TIFF image', bmp: 'Bitmap image',
  mp4: 'MP4 video', mov: 'QuickTime movie', mkv: 'MKV video', webm: 'WebM video', avi: 'AVI video', wmv: 'Windows Media video', mpg: 'MPEG video', mpeg: 'MPEG video', mts: 'Camcorder video', m2ts: 'Camcorder video',
  mp3: 'MP3 audio', wav: 'WAV audio', flac: 'FLAC audio', m4a: 'M4A audio', wma: 'Windows Media audio', aif: 'AIFF audio', aiff: 'AIFF audio',
  pdf: 'PDF document', doc: 'Word 97–2003 document', docx: 'Word document', rtf: 'Rich text document', pages: 'Pages document',
  xls: 'Excel 97–2003 worksheet', xlsx: 'Excel worksheet', csv: 'CSV file', numbers: 'Numbers spreadsheet',
  ppt: 'PowerPoint 97–2003 presentation', pptx: 'PowerPoint presentation', key: 'Keynote presentation',
  zip: 'Compressed (zipped) folder', dmg: 'Disk image', pkg: 'Installer package', app: 'Application',
  txt: 'Text document', md: 'Markdown document', html: 'HTML document', json: 'JSON file', js: 'JavaScript file',
  ts: 'TypeScript file', py: 'Python file', sh: 'Shell script', css: 'CSS file', swift: 'Swift file',
};

export function extOf(name) {
  const i = name.lastIndexOf('.');
  return i > 0 && i < name.length - 1 ? name.slice(i + 1).toLowerCase() : '';
}

/** Pictures, videos and sound: what Exploraá's own viewer opens. */
export const isMedia = (entry) => !entry.broken && ['image', 'video', 'audio'].includes(kindOf(entry));

export function kindOf(entry) {
  if (entry.isDir) return 'folder';
  return KIND_BY_EXT.get(entry.ext ?? extOf(entry.name)) || 'file';
}

export function typeName(entry) {
  if (entry.broken) return 'Broken link';
  if (entry.isDir) return entry.link ? 'Folder shortcut' : 'File folder';
  const ext = entry.ext ?? extOf(entry.name);
  return TYPE_NAMES[ext] || (ext ? `${ext.toUpperCase()} file` : 'File');
}

/** Splits "photo.jpg" into ["photo", ".jpg"]; keeps ".tar.gz" together. */
export function splitName(name, isDir = false) {
  if (isDir) return [name, ''];
  const m = /^(.+?)(\.tar\.[a-z0-9]{1,4})$/i.exec(name);
  if (m) return [m[1], m[2]];
  const i = name.lastIndexOf('.');
  return i > 0 && i < name.length - 1 ? [name.slice(0, i), name.slice(i)] : [name, ''];
}

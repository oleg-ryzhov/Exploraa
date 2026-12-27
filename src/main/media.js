// The exploraa:// protocol: serves the interface itself, file contents for
// previews, thumbnails and app icons.
import { app, nativeImage, net, protocol } from 'electron';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { extOf, WEB_IMAGES } from '../shared/types.js';
import { isMac, run } from './mac.js';

const SRC = path.resolve(import.meta.dirname, '..');
const MIME = {
  html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', pdf: 'application/pdf',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav',
  flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg',
};
// Never let a person's file run as a page or script inside the app.
const PREVIEWABLE = /^(image|video|audio)\/|^application\/pdf$/;

export const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
  'img-src exploraa: data: blob:', 'media-src exploraa:', 'frame-src exploraa:', "connect-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');

export function registerScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'exploraa', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
}

const cache = new Map();   // thumbnails, least recently used first
let cacheBytes = 0;
const MAX_CACHE = 96 * 1024 * 1024;
function remember(key, buffer) {
  cache.set(key, buffer); cacheBytes += buffer.length;
  for (const [k, b] of cache) { if (cacheBytes <= MAX_CACHE) break; cache.delete(k); cacheBytes -= b.length; }
}

let running = 0;
const waiting = [];
async function slot(fn) {
  if (running >= 6) await new Promise((r) => waiting.push(r));
  running++;
  // Newest requests first: what is on screen now matters most.
  try { return await fn(); } finally { running--; waiting.pop()?.(); }
}

async function makeThumb(file, size) {
  if (isMac) {
    try {
      const img = await nativeImage.createThumbnailFromPath(file, { width: size, height: size });
      if (!img.isEmpty()) return img.toPNG();
    } catch { /* fall through */ }
  }
  if (/\.(png|jpe?g)$/i.test(file)) {
    const img = nativeImage.createFromBuffer(await fs.readFile(file));
    if (!img.isEmpty()) {
      const { width, height } = img.getSize();
      const k = Math.min(1, size / Math.max(width, height));
      return (k < 1 ? img.resize({ width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)), quality: 'good' }) : img).toPNG();
    }
  }
  return null;
}

async function thumb(file, size, stamp) {
  const key = `${size}|${stamp}|${file}`;
  let png = cache.get(key);
  if (png) { cache.delete(key); cache.set(key, png); } else {
    png = await slot(() => makeThumb(file, size));
    if (!png) return new Response(null, { status: 404 });
    remember(key, png);
  }
  return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=3600' } });
}

/** HEIC, TIFF and camera RAW files are converted once by macOS and cached. */
async function converted(file) {
  if (!isMac) return null;
  const st = await fs.stat(file);
  const dir = path.join(app.getPath('temp'), 'exploraa-previews');
  const out = path.join(dir, `${createHash('sha1').update(`${file}|${st.mtimeMs}|${st.size}`).digest('hex')}.jpg`);
  if (!(await fs.stat(out).catch(() => null))) {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '90', file, '--out', `${out}.tmp.jpg`]);
    await fs.rename(`${out}.tmp.jpg`, out);
  }
  return out;
}
export const clearPreviews = () => fs.rm(path.join(app.getPath('temp'), 'exploraa-previews'), { recursive: true, force: true }).catch(() => {});

async function serveFile(file, request) {
  const type = MIME[extOf(path.basename(file))];
  if (!type || !PREVIEWABLE.test(type)) return new Response(null, { status: 415 });
  const st = await fs.stat(file);
  if (!st.isFile()) return new Response(null, { status: 404 });
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  let start = 0, end = st.size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, st.size - Number(m[2]));
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${st.size}` } });
    status = 206; headers['content-range'] = `bytes ${start}-${end}/${st.size}`;
  }
  headers['content-length'] = String(Math.max(0, end - start + 1));
  if (!st.size) return new Response(null, { status, headers });
  const stream = createReadStream(file, { start, end });
  stream.on('error', () => {});
  return new Response(Readable.toWeb(stream), { status, headers });
}

export function serve() {
  protocol.handle('exploraa', async (request) => {
    const url = new URL(request.url);
    try {
      if (url.host === 'app') {
        const file = path.join(SRC, path.normalize(decodeURIComponent(url.pathname)));
        if (!file.startsWith(SRC + path.sep) || file.startsWith(path.join(SRC, 'main'))) return new Response(null, { status: 403 });
        const res = await net.fetch(pathToFileURL(file).toString());
        return new Response(res.body, { headers: { 'content-type': MIME[extOf(path.basename(file))] || 'text/plain', 'content-security-policy': CSP } });
      }
      const file = decodeURIComponent(url.pathname);
      if (url.host === 'thumb') return await thumb(file, Math.min(1024, Math.max(16, Number(url.searchParams.get('s')) || 96)), url.searchParams.get('v'));
      if (url.host === 'icon') {
        const img = await app.getFileIcon(file, { size: 'normal' });
        return new Response(img.toPNG(), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=3600' } });
      }
      if (url.host === 'file') return await serveFile(file, request);
      if (url.host === 'image') {
        const src = WEB_IMAGES.has(extOf(path.basename(file))) ? file : await converted(file);
        return src ? await serveFile(src, request) : new Response(null, { status: 415 });
      }
    } catch (e) { return new Response(null, { status: e.code === 'ENOENT' ? 404 : 500 }); }
    return new Response(null, { status: 404 });
  });
}

// Plays any video or sound file. Chromium plays the common formats by itself;
// everything else is converted by the main process while it plays.
import { api, fileURL, h } from './dom.js';
import { WEB_AUDIO, WEB_VIDEOS, kindOf } from '../shared/types.js';

const SOUND = /^(aac|mp3|opus|vorbis|flac|pcm_(u8|[su](16|24|32)[lb]e|f32le|mulaw|alaw))$/;
const AHEAD = 40, BEHIND = 60;      // seconds kept ready after and before the current moment
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The volume is kept for good; silence only until the window is closed, so nothing is mute by surprise next time.
const loudness = () => { const v = parseFloat(localStorage.volume); return v > 0 && v <= 1 ? v : 1; };

/** Returns { el, stop }: a <video> or <audio> with controls, and a way to end it. `fail` is called if nothing can play it. */
export function player(f, { autoplay = false, fail = () => {} } = {}) {
  const video = kindOf(f) === 'video';
  const el = h(video ? 'video' : 'audio', { controls: true, autoplay, preload: autoplay ? 'auto' : 'metadata' });
  el.controlsList?.add('nodownload');        // the file is already here
  el.volume = loudness(); el.muted = !!sessionStorage.muted;
  el.addEventListener('volumechange', () => { if (el.volume) localStorage.volume = el.volume; if (el.muted || !el.volume) sessionStorage.muted = 1; else delete sessionStorage.muted; });
  const info = api.probe(f.path).catch(() => null);
  let stopped = false, stream = null, converting = false;
  const convert = async () => {
    if (converting || stopped) return;
    converting = true;
    el.pause(); el.removeAttribute('src');
    const [found] = await Promise.all([info, wait(120)]);     // skip files that are only passed by
    if (stopped) return;
    const failed = () => { if (!stopped) { stop(); fail(); } };
    if (found) stream = converted(el, f, found, autoplay, failed); else failed();
  };
  const stop = () => { if (stopped) return; stopped = true; stream?.stop(); el.pause(); el.removeAttribute('src'); el.load(); };
  if ((video ? WEB_VIDEOS : WEB_AUDIO).has(f.ext)) {
    el.addEventListener('error', convert);
    // A picture or a sound track that Chromium doesn't know is left out without an error.
    if (video) {
      el.addEventListener('loadedmetadata', async () => { if (!converting && !el.videoWidth && (await info)?.video) convert(); });
      // It also always plays the first sound track, even if the film starts with another one.
      info.then((i) => { if (i?.audio && (i.track || !SOUND.test(i.audio))) convert(); });
    }
    el.src = fileURL('file', f.path, `?v=${f.mtime}`);
  } else convert();
  return { el, stop };
}

/** Feeds `el` from the converter, starting again wherever the person jumps to. */
function converted(el, f, info, autoplay, fail) {
  const source = new MediaSource(), url = URL.createObjectURL(source);
  const type = `${info.video ? 'video' : 'audio'}/mp4; codecs="${[info.video && 'avc1.640028', info.audio && 'mp4a.40.2'].filter(Boolean).join(',')}"`;
  let buffer, request = null, timer;
  const settled = async () => { while (buffer.updating) await new Promise((r) => buffer.addEventListener('updateend', r, { once: true })); };
  const has = (t) => { for (let i = 0; i < buffer.buffered.length; i++) if (t >= buffer.buffered.start(i) - 0.2 && t < buffer.buffered.end(i)) return i + 1; return 0; };
  const left = () => { const i = has(el.currentTime); return i ? buffer.buffered.end(i - 1) - el.currentTime : 0; };

  async function load(from) {
    request?.abort();
    const mine = request = new AbortController(), stale = () => mine.signal.aborted;
    let got = 0;
    try {
      if (source.readyState === 'open') buffer.abort();
      if (buffer.buffered.length) { buffer.remove(0, Infinity); await settled(); }
      if (stale()) return;
      buffer.timestampOffset = from;
      const res = await fetch(fileURL('convert', f.path, `?t=${from}&v=${+!!info.video}&a=${info.audio ? info.track : ''}`), { signal: mine.signal });
      if (!res.ok) throw new Error('Not converted');
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (stale()) return;
        if (done) break;
        while (left() > AHEAD) { await wait(250); if (stale()) return; }
        if (el.currentTime > BEHIND * 1.5 && buffer.buffered.length && buffer.buffered.start(0) < el.currentTime - BEHIND * 1.5) { buffer.remove(0, el.currentTime - BEHIND); await settled(); }
        if (stale()) return;
        buffer.appendBuffer(value); got += value.length;
        await settled();
        if (stale()) return;
        // The first picture can come a moment after the asked time.
        const b = buffer.buffered;
        if (b.length && el.readyState < 2 && b.start(0) > el.currentTime && b.start(0) - el.currentTime < 1) el.currentTime = b.start(0);
      }
      if (!from && !buffer.buffered.length) throw new Error(`Nothing to play in ${got} bytes`);
      if (source.readyState === 'open') source.endOfStream();
    } catch { if (!stale()) fail(); }
  }
  const seek = () => { clearTimeout(timer); if (buffer && !has(el.currentTime)) timer = setTimeout(() => load(el.currentTime), 150); };

  source.addEventListener('sourceopen', () => {
    if (buffer) return;
    try { buffer = source.addSourceBuffer(type); } catch { fail(); return; }
    if (info.duration) source.duration = info.duration;
    load(0);
  });
  el.addEventListener('seeking', seek);
  el.addEventListener('error', () => { if (el.src === url) fail(); });
  el.src = url;
  if (autoplay) el.play().catch(() => {});
  return { stop() { clearTimeout(timer); request?.abort(); el.removeEventListener('seeking', seek); URL.revokeObjectURL(url); } };
}

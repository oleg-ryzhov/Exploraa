// Plays what the built-in player can't: old AVI, WMV, MPEG and camcorder files,
// AIFF, Apple Lossless and so on. FFmpeg converts them while they play.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isMac } from './mac.js';

/** The copy inside the app; when run from source, the one built by scripts/ffmpeg.sh or installed on this computer. */
const FFMPEG = [
  path.join(path.dirname(process.execPath), 'ffmpeg'), path.resolve(import.meta.dirname, `../../vendor/ffmpeg-${process.arch}`),
  '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg',
].find((p) => fs.existsSync(p));
const children = new Set();

/** What is in a video or sound file: { duration, video, audio, track }, or null if it can't be read. */
export function probe(file) {
  if (!FFMPEG) return Promise.resolve(null);
  return new Promise((done) => {
    execFile(FFMPEG, ['-hide_banner', '-nostdin', '-i', `file:${file}`], { timeout: 15000 }, (_e, _out, text) => done(readProbe(text)));
  });
}
export function readProbe(text) {
  const streams = (kind) => [...text.matchAll(new RegExp(`^\\s*Stream #.*?: ${kind}: (\\w+)(.*)`, 'gm'))].map(([, codec, rest]) => ({ codec, rest }));
  // Pictures stored inside a song are not video.
  const video = streams('Video').find((s) => !s.rest.includes('(attached pic)'))?.codec || null;
  // A film in several languages says which one it starts with.
  const sounds = streams('Audio'), track = Math.max(0, sounds.findIndex((s) => s.rest.includes('(default)'))), audio = sounds[track]?.codec || null;
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(text);
  return video || audio ? { duration: d ? d[1] * 3600 + d[2] * 60 + +d[3] : 0, video, audio, track } : null;
}

const PICTURE = 'yadif=deint=interlaced,scale=trunc(iw*sar/2)*2:trunc(ih/2)*2,setsar=1,scale=min(1920\\,iw):min(1920\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p';

/** The file from `from` seconds on, as a stream the built-in player understands. `audio` is the number of the sound track, or null for none. */
export function convert(file, from, { video, audio }) {
  if (!FFMPEG) return null;
  const child = spawn(FFMPEG, [
    '-v', 'error', '-nostdin', '-ss', String(from), '-i', `file:${file}`, '-sn', '-dn', '-map_metadata', '-1', '-map_chapters', '-1',
    ...(video ? ['-map', '0:V:0', '-vf', PICTURE, ...(isMac ? ['-c:v', 'h264_videotoolbox', '-allow_sw', '1', '-b:v', '6M'] : ['-c:v', 'libx264', '-preset', 'veryfast']), '-g', '48', '-bf', '0'] : []),
    ...(audio !== null ? ['-map', `0:a:${audio}`, '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000'] : []),
    '-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-frag_duration', '500000', 'pipe:1',
  ], { stdio: ['ignore', 'pipe', 'ignore'] });
  children.add(child);
  child.on('error', () => child.stdout.destroy());
  child.on('close', () => children.delete(child));
  child.stdout.on('close', () => child.kill('SIGKILL'));   // the listener went away: stop working
  return child.stdout;
}
export const stopConverting = () => { for (const c of children) c.kill('SIGKILL'); };
/** How many files are being converted right now. */
export const converting = () => children.size;

/** One still from a video, for formats macOS has no thumbnail for. */
export function still(file, size) {
  if (!FFMPEG) return Promise.resolve(null);
  const at = (seconds) => new Promise((done) => {
    execFile(FFMPEG, ['-v', 'error', '-nostdin', '-ss', String(seconds), '-i', `file:${file}`, '-an', '-sn', '-frames:v', '1', '-vf', `scale=trunc(iw*sar/2)*2:ih,setsar=1,scale=${size}:${size}:force_original_aspect_ratio=decrease`, '-c:v', 'png', '-f', 'image2pipe', 'pipe:1'],
      { encoding: 'buffer', timeout: 15000, maxBuffer: 32e6 }, (e, out) => done(!e && out.length ? out : null));
  });
  return at(1).then((png) => png || at(0));   // shorter than a second
}

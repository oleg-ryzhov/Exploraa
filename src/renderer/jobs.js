// Progress of copying, moving and deleting, and the questions that come up on the way.
import { api, basename, dirname, h, icon } from './dom.js';
import { fmtCount, fmtLongDate, fmtSize, fmtTime } from './format.js';
import { modal } from './popup.js';

const DELAY = 500;          // short jobs never flash a card

export function listenForJobs(app) {
  const { on } = window.exploraa, box = document.getElementById('jobs'), cards = new Map();

  on('job', (d) => {
    let c = cards.get(d.id);
    if (d.state === 'done') { if (c) { clearTimeout(c.timer); c.el.remove(); cards.delete(d.id); } return; }
    if (!c) {
      c = build(d);
      cards.set(d.id, c);
      c.timer = setTimeout(() => box.append(c.el), DELAY);
    }
    c.update(d);
  });

  // Questions wait their turn, so two copies never talk over each other.
  let queue = Promise.resolve();
  on('question', (q) => {
    queue = queue.then(async () => {
      const answer = await (q.type === 'conflict' ? conflict(app, q) : failure(app, q)).catch(() => null);
      await api.answer(q.qid, answer || { action: 'cancel' });
    });
  });
}

function build(first) {
  const title = h('span'), bar = h('progress', { max: 1 }), line = h('small'), file = h('small');
  const pause = h('button', { class: 'tool', title: 'Pause', 'aria-label': 'Pause', onclick: () => api.jobControl(first.id, paused ? 'resume' : 'pause') }, icon('pause', 16));
  const cancel = h('button', { class: 'tool', title: 'Cancel', 'aria-label': 'Cancel', onclick: () => { cancel.disabled = true; api.jobControl(first.id, 'cancel'); } }, icon('dismiss', 16));
  const simple = first.kind === 'busy';
  let paused = false, samples = [];
  const el = h('div', { class: 'job', role: 'status' }, h('header', {}, title, simple ? null : pause, simple ? null : cancel), bar, line, file);
  const update = (d) => {
    title.textContent = d.title;
    if (simple || !d.total) { bar.removeAttribute('value'); line.textContent = simple ? 'Working…' : 'Preparing…'; return; }
    if (!!d.paused !== paused) {
      paused = !!d.paused; samples = [];
      pause.replaceChildren(icon(paused ? 'play' : 'pause', 16)); pause.title = paused ? 'Resume' : 'Pause'; pause.setAttribute('aria-label', pause.title);
      el.classList.toggle('paused', paused);
    }
    const bytes = d.total.size > 0;
    bar.value = Math.min(1, bytes ? d.bytes / d.total.size : d.files / Math.max(1, d.total.files));
    const now = performance.now();
    samples.push([now, d.bytes]); samples = samples.filter(([t]) => now - t < 5000);
    const [t0, b0] = samples[0], speed = now - t0 > 700 ? (d.bytes - b0) / ((now - t0) / 1000) : 0;
    const left = Math.max(0, d.total.files - d.files);
    line.textContent = [
      paused ? 'Paused' : null, bytes ? `${fmtSize(d.bytes)} of ${fmtSize(d.total.size)}` : `${fmtCount(left)} left`,
      !paused && bytes && speed > 0 ? `${fmtSize(speed)}/s` : null, !paused && bytes && speed > 0 ? `${fmtTime((d.total.size - d.bytes) / speed)} left` : null,
    ].filter(Boolean).join(' · ');
    file.textContent = d.current ? basename(d.current) : '';
  };
  return { el, update };
}

const allBox = (text) => h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, h('input', { type: 'checkbox' }), text);
const foot = (list) => h('footer', { class: 'dialog-foot' }, list.map(([label, run, cls, focus]) => h('button', { class: `btn ${cls || ''}`, autofocus: !!focus, onclick: run }, label)));

function conflict(app, q) {
  const all = allBox('Do this for all other conflicts');
  const side = (title, p, s, other) => h('div', {}, h('b', {}, title), h('small', {}, app.pretty(dirname(p))), h('small', {}, s.isDir ? 'Folder' : fmtSize(s.size), !s.isDir && s.size > other.size ? ' (larger)' : ''), h('small', {}, fmtLongDate(s.mtime), s.mtime > other.mtime ? ' (newer)' : ''));
  return modal((close) => {
    const say = (action) => () => close({ action, all: all.querySelector('input').checked });
    return [
      h('div', { class: 'dialog-body' },
        h('p', {}, q.canReplace ? `The destination already has a file named “${basename(q.to)}”.` : `The destination already has ${q.target.isDir ? 'a folder' : 'a file'} named “${basename(q.to)}”, which can’t be replaced by ${q.source.isDir ? 'a folder' : 'a file'}.`),
        h('div', { class: 'choice' }, side(q.kind === 'move' ? 'The one you’re moving' : 'The one you’re copying', q.from, q.source, q.target), side('Already there', q.to, q.target, q.source)), all,
        q.canReplace ? h('p', {}, h('small', {}, 'A file you replace goes to the Trash, so you can undo this.')) : null),
      foot([...(q.canReplace ? [['Replace', say('replace'), 'primary']] : []), ['Keep both', say('keep'), q.canReplace ? '' : 'primary', true], ['Skip', say('skip')], ['Cancel', () => close(null)]]),
    ];
  }, { title: q.canReplace ? 'Replace or skip file' : 'Name already in use', width: 540 });
}

function failure(app, q) {
  const all = allBox('Skip all other items with problems');
  return modal((close) => [
    h('div', { class: 'dialog-body' }, h('p', {}, h('b', {}, basename(q.path || ''))), h('p', {}, q.message), all),
    foot([['Try again', () => close({ action: 'retry' }), 'primary', true], ['Skip', () => close({ action: 'skip', all: all.querySelector('input').checked })], ['Cancel', () => close(null)]]),
  ], { title: 'There’s a problem with this item' });
}

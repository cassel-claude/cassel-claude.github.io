// Everything drawn over the world: speech, journal, prompts, map. Text goes in as text, never as markup.
import { WORDS, NEED, parse, understood, grasp } from './language.js';
import { GRID, PLACES, heights, roadDist } from './terrain.js';
import { sfx } from './audio.js';
import { speak, stop, seconds } from './voice.js';

export const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
export const touch = matchMedia('(pointer: coarse)').matches || /[?&]touch/.test(location.search);

// The heart of the interface: one Japanese line, drawn the way the pilot hears it today.
export function drawLine(box, jp, en, known) {
  box.replaceChildren();
  if (en && understood(jp, known)) { box.append(el('span', 'full', en)); return; }
  for (const t of parse(jp)) {
    if (!t.id) { if (t.text.trim()) box.append(el('span', 'g', t.text.trim())); }
    else if (known.has(t.id)) box.append(el('span', 'k', WORDS[t.id][2]));
    else { const w = el('span', 'w'); w.append(el('b', '', WORDS[t.id][1]), el('i', '', t.text)); box.append(w); }
  }
}

export class UI {
  constructor() { this.tab = 'now'; this.busy = false; this.pool = []; this.capUntil = 0;
    $('next').onclick = () => this.advance?.();
    $('close').onclick = () => this.closeJournal(); $('open').onclick = () => this.openJournal();
    $('shadeNext').onclick = () => this.shadeDone?.();
    if (touch) document.body.classList.add('touch');
  }
  bind(g) { this.g = g; }
  get known() { return this.g.learn.known; }

  // by: whose voice says the Japanese. sayBy: whose voice says the plain English; the narrator's, unless it is speech.
  line({ who, jp, en, shino, bent, say, by, sayBy = 'narrator', p }) { // resolves when the player moves on
    this.busy = true; $('talk').hidden = false; $('who').textContent = who; $('choices').replaceChildren(); $('next').hidden = false;
    $('jp').hidden = !jp; if (jp) drawLine($('jp'), jp, en, this.known); $('en').textContent = say || '';
    const clear = jp && understood(jp, this.known);
    $('via').hidden = !shino; $('viaText').textContent = shino || ''; $('bent').hidden = !(bent && shino && clear);
    $('next').focus({ preventScroll: true }); sfx('turn');
    const jpv = jp && { by, text: jp, p }; speak([jpv, shino && { by: 'shino', text: shino, p: this.g.people.shino }, say && { by: sayBy, text: say, p: sayBy === 'narrator' ? null : p }, jp && say && jpv]);
    return new Promise((ok) => { const t0 = performance.now(); this.advance = () => { if (performance.now() - t0 < 180) return; this.advance = null; stop(); ok({ clear }); }; });
  }
  choose(who, prompt, options, limit, by, p) { // options: strings, or [jp, en]
    this.busy = true; $('talk').hidden = false; $('who').textContent = who; $('via').hidden = $('bent').hidden = true; $('next').hidden = true; this.advance = null;
    const isLine = Array.isArray(prompt); $('jp').hidden = !isLine; if (isLine) drawLine($('jp'), prompt[0], prompt[1], this.known); $('en').textContent = isLine ? '' : prompt; speak([isLine ? { by, text: prompt[0], p } : { by: 'narrator', text: prompt }]);
    return new Promise((ok) => {
      let timer; const done = (i) => { clearTimeout(timer); $('choices').replaceChildren(); this.pick = null; const o = options[i]; if (o) speak([{ by: 'pilot', text: Array.isArray(o) ? o[0] : o, p: this.g.player }], { keep: true }); ok(i); };
      $('choices').replaceChildren(...options.map((o, i) => { const b = el('button'); if (Array.isArray(o)) { const d = el('div', 'jp'); drawLine(d, o[0], o[1], this.known); b.append(d); } else b.textContent = o; b.onclick = () => done(i); return b; }));
      this.pick = (i) => { if (i < options.length) done(i); };
      if (limit) timer = setTimeout(() => done(-1), limit * 1000);
    });
  }
  hush() { $('talk').hidden = true; this.busy = false; this.advance = null; }
  caption(who, jp, en, secs = 4.5, v = { by: 'narrator' }) {
    const text = jp || en, again = !jp && this.capText === text && performance.now() < this.capHush; this.capText = text; this.capHush = performance.now() + 12000; if (!again) speak([{ ...v, text }]); secs = Math.max(secs, seconds(v.by, text) + 0.6);
    const c = $('caption'); c.replaceChildren(); if (who) c.append(el('b', '', who)); if (jp) { const d = el('span', 'jp'); d.style.justifyContent = 'center'; d.style.color = 'inherit'; drawLine(d, jp, en, this.known); d.querySelectorAll('.k,.full').forEach((n) => (n.style.color = '#ecd592')); d.querySelectorAll('.g,i').forEach((n) => (n.style.color = '#cdbf9f')); c.append(d); } else c.append(en); c.hidden = false; this.capUntil = performance.now() + secs * 1000;
  }
  toast(text, glyph, red) { const t = el('div', 'toast' + (red ? ' red' : '')); if (glyph) t.append(el('big', '', glyph)); t.append(el('span', '', text)); $('toasts').append(t); while ($('toasts').children.length > 4) $('toasts').firstChild.remove(); setTimeout(() => t.remove(), 4400); }
  shade(title, lines, button = 'Continue', read = lines) { // read: what the narrator says, where that differs from the page
    this.busy = true; $('shade').hidden = false; $('shadeText').replaceChildren(el('h2', '', title), ...lines.map((l) => (l.startsWith('~') ? el('small', '', l.slice(1)) : el('p', '', l)))); $('shadeNext').textContent = button; $('shadeNext').hidden = false; $('shadeNext').focus({ preventScroll: true }); sfx('chapter'); speak(read.map((text) => ({ by: 'narrator', text })));
    return new Promise((ok) => { this.shadeDone = () => { this.shadeDone = null; stop(); $('shade').hidden = true; this.busy = false; ok(); }; });
  }

  // ---- journal
  openJournal(tab) { if (this.busy || this.g.mode === 'title' || this.g.mode === 'battle') return; if (tab) this.tab = tab; this.reading = true; this.busy = true; $('journal').hidden = false; this.drawJournal(); document.exitPointerLock?.(); }
  closeJournal() { $('journal').hidden = true; this.reading = false; this.busy = false; }
  drawJournal() {
    const S = this.g.S, page = $('page'), T = [['now', 'Now'], ['said', 'What was said'], ['words', 'Words'], ['map', 'Chart']];
    $('tabs').replaceChildren(...T.map(([id, name]) => { const b = el('button', '', name); b.setAttribute('aria-selected', id === this.tab); b.onclick = () => { this.tab = id; this.drawJournal(); }; return b; }));
    page.replaceChildren(); page.scrollTop = 0;
    if (this.tab === 'now') {
      const o = this.g.story.objective(); page.append(el('h3', '', 'To do'), el('p', '', o.text)); if (o.sub) page.append(el('small', '', o.sub));
      const J = this.g.story.sideWork(); if (J.length) { page.append(el('h3', '', 'Side work')); for (const j of [...J].sort((a, b) => ['on', 'new', 'done'].indexOf(a.state) - ['on', 'new', 'done'].indexOf(b.state))) { const d = el('div', 'said job ' + j.state); d.append(el('p', '', j.title + (j.state === 'done' ? ' (done)' : '')), el('small', '', j.text)); page.append(d); } page.append(el('small', '', (touch ? 'Rest' : 'T') + ' passes the time, anywhere quiet.')); }
      page.append(el('h3', '', 'Secrets')); const list = this.g.story.secrets(); if (!list.length) page.append(el('p', '', 'None yet.'));
      for (const s of list) { const d = el('div', 'said'); d.append(el('p', '', s.title)); if (s.jp) { const j = el('div', 'jp'); drawLine(j, s.jp, s.en, this.known); d.append(j); } if (s.note) d.append(el('small', '', s.note)); page.append(d); }
    } else if (this.tab === 'said') {
      page.append(el('h3', '', 'What was said')); page.append(el('small', '', 'You remember the sounds. As you learn words, old conversations change.'));
      for (const l of [...S.log].reverse()) { const d = el('div', 'said'), j = el('div', 'jp'); drawLine(j, l.jp, l.en, this.known); d.append(el('small', '', l.who), j); if (l.shino) { d.append(el('p', '', 'Shino told you: ' + l.shino)); if (l.bent && understood(l.jp, this.known)) d.append(el('p', 'bent', 'That is not what was said.')); } page.append(d); }
      if (!S.log.length) page.append(el('p', '', 'No one has spoken to you yet.'));
    } else if (this.tab === 'words') {
      const ids = Object.keys(WORDS), n = this.known.size; page.append(el('h3', '', `${n} of ${ids.length} words`)); const grid = el('div', 'words');
      for (const id of [...ids.filter((i) => this.known.has(i)), ...ids.filter((i) => !this.known.has(i) && this.g.learn.heard[i])]) { const k = this.known.has(id), d = el('div', k ? '' : 'no'); d.append(el('b', '', WORDS[id][1]), el('span', '', WORDS[id][0]), el('small', '', k ? WORDS[id][2] : `heard ${this.g.learn.heard[id]} of ${NEED}`)); grid.append(d); }
      page.append(grid);
    } else page.append(this.chart());
  }
  chart() { // drawn once, in the manner of a pilot's chart on gold leaf
    if (!this.base) {
      const c = (this.base = document.createElement('canvas')), n = GRID.n; c.width = c.height = n * 3; const x = c.getContext('2d'), im = x.createImageData(n, n), H = (i, j) => heights[j * (n + 1) + i];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const h = H(i, j), land = h > 0, edge = land !== H(Math.min(n, i + 1), j) > 0 || land !== H(i, Math.min(n, j + 1)) > 0; const c3 = edge ? [29, 23, 20] : land ? (h > 34 ? [111, 127, 116] : h > 14 ? [122, 150, 104] : [205, 176, 100]) : h > -2.5 ? [96, 148, 156] : [38, 82, 120]; const q = Math.floor(h / 9) !== Math.floor(H(Math.min(n, i + 1), j) / 9) && land && !edge ? 0.86 : 1; im.data.set([c3[0] * q, c3[1] * q, c3[2] * q, 255], (j * n + i) * 4); }
      const t = document.createElement('canvas'); t.width = t.height = n; t.getContext('2d').putImageData(im, 0, 0); x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, n * 3, n * 3);
      x.fillStyle = '#7a4f2e'; for (let i = 0; i < n * 3; i += 3) for (let j = 0; j < n * 3; j += 3) if (roadDist(GRID.x0 + (i / 3) * 4, GRID.z0 + (j / 3) * 4) < 2.2) x.fillRect(i, j, 2, 2);
    }
    const c = document.createElement('canvas'), n = this.base.width; c.width = n; c.height = n * 0.86; const x = c.getContext('2d'), oy = n * 0.14; x.drawImage(this.base, 0, -oy);
    const at = (wx, wz) => [((wx - GRID.x0) / GRID.size) * n, ((wz - GRID.z0) / GRID.size) * n - oy];
    x.font = '19px Fell, Georgia, serif'; x.textAlign = 'center'; x.lineWidth = 4; x.strokeStyle = '#f1e8d2'; x.fillStyle = '#1d1714';
    for (const p of Object.values(PLACES)) if (p.name) { const [a, b] = at(p.x, p.z); const [al, dx, dy] = { 'Roadside teahouse': ['left', 11, 8], 'Oil merchant\u2019s camp': ['right', -11, -3], 'Kurosaki castle': ['left', 11, 2], 'Isohama village': ['right', -11, 14], 'Hill shrine': ['right', -11, 2] }[p.name] || ['center', 0, -12]; x.textAlign = al; x.strokeText(p.name, a + dx, b + dy); x.fillText(p.name, a + dx, b + dy); x.fillRect(a - 4, b - 4, 8, 8); }
    x.textAlign = 'center';
    const m = this.g.story.objective().at; if (m) { const [a, b] = at(m[0], m[1]); x.save(); x.translate(a, b); x.rotate(Math.PI / 4); x.fillStyle = '#b23320'; x.fillRect(-7, -7, 14, 14); x.strokeStyle = '#f1e8d2'; x.lineWidth = 2; x.strokeRect(-7, -7, 14, 14); x.restore(); }
    for (const j of this.g.story.sideWork()) if (j.state !== 'done') { const [a, b] = at(...j.at); x.save(); x.translate(a, b); x.rotate(Math.PI / 4); x.fillStyle = j.state === 'on' ? '#c98a1e' : '#1b466f'; x.strokeStyle = '#f1e8d2'; x.lineWidth = 2; x.fillRect(-5, -5, 10, 10); x.strokeRect(-5, -5, 10, 10); x.restore(); }
    const p = this.g.mode === 'sail' ? this.g.ship : this.g.player, [a, b] = at(p.x, p.z), h = this.g.mode === 'sail' ? p.h : p.ry; x.save(); x.translate(a, b); x.rotate(-h); x.fillStyle = '#1d1714'; x.strokeStyle = '#f1e8d2'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 13); x.lineTo(8, -9); x.lineTo(-8, -9); x.closePath(); x.fill(); x.stroke(); x.restore();
    if (this.g.S.stage !== 'storm' && this.g.mode !== 'sail') { const [s, t] = at(this.g.ship.x, this.g.ship.z); x.fillStyle = '#1d1714'; x.strokeStyle = '#f1e8d2'; x.lineWidth = 4; x.strokeText('Zeevalk', s + 34, t + 18); x.fillText('Zeevalk', s + 34, t + 18); }
    return c;
  }

  // ---- marks floating over the world
  marks(list, cam, w, h) {
    while (this.pool.length < list.length) { const n = el('div'); $('marks').append(n); this.pool.push(n); }
    if (!this.box || (this.boxAt = (this.boxAt || 0) + 1) % 30 === 0) this.box = $('task').getBoundingClientRect(); const box = this.box;
    this.pool.forEach((n, i) => {
      const m = list[i]; if (!m) { n.style.display = 'none'; return; }
      const v = m.pos.clone().project(cam); let x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h; const behind = v.z > 1;
      if (m.kind === 'eye' || m.kind === 'foe') { if (behind) { n.style.display = 'none'; return; } } else { if (behind) { x = w - x; y = h; } x = Math.min(w - 40, Math.max(40, x)); y = Math.min(h - 90, Math.max(100, y)); if (x < box.right + 26 && y < box.bottom + 18) y = box.bottom + 18; if (x > w - 72) y = Math.max(142, y); } // never on top of the words or the journal button
      n.style.display = ''; n.className = m.kind; n.style.transform = `translate(${x | 0}px,${y | 0}px)`; if (m.kind === 'eye') { n.style.setProperty('--p', `${m.fill * 100}%`); n.style.setProperty('--c', m.hot ? '#b23320' : '#ecd592'); n.textContent = ''; } else if (m.kind === 'foe') { n.style.setProperty('--p', `${m.fill * 100}%`); n.classList.toggle('hot', m.hot); n.textContent = ''; } else n.textContent = m.text || '';
    });
  }
  tick() { if (this.capUntil && performance.now() > this.capUntil) { $('caption').hidden = true; this.capUntil = 0; } }
}
export { grasp };

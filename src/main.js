import './style.css';
import { inView, stagger } from 'motion';
import { animate } from 'motion/mini';
import { createStage, span, CUES } from './stage.js';
import { createForest } from './gl/forest.js';
import { createPlusCanvas } from './gl/splat.js';
import { motifs } from './gl/motifs.js';
import { projects, publications } from './content.js';
import { playSound } from './sound.js';

const $ = (s, r = document) => r.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---- stage: hands, supernova, bloom ---- */
const hero = $('#hero'), lead = $('#lead'), meet = $('#meet');
const words = [];
(function splitLead() {
  // wrap each word so the sentence can resolve word by word; the text itself stays intact
  const walk = (node) => [...node.childNodes].forEach((n) => {
    if (n.nodeType === 3) {
      const f = document.createDocumentFragment();
      n.textContent.split(/( +)/).forEach((w) => {
        if (!w.trim() || w === ' ') { f.append(w); return; }
        const s = document.createElement('span'); s.className = 'w'; s.textContent = w; words.push(s); f.append(s);
      });
      n.replaceWith(f);
    } else walk(n);
  });
  walk($('h2', lead));
  words.push($('p', lead));
})();

const paintText = (p, settle) => {
  const out = span(p, ...CUES.hero);
  hero.style.opacity = 1 - out;
  hero.style.visibility = out >= 1 ? 'hidden' : 'visible';
  // the button between the fingers makes room as soon as they start to move
  const gone = span(p, ...CUES.meet);
  meet.style.opacity = 1 - gone;
  meet.style.visibility = gone >= 1 ? 'hidden' : 'visible';
  const show = span(p, ...CUES.lead) * (settle > 0 ? 1 : 0);
  lead.style.visibility = show > 0 ? 'visible' : 'hidden';
  words.forEach((w, i) => { w.style.opacity = span(show, (i / words.length) * 0.75, (i / words.length) * 0.75 + 0.25); });
};

const ready = createStage({ canvas: $('#stage'), section: $('.stage'), text: [...hero.children], button: meet, reduced }).then((stage) => {
  let on = false, last = 0;
  const loop = (now) => {
    if (!on) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const s = stage.frame(now, dt);
    paintText(s.p, s.settle);
  };
  new IntersectionObserver(([e]) => {
    const was = on; on = e.isIntersecting;
    if (on && !was) { last = performance.now(); requestAnimationFrame(loop); }
  }).observe($('.stage-pin'));
  window.__stage = stage;
  return stage;
}).catch((err) => {
  // no WebGL: keep the words, drop the show
  console.warn('Stage unavailable', err);
  document.documentElement.classList.add('no-gl');
  words.forEach((w) => (w.style.opacity = 1));
});

/* The button plays the supernova and lands on the projects behind it.
   Scrolling, swiping or Escape before the peak hands control back. */
const target = $('#projects');
meet.addEventListener('click', async (ev) => {
  if (reduced || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
  ev.preventDefault();
  const stage = await ready;
  const land = (behavior) => {
    // first the history entry, so that Back returns to where the button was
    if (location.hash !== '#projects') history.pushState(null, '', '#projects');
    target.scrollIntoView({ behavior });
    target.focus({ preventScroll: true });
  };
  if (!stage) return land('smooth');
  let hush = () => {};
  stage.play({
    onBurst() { hush = playSound('supernova'); },
    onStop() { hush(); },
    onPeak() {
      $('.stage').classList.add('over');
      target.classList.add('arriving');
      hideTiles();
      land('instant');
    },
    onClear: showTiles,
    onEnd() {
      $('.stage').classList.remove('over');
      target.classList.remove('arriving');
    },
  });
});
const scrollKeys = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ', 'Escape'];
for (const type of ['wheel', 'touchmove', 'keydown']) {
  addEventListener(type, (ev) => { if (type !== 'keydown' || scrollKeys.includes(ev.key)) window.__stage?.stop(); }, { passive: true });
}

/* ---- buttons answer the mouse with a sound, together with their corners ---- */
document.querySelectorAll('.btn').forEach((btn) => btn.addEventListener('pointerenter', (ev) => {
  if (ev.pointerType !== 'touch') playSound('hover');
}));

/* ---- projects: a grid of squares, featured ones twice as wide ---- */
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const tiles = projects.map((p) => {
  const shot = el('div', { className: 'shot' });
  const cv = p.image ? el('img', { src: p.image, alt: '', loading: 'lazy' }) : el('canvas');
  shot.append(cv);
  const meta = el('div', { className: 'meta' }, el('b', { textContent: p.title }));
  meta.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1 13 13 1M4 1h9v9"/></svg>');
  meta.append(el('span', { className: 't', textContent: p.text }), el('span', { className: 'n', textContent: p.by }), el('span', { className: 'n', textContent: p.year }));
  const a = el('a', { href: p.href }, shot, meta);
  if (p.href === '#') a.addEventListener('click', (e) => e.preventDefault());
  const li = el('li', { className: p.featured ? 'featured' : '' }, a);
  $('#project-list').append(li);
  if (!p.image) createPlusCanvas(cv, [motifs[p.scene]], { cell: (w) => Math.max(3, Math.round(w / 84)), reduced });
  return li;
});
// CSS grid places the tiles; this only finds out which ones share a row, to stagger the small ones.
const narrow = matchMedia('(max-width: 760px)');
const offsetSmall = () => {
  const cols = narrow.matches ? 2 : 4, rows = [];
  let free = 0, side = 0;
  for (const li of tiles) {
    const span = li.classList.contains('featured') ? 2 : 1;
    if (span > free) { rows.push([]); free = cols; }
    rows.at(-1).push(li); free -= span;
  }
  for (const row of rows) {
    const small = row.filter((li) => !li.classList.contains('featured')), beside = small.length < row.length;
    small.forEach((li, i) => {
      li.classList.toggle('low', beside && i === (small.length < 2 || small[0] !== row[0] ? 0 : 1)); // level with the foot of the featured image
      li.classList.toggle('right', cols === 2 && row.length === 1 && side++ % 2 === 1); // alone in a row on phones: left, right, left
    });
  }
};
narrow.addEventListener('change', offsetSmall);
offsetSmall();

/* After the supernova the projects come forward one after the other, growing from 80% to full size.
   Those further down the page do so once they are scrolled into view. */
const cards = tiles.map((li) => li.firstElementChild);
let waiting = [];
function hideTiles() {
  waiting.forEach((stop) => stop());
  waiting = [];
  cards.forEach((a) => a.classList.add('waiting'));
}
function showTiles() {
  const enter = (els) => {
    els.forEach((a) => a.classList.remove('waiting'));
    animate(els, { opacity: [0, 1], transform: ['scale(0.8)', 'scale(1)'] }, { duration: 1.1, delay: stagger(0.15), ease: [0.22, 1, 0.36, 1] })
      .then(() => els.forEach((a) => { a.style.opacity = a.style.transform = ''; }));
  };
  const near = cards.filter((a) => a.getBoundingClientRect().top < innerHeight * 0.95);
  enter(near);
  waiting = cards.filter((a) => !near.includes(a)).map((a) => inView(a, () => enter([a]), { amount: 0.15 }));
}

/* ---- publications ---- */
$('#pubs').append(...publications.map((p) => el('li', {}, el('a', { href: p.href }, el('time', { textContent: p.year }), el('b', { textContent: p.title }), el('span', { textContent: p.text })))));

/* ---- closing landscape ---- */
try { createForest($('#forest'), { reduced }); } catch (e) { console.warn('Forest unavailable', e); }

/* ---- nav backdrop + current section ---- */
const nav = $('.nav');
const pastStage = () => nav.classList.toggle('solid', $('.stage').getBoundingClientRect().bottom < 80);
addEventListener('scroll', pastStage, { passive: true });
pastStage();

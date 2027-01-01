import './style.css';
import { inView, stagger } from 'motion';
import { animate } from 'motion/mini';
import { createStage, span, CUES } from './stage.js';
import { createForest } from './gl/forest.js';
import { gradient } from './gradients.js';
import { projects } from './content.js';
import { loadSounds, playSound } from './sound.js';
import { navBackdrop } from './nav.js';

const $ = (s, r = document) => r.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---- stage: hands and supernova ---- */
const hero = $('#hero'), meet = $('#meet');
const paintText = (p) => {
  const out = span(p, ...CUES.hero);
  hero.style.opacity = 1 - out;
  hero.style.visibility = out >= 1 ? 'hidden' : 'visible';
  // the button between the fingers makes room as soon as they start to move
  const gone = span(p, ...CUES.meet);
  meet.style.opacity = 1 - gone;
  meet.style.visibility = gone >= 1 ? 'hidden' : 'visible';
};

const ready = createStage({ canvas: $('#stage'), section: $('.stage'), text: hero.querySelectorAll('p, h1'), button: meet, reduced }).then((stage) => {
  let on = false, last = 0;
  const loop = (now) => {
    if (!on) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
    const s = stage.frame(now, dt);
    paintText(s.p);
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
loadSounds('hover', 'supernova');
document.querySelectorAll('.btn').forEach((btn) => btn.addEventListener('pointerenter', (ev) => {
  if (ev.pointerType !== 'touch') playSound('hover');
}));

/* ---- projects: a grid of squares, featured ones twice as wide ---- */
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const tiles = projects.map((p, i) => {
  const shot = el('div', { className: 'shot' });
  if (p.image) shot.append(el('img', { src: p.image, alt: '', loading: 'lazy' }));
  else shot.style.background = gradient(i);
  const meta = el('div', { className: 'meta' }, el('b', { textContent: p.title }));
  meta.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1 13 13 1M4 1h9v9"/></svg>');
  meta.append(el('span', { className: 't', textContent: p.text }), el('span', { className: 'n', textContent: p.by }), el('span', { className: 'n', textContent: p.year }));
  const a = el('a', { href: p.href }, shot, meta);
  if (p.href === '#') a.addEventListener('click', (e) => e.preventDefault());
  const li = el('li', { className: p.featured ? 'featured' : '' }, a);
  $('#project-list').append(li);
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

/* ---- closing landscape ---- */
try { createForest($('#forest'), { reduced }); } catch (e) { console.warn('Forest unavailable', e); }

addEventListener('load', () => setTimeout(() => document.documentElement.classList.add('smooth'), 100));

navBackdrop(() => target.getBoundingClientRect().top < 80);

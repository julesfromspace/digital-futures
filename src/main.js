import './style.css';
import { createStage, span, CUES } from './stage.js';
import { createForest } from './gl/forest.js';
import { createPlusCanvas, machine, person, creature } from './gl/splat.js';
import { motifs } from './gl/motifs.js';
import { projects, publications } from './content.js';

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
  stage.play({
    onPeak() {
      $('.stage').classList.add('over');
      target.classList.add('arriving');
      land('instant');
    },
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

/* ---- focus ---- */
const focus = createPlusCanvas($('#focus-canvas'), [machine, person, creature], { cell: innerWidth < 760 ? 5 : 7, reduced });
const arts = [...document.querySelectorAll('.focus-text article')];
const setFocus = (i) => { arts.forEach((a, j) => a.classList.toggle('on', i === j)); focus.show(i); };
setFocus(0);
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setFocus(arts.indexOf(e.target)); }), {
  rootMargin: innerWidth < 760 ? '-62% 0px -34% 0px' : '-48% 0px -48% 0px',
});
arts.forEach((a) => io.observe(a));

/* ---- projects: a reel, one entry in focus at a time ---- */
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const list = $('#project-list'), dots = $('.dots');
const dotBox = el('div'); dots.append(dotBox);
const cards = projects.map((p) => {
  const shot = el('div', { className: 'shot' });
  const cv = p.image ? el('img', { src: p.image, alt: '', loading: 'lazy' }) : el('canvas');
  shot.append(cv);
  const meta = el('div', { className: 'meta' }, el('b', { textContent: p.title }));
  meta.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1 13 13 1M4 1h9v9"/></svg>');
  meta.append(el('span', { className: 't', textContent: p.text }), el('span', { className: 'n', textContent: p.by }), el('span', { className: 'n', textContent: p.year }));
  const a = el('a', { href: p.href }, shot, meta);
  if (p.href === '#') a.addEventListener('click', (e) => e.preventDefault());
  list.append(el('li', {}, a));
  if (!p.image) createPlusCanvas(cv, [motifs[p.scene]], { cell: innerWidth < 760 ? 5 : 7, reduced });
  dotBox.append(el('i'));
  return a;
});
let queued = false;
const reel = () => {
  queued = false;
  const mid = innerHeight / 2;
  let best = 0, bd = 1e9;
  cards.forEach((a, i) => {
    const r = a.parentElement.getBoundingClientRect(), d = (r.top + r.height / 2 - mid) / innerHeight;
    if (Math.abs(d) < bd) { bd = Math.abs(d); best = i; }
    if (Math.abs(d) > 1.3) return;
    const k = Math.min(1, Math.max(0, Math.abs(d) - 0.08) * 1.35);
    a.style.transform = reduced ? '' : `rotateX(${(-Math.sign(d) * k * 9).toFixed(2)}deg) scale(${(1 - k * 0.13).toFixed(4)})`;
    a.style.opacity = 1 - k * 0.45;
  });
  [...dotBox.children].forEach((n, i) => n.classList.toggle('on', i === best));
};
addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(reel); } }, { passive: true });
addEventListener('resize', reel);
reel();

/* ---- publications ---- */
$('#pubs').append(...publications.map((p) => el('li', {}, el('a', { href: p.href }, el('time', { textContent: p.year }), el('b', { textContent: p.title }), el('span', { textContent: p.text })))));

/* ---- closing landscape ---- */
try { createForest($('#forest'), { reduced }); } catch (e) { console.warn('Forest unavailable', e); }

/* ---- nav backdrop + current section ---- */
const nav = $('.nav');
const pastStage = () => nav.classList.toggle('solid', $('.stage').getBoundingClientRect().bottom < 80);
addEventListener('scroll', pastStage, { passive: true });
pastStage();

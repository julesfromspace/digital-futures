import './style.css';
import { stagger } from 'motion';
import { animate } from 'motion/mini';
import { createPlusCanvas, machine, person, creature } from './gl/splat.js';
import { pixelPortrait } from './portrait.js';
import { navBackdrop } from './nav.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* the opening: pixels gather into a flower while the sentence appears word by word */
import('./gl/bloom.js').then(({ createBloom }) => createBloom(document.querySelector('#bloom'), { reduced }))
  .catch((err) => console.warn('Flower unavailable', err));

const lead = document.querySelector('#lead');
if (!reduced && lead.getAnimations().length) { // still hidden, see .lead in style.css
  const words = [];
  const wrap = (node) => [...node.childNodes].forEach((n) => {
    if (n.nodeType !== Node.TEXT_NODE) return wrap(n);
    n.replaceWith(...n.textContent.split(/( +)/).filter(Boolean).map((w) => {
      if (!w.trim()) return w;
      const s = Object.assign(document.createElement('span'), { className: 'w', textContent: w });
      words.push(s);
      return s;
    }));
  });
  wrap(lead.querySelector('h1'));
  words.push(lead.querySelector('p'));
  animate(words, { opacity: [0, 1] }, { duration: 0.8, delay: stagger(0.07, { startDelay: 0.5 }) });
  lead.classList.add('ready');
}

/* the three perspectives, one illustration each */
const scenes = [machine, person, creature];
document.querySelectorAll('.focus canvas').forEach((canvas, i) => createPlusCanvas(canvas, scenes[i], { reduced }));

document.querySelectorAll('.portrait').forEach((figure) => pixelPortrait(figure, { reduced }));

navBackdrop(() => scrollY > 40);

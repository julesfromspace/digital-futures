import './style.css';
import { createPlusCanvas, machine, person, creature } from './gl/splat.js';
import { pixelPortrait } from './portrait.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* three perspectives: the illustration follows the text in view */
const focus = createPlusCanvas(document.querySelector('#focus-canvas'), [machine, person, creature], { cell: innerWidth < 760 ? 5 : 7, reduced });
const arts = [...document.querySelectorAll('.focus-text article')];
const setFocus = (i) => { arts.forEach((a, j) => a.classList.toggle('on', i === j)); focus.show(i); };
setFocus(0);
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setFocus(arts.indexOf(e.target)); }), {
  rootMargin: innerWidth < 760 ? '-62% 0px -34% 0px' : '-48% 0px -48% 0px',
});
arts.forEach((a) => io.observe(a));

document.querySelectorAll('.portrait').forEach((figure) => pixelPortrait(figure, { reduced }));

const nav = document.querySelector('.nav');
const solid = () => nav.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', solid, { passive: true });
solid();

import './style.css';
import { createPlusCanvas, person } from './gl/splat.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
createPlusCanvas(document.querySelector('#info-canvas'), [person], { cell: innerWidth < 760 ? 5 : 7, reduced });

const nav = document.querySelector('.nav');
const solid = () => nav.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', solid, { passive: true });
solid();

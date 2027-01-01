import './style.css';
import { publications } from './content.js';
import { navBackdrop } from './nav.js';

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
document.querySelector('#pubs').append(...publications.map((p) => el('li', {}, el('a', { href: p.href }, el('time', { textContent: p.year }), el('b', { textContent: p.title }), el('span', { textContent: p.text })))));

navBackdrop(() => scrollY > 40);

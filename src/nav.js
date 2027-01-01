import { loadSounds, playSound } from './sound.js';

/* Every link of the nav answers the mouse with a sound; a new one fades out the one before. */
loadSounds('nav');
let hush = () => {};
for (const link of document.querySelectorAll('.nav nav a')) {
  link.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType === 'touch') return;
    hush();
    hush = playSound('nav');
  });
}

/* The nav gets its dark backdrop as soon as content can pass beneath it. */
export function navBackdrop(isNeeded) {
  const nav = document.querySelector('.nav');
  const update = () => nav.classList.toggle('solid', isNeeded());
  addEventListener('scroll', update, { passive: true });
  update();
}

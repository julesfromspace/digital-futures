/* The nav gets its dark backdrop as soon as content can pass beneath it. */
export function navBackdrop(isNeeded) {
  const nav = document.querySelector('.nav');
  const update = () => nav.classList.toggle('solid', isNeeded());
  addEventListener('scroll', update, { passive: true });
  update();
}

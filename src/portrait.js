import { cl, hash } from './gl/splat.js';

/*
 * Hover effect for the portraits: the photo darkens and breaks into pixels, and its light parts
 * return as small pixel characters in white and gray. It spreads from the cursor, and the
 * characters trail a little behind the picture. On touch screens a tap switches it on and off.
 */
const GLYPHS = [ // 5 x 5 pixels, from light to dense
  '..... ..... ..#.. ..... .....',
  '..... ..#.. ..... ..#.. .....',
  '..... ..... .###. ..... .....',
  '..... .###. ..... .###. .....',
  '..... ..#.. .###. ..#.. .....',
  '#...# ...#. ..#.. .#... #...#',
  '..#.. .###. ##### .###. ..#..',
  '.###. ##..# #.#.# #..## .###.',
  '.#.#. ##### .#.#. ##### .#.#.',
  '##### ##.## ##### ##.## #####',
].map((g) => g.split(' '));
const TONES = ['#6b6b6b', '#a6a6a6', '#dcdcdc', '#ffffff'];

export function pixelPortrait(figure, { reduced = false } = {}) {
  const img = figure.querySelector('img');
  const canvas = figure.appendChild(document.createElement('canvas'));
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  let cols = 0, rows = 0, cp = 0, pad = 0, lum = null, ink = null, atlas = null;
  let on = false, spread = 0, running = false, last = 0, t = 0;
  const from = { x: 0.5, y: 0.5 }, echo = { x: 0, y: 0, tx: 0, ty: 0 };

  const prepare = () => {
    const w = figure.clientWidth, h = figure.clientHeight;
    if (!w || !img.naturalWidth) return false;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width === Math.round(w * dpr) && lum) return true;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const unit = Math.max(1, Math.round(dpr)); // one glyph pixel, in device pixels
    cp = unit * 6; pad = Math.round(cp * 0.5);
    cols = Math.ceil(canvas.width / cp); rows = Math.ceil(canvas.height / cp);

    // brightness per cell, stretched to the full range of the photo
    const small = document.createElement('canvas'); small.width = cols; small.height = rows;
    const sc = small.getContext('2d', { willReadFrequently: true });
    sc.imageSmoothingQuality = 'high';
    sc.drawImage(img, 0, 0, cols, rows);
    const d = sc.getImageData(0, 0, cols, rows).data;
    lum = new Float32Array(cols * rows);
    for (let i = 0; i < lum.length; i++) lum[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
    const sorted = [...lum].sort((a, b) => a - b);
    const lo = sorted[Math.floor(lum.length * 0.03)], hi = sorted[Math.floor(lum.length * 0.985)];
    for (let i = 0; i < lum.length; i++) lum[i] = cl((lum[i] - lo) / (hi - lo));
    // the characters follow a crisper version, so that eyes and mouth keep their drawing
    const R = 3;
    ink = lum.map((v, q) => {
      const x = q % cols, y = (q / cols) | 0;
      let sum = 0, n = 0;
      for (let b = Math.max(0, y - R); b <= Math.min(rows - 1, y + R); b++) for (let a = Math.max(0, x - R); a <= Math.min(cols - 1, x + R); a++) { sum += lum[b * cols + a]; n++; }
      return Math.pow(cl(v + 1.5 * (v - sum / n)), 1.75);
    });

    // every character in every tone, the bright ones with a soft glow
    const s = cp + pad * 2;
    atlas = document.createElement('canvas'); atlas.width = s * GLYPHS.length; atlas.height = s * TONES.length;
    const ac = atlas.getContext('2d');
    TONES.forEach((tone, r) => GLYPHS.forEach((g, c) => {
      const shape = document.createElement('canvas'); shape.width = shape.height = s;
      const gc = shape.getContext('2d'); gc.fillStyle = tone;
      g.forEach((row, y) => [...row].forEach((q, x) => { if (q === '#') gc.fillRect(pad + x * unit + (unit >> 1), pad + y * unit + (unit >> 1), unit, unit); }));
      if (r > 1) { ac.shadowColor = `rgba(255,255,255,${r === 3 ? 0.55 : 0.25})`; ac.shadowBlur = cp * 0.55; } else ac.shadowBlur = 0;
      ac.drawImage(shape, c * s, r * s);
    }));
    return true;
  };

  const draw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (spread <= 0) return;
    const s = cp + pad * 2, reach = spread * 1.75;
    const ox = Math.round(echo.x), oy = Math.round(echo.y);
    const glyphs = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const q = j * cols + i, n = hash(q * 0.731 + 3);
      const dist = Math.hypot((i + 0.5) / cols - from.x, ((j + 0.5) / rows - from.y) * 1.25);
      const k = reach - dist - n * 0.34;
      if (k <= 0) continue;
      const x = i * cp, y = j * cp, L = lum[q];
      const beat = reduced ? 0 : Math.floor(t * 2.2 + n * 9);  // cells change one by one, not all at once
      if (k < 0.07 && !reduced) { // the front: plain pixels in the tone of the photo
        ctx.fillStyle = `rgb(${[0, 1, 2].fill(Math.round(cl(L * 1.25 + 0.12) * 5) * 51)})`;
        ctx.fillRect(x, y, cp, cp);
        continue;
      }
      const v = hash(q * 0.37 + 11);
      if (v < 0.24) { // flat pixels among the darkened photo
        const f = Math.round(L * 6) * 19;
        ctx.fillStyle = `rgb(${f},${f},${f})`; ctx.fillRect(x, y, cp, cp);
      } else if (v < 0.95) { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x, y, cp, cp); }
      const big = hash((j >> 1) * 97.3 + (i >> 1) * 13.7 + Math.floor(t * 1.4 + hash((j >> 1) * 7 + (i >> 1)) * 5) * 3.1);
      if (big > 0.972) { // now and then four cells merge into one coarse pixel
        const f = Math.round(lum[Math.min(rows - 1, (j | 1)) * cols + Math.min(cols - 1, i | 1)] * 4) * 50;
        ctx.fillStyle = `rgb(${f},${f},${f})`; ctx.fillRect(x, y, cp, cp);
        continue;
      }
      const a = i - ox, b = j - oy;
      if (a < 0 || b < 0 || a >= cols || b >= rows) continue;
      const g = ink[b * cols + a];
      if (hash(q * 0.53 + beat * 1.7) > 0.1 + g * 0.95) continue;
      const c = Math.round(cl(g + (hash(q * 1.9 + beat) - 0.5) * 0.3) * (GLYPHS.length - 1));
      const tone = g > 0.62 ? 3 : g > 0.4 ? 2 : g > 0.17 ? 1 : 0;
      glyphs.push(c * s, tone * s, x - pad, y - pad);
    }
    for (let i = 0; i < glyphs.length; i += 4) ctx.drawImage(atlas, glyphs[i], glyphs[i + 1], s, s, glyphs[i + 2], glyphs[i + 3], s, s);
  };

  const loop = (now) => {
    if (!running) return;
    requestAnimationFrame(loop);
    if (now - last < 31) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt;
    spread = cl(spread + (on ? dt / 0.95 : -dt / 0.6));
    echo.x += (echo.tx - echo.x) * (1 - Math.exp(-dt * 5)); echo.y += (echo.ty - echo.y) * (1 - Math.exp(-dt * 5));
    draw();
    if (!on && spread <= 0) running = false;
  };
  const place = (e) => {
    const r = figure.getBoundingClientRect();
    return [cl((e.clientX - r.left) / r.width), cl((e.clientY - r.top) / r.height)];
  };
  const set = async (state, e) => {
    on = state;
    if (e) [from.x, from.y] = place(e);
    if (on) {
      if (!img.complete) await img.decode().catch(() => {});
      if (!prepare()) return;
    }
    if (reduced) { spread = on ? 1 : 0; draw(); return; }
    if (!running && lum) { running = true; last = performance.now(); requestAnimationFrame(loop); }
  };

  figure.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') set(true, e); });
  figure.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') set(false, e); });
  figure.addEventListener('pointermove', (e) => {
    if (reduced || e.pointerType === 'touch') return;
    const [x, y] = place(e);
    echo.tx = (0.5 - x) * 8; echo.ty = (0.5 - y) * 6;
  }, { passive: true });
  let touch = false; // Safari does not always say on the click itself which pointer made it
  figure.addEventListener('pointerdown', (e) => { touch = e.pointerType === 'touch'; }, { passive: true });
  figure.addEventListener('click', (e) => { if (touch) set(!on, e); });
}

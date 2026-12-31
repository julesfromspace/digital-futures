import { PALETTE, DEEP, hexRgb } from './palette.js';

/*
 * Pixel illustrations: tiny scenes are splatted into a coarse light buffer and
 * drawn as plus signs, one per cell. Changing the scene dissolves cell by cell.
 */
export const P = PALETTE.map(hexRgb);
export const DP = DEEP.map(hexRgb);
const [MAG, COR, AMB, STR, MIN, AQU, PER, LAV] = P;
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
export const ramp = (stops, t) => {
  const x = cl(t) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i], stops[i + 1], x - i);
};

class Buf {
  constructor(w, h) { this.w = w; this.h = h; this.d = new Float32Array(w * h * 3); this.z = new Float32Array(w * h); }
  clear() { this.d.fill(0); this.z.fill(-1e9); }
  // x,y in -1..1 (y up), square aspect on the short side
  px(x, y) { const s = Math.min(this.w, this.h) / 2; return [this.w / 2 + x * s, this.h / 2 - y * s]; }
  add(x, y, c, a) {
    const [fx, fy] = this.px(x, y); const i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return;
    const k = (j * this.w + i) * 3;
    this.d[k] += c[0] * a; this.d[k + 1] += c[1] * a; this.d[k + 2] += c[2] * a;
  }
  max(x, y, c, a) {
    const [fx, fy] = this.px(x, y); const i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return;
    const k = (j * this.w + i) * 3;
    if (Math.max(c[0], c[1], c[2]) * a > Math.max(this.d[k], this.d[k + 1], this.d[k + 2])) {
      this.d[k] = c[0] * a; this.d[k + 1] = c[1] * a; this.d[k + 2] = c[2] * a;
    }
  }
  // depth-tested
  put(x, y, z, c, a) {
    const [fx, fy] = this.px(x, y); const i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return;
    const q = j * this.w + i;
    if (z < this.z[q]) return;
    this.z[q] = z;
    const k = q * 3;
    this.d[k] = c[0] * a; this.d[k + 1] = c[1] * a; this.d[k + 2] = c[2] * a;
  }
}

/* ---------- scenes ---------- */

// A loss landscape drawn as ridgelines: the terrain a model walks through while it learns.
const wells = [[-0.42, 0.2, 1.05, 0.07], [0.5, -0.25, 0.8, 0.06], [0.12, 0.72, 0.55, 0.05]];
const hills = [[0.02, -0.12, 1.15, 0.05], [-0.62, -0.62, 0.7, 0.06], [0.62, 0.5, 0.75, 0.06], [-0.1, 0.42, 0.45, 0.03]];
const loss = (x, z, t) => {
  let h = 0.16 * Math.sin(x * 4.2 + t * 0.35) * Math.cos(z * 3.4 - t * 0.22) + 0.06 * Math.sin(x * 13 + z * 9 + t * 0.6);
  for (const [a, b, d, r] of wells) h -= d * 0.45 * Math.exp(-((x - a) ** 2 + (z - b) ** 2) / r);
  for (const [a, b, d, r] of hills) h += d * (0.92 + 0.08 * Math.sin(t * 0.7 + a * 9)) * Math.exp(-((x - a - 0.05 * Math.sin(t * 0.3)) ** 2 + (z - b) ** 2) / r);
  return h;
};
export function machine(b, t, m) {
  const ry = -0.32 + Math.sin(t * 0.13) * 0.16 + m.x * 0.3, cx = Math.cos(ry), sx = Math.sin(ry);
  const pitch = 0.74 + m.y * 0.14, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const proj = (x, y, z) => {
    const X = cx * x - sx * z, Z = sx * x + cx * z, k = 1.02 / (1 - Z * 0.17);
    return [X * 0.86 * k, (cp * y * 0.92 - sp * Z * 0.92 - 0.12) * k];
  };
  const rows = 27, step = 0.6 / Math.min(b.w, b.h);
  const top = new Float32Array(b.w).fill(1e9);
  // front to back with a floating horizon, so near ridges hide far ones
  for (let j = rows - 1; j >= 0; j--) {
    const z = (j / (rows - 1)) * 2 - 1;
    const line = new Float32Array(b.w).fill(1e9), hh = new Float32Array(b.w);
    for (let x = -1; x <= 1; x += step) {
      const h = loss(x, z, t), q = proj(x, h, z), [fx, fy] = b.px(q[0], q[1]);
      const i = Math.floor(fx); if (i < 0 || i >= b.w) continue;
      if (fy < line[i]) { line[i] = fy; hh[i] = h; }
    }
    for (let i = 0; i < b.w; i++) {
      if (line[i] > 1e8) continue;
      const y = Math.floor(line[i]);
      if (y < top[i] - 1) {
        const h = hh[i], c = ramp([AQU, PER, LAV, MAG, COR, AMB, STR], ss(-0.42, 1.12, h));
        const from = i > 0 && line[i - 1] < 1e8 ? Math.floor(line[i - 1]) : y;
        const a = 0.34 + 0.72 * ss(-0.1, 0.9, h) + 0.14 * (j / rows);
        const lo = Math.max(y, Math.min(from, y + 6)), k0 = Math.min(lo, top[i] - 1);
        for (let yy = y; yy <= k0; yy++) if (yy >= 0 && yy < b.h) {
          const k = (yy * b.w + i) * 3; b.d[k] = c[0] * a; b.d[k + 1] = c[1] * a; b.d[k + 2] = c[2] * a;
        }
      }
      top[i] = Math.min(top[i], y);
    }
  }
  // gradient descent, three walkers
  for (let s = 0; s < 3; s++) {
    let x = [0.1, -0.5, 0.66][s], z = [-0.02, -0.5, 0.42][s];
    const steps = 40, head = (t * 8 + s * 19) % (steps + 26);
    for (let i = 0; i < steps; i++) {
      const e = 0.02, h = loss(x, z, t), gx = (loss(x + e, z, t) - h) / e, gz = (loss(x, z + e, t) - h) / e, g = Math.hypot(gx, gz) + 0.3;
      if (i < head) { const q = proj(x, h + 0.05, z); b.put(q[0], q[1], 9, [1, 1, 1], cl(1.15 - (head - i) * 0.04, 0, 1.1)); }
      x -= (gx / g) * 0.03; z -= (gz / g) * 0.03;
    }
  }
}

// An eye that looks back.
export function person(b, t, m) {
  const cyc = t % 5.2, blink = cyc < 0.22 ? Math.abs(cyc / 0.11 - 1) : 1;
  const gx = m.x * 0.24, gy = -m.y * 0.13 + 0.01;
  const skin = [[0.46, 0.2, 0.15], [0.76, 0.45, 0.33], [0.93, 0.68, 0.52]];
  const s = Math.min(b.w, b.h) / 2;
  for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
    const x = (i + 0.5 - b.w / 2) / s, y = (b.h / 2 - j - 0.5) / s;
    const u = x / 0.92;
    const env = Math.max(0, 1 - Math.pow(Math.abs(u), 2.1));
    const up = 0.47 * Math.pow(env, 0.72) * blink + 0.03 - 0.05 * u, lo = -0.34 * Math.pow(env, 0.85) * (0.75 + 0.25 * blink) - 0.05 * u;
    const k = (j * b.w + i) * 3;
    let c = null, a = 0;
    if (Math.abs(u) < 1 && y < up && y > lo) {
      const dx = x - gx, dy = y - gy, r = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
      if (r < 0.345) {
        if (r < 0.125 + 0.012 * Math.sin(t * 0.8)) { c = [0.1, 0.1, 0.16]; a = 0.35; }
        else {
          const f = 0.5 + 0.5 * Math.sin(th * 26 + Math.sin(r * 38 + th * 5) * 1.6);
          c = ramp([AMB, COR, MAG, LAV, PER, AQU], ss(0.12, 0.33, r) + (f - 0.5) * 0.24);
          a = (0.42 + 0.6 * f) * (r > 0.31 ? 0.45 : 1);
        }
        if (Math.hypot(dx + 0.11, dy - 0.13) < 0.052) { c = [1, 1, 1]; a = 1.1; }
      } else {
        c = mix([0.86, 0.88, 1], COR, ss(0.55, 0.98, Math.abs(u)) * 0.7);
        a = 0.24 + 0.36 * ss(0.0, 0.3, up - y) * ss(0, 0.16, y - lo) * (1 - 0.5 * Math.abs(u));
      }
      a *= 0.35 + 0.65 * ss(0, 0.13, up - y);
    } else {
      const d = y >= up ? y - up : lo - y;
      const crease = y >= up ? Math.exp(-((d - 0.16) ** 2) / 0.0012) : 0;
      const lash = d < 0.032 && Math.abs(u) < 1.04 ? 1 : 0;
      const fall = Math.exp(-d * (y >= up ? 2.7 : 4.6)) * ss(1.28, 0.7, Math.hypot(x * 0.96, y * 1.1));
      const n = hash(i * 13.7 + j * 71.3);
      c = ramp(skin, 0.35 + 0.65 * fall + (n - 0.5) * 0.3); a = fall * (0.5 + 0.32 * n) * (1 - crease * 0.75);
      if (lash) { c = mix(skin[0], MAG, 0.3); a = 0.34; }
      if (Math.abs(u) > 1.02) a *= ss(1.3, 1.02, Math.abs(u));
      // brow
      const by = 0.79 - 0.32 * (u + 0.08) ** 2 - 0.02 * u, bw = 0.062 * (1 - 0.55 * ss(0.1, 1, u)) * ss(1.02, 0.6, Math.abs(u));
      if (Math.abs(y - by) < bw) { c = mix([0.5, 0.3, 0.3], LAV, 0.25 * n); a = 0.3 + 0.5 * step2(Math.sin(x * 62 + y * 40)); }
    }
    b.d[k] = c[0] * a; b.d[k + 1] = c[1] * a; b.d[k + 2] = c[2] * a;
  }
}
const step2 = (v) => (v > 0 ? 1 : 0);

// Fern, spores and a visiting moth.
export function creature(b, t, m) {
  const fronds = [[0.0, 1.55, 0.05, 1.0, 0], [-0.03, 1.42, 0.62, 0.95, 1], [0.03, 1.46, -0.6, 0.95, 2], [-0.06, 1.12, 1.3, 0.78, 3], [0.06, 1.12, -1.32, 0.78, 4]];
  const unit = 2 / Math.min(b.w, b.h);
  for (let f = fronds.length - 1; f >= 0; f--) {
    const [x0, len, lean, sc, id] = fronds[f];
    const sway = Math.sin(t * 0.7 + id * 1.3) * 0.1 - m.x * 0.16;
    const shade = id === 0 ? 1 : id < 3 ? 0.78 : 0.58;
    let x = x0, y = -0.98, a = Math.PI / 2 + lean * 0.3, since = 0;
    const N = Math.round(len / (unit * 0.8)), gap = unit * 3.05;
    for (let i = 0; i < N; i++) {
      const s = i / N, dl = len / N;
      a += ((lean * 1.05 + sway) / N) * (0.3 + s * 1.9);
      x += Math.cos(a) * dl; y += Math.sin(a) * dl; since += dl;
      b.max(x, y, mix(AMB, MIN, ss(0, 0.6, s)), 0.95 * shade);
      if (s < 0.1 || since < gap * (1 - s * 0.22)) continue;
      since = 0;
      const pl = 0.52 * sc * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.66)), 0.8) * (1 - s * 0.25);
      for (const side of [-1, 1]) {
        const pa = a + side * (1.22 - 0.42 * s) + Math.sin(t * 0.9 + i * 0.2 + id) * 0.03;
        const M = Math.ceil(pl / (unit * 0.7));
        for (let k = 1; k <= M; k++) {
          const q = k / M, bend = pa - side * q * 0.3;
          const lx = x + Math.cos(bend) * pl * q, ly = y + Math.sin(bend) * pl * q;
          const c = ramp([MIN, AQU, PER, LAV], q * 0.75 + s * 0.3);
          b.max(lx, ly, c, (1.02 - 0.5 * q) * shade);
          // leaflets: short alternating teeth along each pinna
          if (k % 3 === 1 && q < 0.8) b.max(lx + Math.cos(a) * unit * 1.05, ly + Math.sin(a) * unit * 1.05, c, 0.4 * shade * (1 - q));
        }
      }
    }
  }
  // spores
  for (let i = 0; i < 46; i++) {
    const h = hash(i), h2 = hash(i + 99), s = (t * (0.03 + 0.05 * h2) + h) % 1;
    b.max((h2 - 0.5) * 2.1 + Math.sin(t * 0.6 + i) * 0.06, -0.8 + s * 1.9, i % 3 ? AMB : COR, 0.85 * Math.sin(s * Math.PI) * (0.6 + 0.4 * Math.sin(t * 3 + i)));
  }
  // moth
  const mx = 0.62 + 0.08 * Math.sin(t * 0.5) + m.x * 0.12, my = 0.66 + 0.06 * Math.sin(t * 0.83) - m.y * 0.1;
  const flap = 0.86 + 0.3 * Math.sin(t * 5.2);
  for (let i = 0; i < 1500; i++) {
    const th = (i * 2.39996) % 6.28318, rr = Math.sqrt((i + 0.5) / 1500);
    const hind = i % 3 === 0, rx = hind ? 0.12 : 0.185, ry = hind ? 0.12 : 0.1;
    let px = rx * 0.95 + Math.cos(th) * rx * rr, py = (hind ? -0.1 : 0.05) + Math.sin(th) * ry * rr + (hind ? 0 : px * 0.42);
    const eye = Math.hypot(px - (hind ? 0.12 : 0.2), py - (hind ? -0.1 : 0.13));
    const c = eye < 0.035 ? [1, 1, 1] : eye < 0.062 ? MAG : ramp([STR, AMB, COR, LAV], rr * 0.9);
    const a = eye < 0.062 ? 1 : 0.5 + 0.5 * Math.abs(Math.sin(rr * 9));
    for (const sd of [-1, 1]) b.put(mx + sd * px * flap, my + py * 0.95, 5, c, a);
  }
  for (let i = 0; i < 14; i++) b.put(mx, my + 0.1 - i * 0.022, 6, STR, 0.95);
  for (const sd of [-1, 1]) for (let i = 0; i < 7; i++) b.put(mx + sd * i * 0.016, my + 0.12 + i * 0.018, 6, STR, 0.7);
}

/* ---------- renderer ---------- */

// cell: size of one plus sign in px, or a function that derives it from the width of the canvas
export function createPlusCanvas(canvas, scenes, { cell: size = 7, fps = 30, reduced = false } = {}) {
  let cell = 7;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, cols = 0, rows = 0, A, B;
  let cur = 0, prev = 0, tr = 1, last = 0, visible = false, tm = 3;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    cell = typeof size === 'function' ? size(W) : size;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    cols = Math.floor(W / cell); rows = Math.floor(H / cell);
    A = new Buf(cols, rows); B = new Buf(cols, rows);
    draw(0);
  };
  const hov = matchMedia('(hover: hover)').matches;
  if (hov) addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.tx = cl((e.clientX - r.left - r.width / 2) / (innerWidth * 0.5), -1, 1);
    mouse.ty = cl((e.clientY - r.top - r.height / 2) / (innerHeight * 0.5), -1, 1);
  }, { passive: true });

  function draw(dt) {
    if (!A) return;
    tm += dt;
    mouse.x += (mouse.tx - mouse.x) * 0.12; mouse.y += (mouse.ty - mouse.y) * 0.12;
    if (!hov) { mouse.x = Math.sin(tm * 0.6) * 0.5; mouse.y = Math.cos(tm * 0.43) * 0.3; }
    tr = Math.min(1, tr + dt / 0.9);
    A.clear(); scenes[cur](A, tm, mouse);
    if (tr < 1) { B.clear(); scenes[prev](B, tm, mouse); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cp = cell * dpr, ox = (canvas.width - cols * cp) / 2, oy = (canvas.height - rows * cp) / 2;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const q = j * cols + i, k = q * 3;
      let src = A.d, amp = 1;
      if (tr < 1) {
        const d = (hash(q * 0.37) * 0.55 + (i / cols) * 0.45);
        const l = cl((tr * 1.5 - d) * 2, 0, 1);
        if (l < 0.5) { src = B.d; amp = 1 - l * 2; } else amp = l * 2 - 1;
      }
      const r = src[k], g = src[k + 1], b = src[k + 2], l = Math.max(r, g, b) * amp;
      if (l < 0.07) continue;
      const L = cl(l, 0, 1.1), s = cp * (0.3 + 0.78 * Math.pow(L, 0.8)), n = 1 / Math.max(r, g, b);
      const v = 255 * (0.32 + 0.72 * Math.pow(L, 0.9));
      ctx.fillStyle = `rgb(${(r * n * v) | 0},${(g * n * v) | 0},${(b * n * v) | 0})`;
      const w = Math.max(1, Math.round(s * 0.36)), S = Math.max(w, Math.round(s));
      const x = ox + i * cp + cp / 2, y = oy + j * cp + cp / 2;
      ctx.fillRect(Math.round(x - S / 2), Math.round(y - w / 2), S, w);
      ctx.fillRect(Math.round(x - w / 2), Math.round(y - S / 2), w, S);
    }
  }
  const loop = (now) => {
    if (!visible) return;
    requestAnimationFrame(loop);
    if (now - last < 1000 / fps - 2) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    draw(dt);
  };
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => {
    const was = visible; visible = e.isIntersecting && !reduced;
    if (visible && !was) { last = performance.now(); requestAnimationFrame(loop); }
  }, { rootMargin: '80px' }).observe(canvas);
  return {
    show(i) {
      if (i === cur) return;
      prev = cur; cur = i; tr = reduced ? 1 : 0;
      if (reduced) draw(0);
    },
  };
}

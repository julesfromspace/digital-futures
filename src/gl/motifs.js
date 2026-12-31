import { P, DP, mix, cl, ss, hash, ramp } from './splat.js';

/* Pixel illustrations for the project list. Coordinates: y up, short side = -1..1. */
const [MAG, COR, AMB, STR, MIN, AQU, PER, LAV] = P;
const W = [1, 1, 1];
const line = (b, x0, y0, x1, y1, c, a, u) => {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (u * 0.6)));
  for (let i = 0; i <= n; i++) b.max(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, a);
};
const unit = (b) => 2 / Math.min(b.w, b.h);
const asp = (b) => b.w / Math.min(b.w, b.h);

// A clipped hedge whose berries light up like ballots.
export function hedge(b, t, m) {
  const A = asp(b), s = Math.min(b.w, b.h) / 2;
  for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
    const x = (i + 0.5 - b.w / 2) / s, y = (b.h / 2 - j - 0.5) / s, k = (j * b.w + i) * 3;
    const sway = Math.sin(t * 0.8 + x * 2 + y) * 0.02;
    const top = 0.42 + 0.1 * Math.sin(x * 3.1) + 0.05 * Math.sin(x * 7.7 + 2) + 0.035 * hash(i * 3.1) + sway;
    let c = null, a = 0;
    if (y < top && y > -0.52 - 0.03 * hash(i * 1.7)) {
      // leaf clusters
      const gx = x * 4.6 + 0.5 * Math.floor(y * 4.6 + 100), cx = Math.floor(gx), cy = Math.floor(y * 4.6);
      const h = hash(cx * 7.3 + cy * 31.7), fx = gx - cx - 0.5, fy = y * 4.6 - cy - 0.5;
      const lobe = 1 - Math.hypot(fx + (h - 0.5) * 0.4, fy) * 1.25;
      const lit = ss(-0.5, 0.5, y) * 0.55 + 0.35 * cl(0.5 + fy * 0.9 - fx * 0.5);
      c = ramp([DP[1], DP[3], MIN, AQU], lit + (hash(i * 5.1 + j * 9.7) - 0.5) * 0.3);
      a = 0.2 + 0.75 * cl(lobe + 0.15) * (0.45 + lit * 0.75);
      const v = Math.sin(t * 0.9 + h * 40);
      if (h > 0.62 && Math.hypot(fx, fy) < 0.2) { const on = ss(0.1, 0.5, v); c = mix(COR, h > 0.8 ? STR : MAG, on); a = 0.55 + 0.55 * on; }
      if (y < -0.36) a *= 0.55;
    } else if (y <= -0.52) {
      const p = 0.5 / (-y + 0.0001), lane = Math.abs(((x * p * 1.5 - t * 0.12 + 100) % 1) - 0.5);
      if (Math.abs(y + 0.76) < 0.025 && lane > 0.22) { c = LAV; a = 0.7; }
      else { c = DP[2]; a = 0.12 + 0.12 * hash(i + j * 77); }
    }
    if (c) { b.d[k] = c[0] * a; b.d[k + 1] = c[1] * a; b.d[k + 2] = c[2] * a; }
  }
  // a few birds asking for the floor
  for (let q = 0; q < 4; q++) {
    const x = ((t * (0.07 + q * 0.012) + q * 0.61) % 1) * 2 * (A + 0.2) - A - 0.2, y = 0.74 + 0.1 * Math.sin(t * 0.6 + q * 2) - q * 0.05, f = Math.sin(t * 7 + q) * 0.05, u = unit(b);
    line(b, x - 0.09, y + f, x, y, W, 0.95, u); line(b, x, y, x + 0.09, y + f, W, 0.95, u);
  }
}

// A neural network, knitted: every stitch is a weight.
export function knit(b, t, m) {
  const s = Math.min(b.w, b.h) / 2, A = asp(b), u = unit(b), sw = u * 6, sh = u * 5;
  const unravel = 0.30 + 0.05 * Math.sin(t * 0.4);
  for (let r = 0; r * sh < 1.86; r++) for (let c0 = -20; c0 <= 20; c0++) {
    const x = c0 * sw, y = 0.92 - r * sh;
    if (Math.abs(x) > A * 0.86) continue;
    const hem = -0.86 + unravel * ss(-0.1, A * 0.86, x) * 2.1 + 0.03 * Math.sin(c0);
    if (y < hem) continue;
    const act = Math.sin(c0 * 0.55 + t * 0.5) * Math.cos(r * 0.42 - t * 0.35) + 0.55 * Math.sin((c0 + r) * 0.33 + t * 0.7) + (hash(c0 * 3.3 + r * 17.1) - 0.5) * 0.7;
    const c = ramp([PER, LAV, MAG, COR, AMB, STR], ss(-1.4, 1.4, act)), a = 0.4 + 0.6 * ss(-0.9, 1.1, act);
    const dx = 0.035 * Math.sin(y * 3 + t * 0.8), dy = 0.03 * Math.sin(x * 2.4 + t * 0.9);
    line(b, x + dx - sw * 0.38, y + dy + sh * 0.42, x + dx - u * 0.5, y + dy - sh * 0.5, c, a, u);
    line(b, x + dx + sw * 0.38, y + dy + sh * 0.42, x + dx + u * 0.5, y + dy - sh * 0.5, c, a * 0.8, u);
  }
  // the loose thread
  let px = A * 0.80, py = -0.30;
  for (let i = 0; i < 150; i++) {
    const q = i / 150, nx = A * 0.80 - q * A * 1.25 + Math.sin(q * 15 + t * 0.6) * 0.12 * q, ny = -0.30 - 0.52 * ss(0, 0.45, q) + Math.sin(q * 20 - t * 0.7) * 0.09 * ss(0.1, 0.5, q);
    line(b, px, py, nx, ny, mix(STR, W, 0.3), 0.95, u); px = nx; py = ny;
  }
}

// An arm that remembers touch: rings travel along the sleeve.
export function sleeve(b, t, m) {
  const s = Math.min(b.w, b.h) / 2, A = asp(b);
  const pulses = [0, 1, 2, 3].map((i) => ((t * 0.16 + i / 4) % 1) * 2.6 * A - 1.3 * A);
  for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
    const x = (i + 0.5 - b.w / 2) / s, y0 = (b.h / 2 - j - 0.5) / s, y = y0 + x * 0.2 - 0.02, k = (j * b.w + i) * 3;
    const R = 0.34 + 0.13 * ss(-A * 0.7, A, x) + 0.03 * Math.sin(x * 3.2);
    const v = y / R, inside = Math.abs(v) < 1;
    const curve = inside ? Math.sqrt(1 - v * v) : 0;
    const sx = x + curve * 0.16;                                    // rings wrap around the volume
    let c, a;
    if (inside) {
      const l = 0.25 + 0.75 * cl(0.45 + v * 0.55 + curve * 0.35);
      c = ramp([[0.35, 0.15, 0.12], [0.74, 0.43, 0.32], [0.96, 0.74, 0.58]], l); a = 0.22 + 0.5 * l * (0.8 + 0.2 * hash(i + j * 131));
      const thread = ((sx * 9 + 100) % 1); if (thread < 0.2) { c = mix(c, LAV, 0.75); a = 0.35 + 0.35 * l; }
      pulses.forEach((p, q) => { const d = Math.abs(sx - p), g = Math.exp(-d * d / 0.006); if (g > 0.15) { c = mix(c, [MAG, AQU, AMB, PER][q], cl(g * 1.4)); a = Math.max(a, g * 1.05); } });
    } else {
      c = PER; a = 0;
      pulses.forEach((p, q) => {
        const d = Math.hypot((x - p) * 0.9, (Math.abs(y) - R)), w = Math.abs(((d * 6.5 - t * 0.9 + 100) % 1) - 0.5);
        const g = Math.exp(-d * 3.8) * (w < 0.17 ? 1 : 0); if (g > a) { a = g * 0.9; c = [MAG, AQU, AMB, PER][q]; }
      });
    }
    b.d[k] = c[0] * a; b.d[k + 1] = c[1] * a; b.d[k + 2] = c[2] * a;
  }
}

// One chair in every state it could have had.
const CH = (() => {
  const v = [], e = [], box = (x0, y0, z0, x1, y1, z1) => {
    const o = v.length; for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) v.push([x, y, z]);
    [[0, 1], [0, 2], [1, 3], [2, 3], [4, 5], [4, 6], [5, 7], [6, 7], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([p, q]) => e.push([o + p, o + q]));
  };
  box(-0.36, -0.05, -0.36, 0.36, 0.03, 0.36);
  for (const x of [-0.33, 0.27]) for (const z of [-0.33, 0.27]) box(x, -0.72, z, x + 0.06, -0.05, z + 0.06);
  box(-0.36, 0.03, -0.36, -0.30, 0.86, -0.30); box(0.30, 0.03, -0.36, 0.36, 0.86, -0.30);
  box(-0.30, 0.66, -0.35, 0.30, 0.84, -0.31); box(-0.30, 0.36, -0.35, 0.30, 0.50, -0.31);
  return { v, e };
})();
export function chair(b, t, m) {
  const u = unit(b), N = 6;
  const spread = 0.72 + 0.28 * Math.sin(t * 0.45);
  for (let q = N - 1; q >= 0; q--) {
    const o = q - (N - 1) / 2, main = q === 0;
    const ry = 0.6 + t * 0.16 + m.x * 0.5 + (main ? 0 : o * 0.34 * (0.35 + spread)), rx = 0.32 + (main ? 0 : 0.10 * o * spread), rz = main ? 0 : 0.16 * o * spread;
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
    const pr = CH.v.map(([x, y, z]) => {
      let X = cy * x + sy * z, Z = -sy * x + cy * z, Y = y; [X, Y] = [cz * X - sz * Y, sz * X + cz * Y];
      const Y2 = cx * Y - sx * Z, Z2 = sx * Y + cx * Z, k = 1.02 / (1 - Z2 * 0.22);
      return [X * k + (main ? 0 : o * 0.36 * spread), Y2 * k - 0.05];
    });
    const c = main ? W : [MAG, AQU, AMB, PER, MIN][q - 1], a = main ? 1 : 0.62;
    CH.e.forEach(([p, r]) => line(b, pr[p][0], pr[p][1], pr[r][0], pr[r][1], c, a, u));
  }
  for (let i = 0; i < 70; i++) { const r = 0.9 + hash(i) * 0.75, a = hash(i + 50) * 6.283 + t * 0.05; b.max(Math.cos(a) * r, Math.sin(a) * r * 0.62, P[i % 8], 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + i))); }
}

// Lines of minutes, carried off by the current.
export function river(b, t, m) {
  const A = asp(b), u = unit(b), rows = Math.floor(b.h / 2.6);
  for (let r = 0; r < rows; r++) {
    const y0 = 0.98 - (r / (rows - 1)) * 1.96;
    for (let i = 0; i < b.w; i++) {
      const x = -A + (i + 0.5) * u;
      const mid = 0.42 * Math.sin(x * 1.5 + 0.4) + 0.12 * Math.sin(x * 3.4 + t * 0.2);
      const d = (y0 - mid) / 0.42, inR = Math.exp(-d * d * 0.9);
      const y = y0 + inR * (0.09 * Math.sin(x * 5 - t * 1.6 + r * 0.5) + 0.16 * Math.cos(x * 1.5 + 0.4));
      const flow = x * (1 / u) / 3.2 - t * 5.5 * inR * (0.6 + 0.4 * hash(r));
      const word = Math.floor(flow / 1), gap = hash(word * 1.3 + r * 71.7) < 0.2 + 0.12 * inR;
      if (gap) continue;
      const margin = x < -A * 0.9 || (x > A * (0.62 + 0.3 * hash(r * 3.3)) && inR < 0.25);
      if (margin) continue;
      const c = inR > 0.3 ? ramp([PER, AQU, MIN, W], cl((inR - 0.3) * 1.1 + 0.25 * Math.sin(x * 9 - t * 3 + r))) : mix(LAV, [0.5, 0.5, 0.56], 0.55);
      b.max(x, y, c, 0.30 + 0.75 * inR * (0.75 + 0.25 * Math.sin(x * 6 - t * 2 + r)));
    }
  }
}
export const motifs = { hedge, knit, sleeve, chair, river };

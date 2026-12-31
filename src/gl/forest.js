import * as THREE from 'three';
import { PALETTE_GLSL } from './palette.js';

/*
 * Closing landscape: a small wood whose trunks are made of signal and whose
 * roots bend the ground into ripples. One point cloud, snapped to a pixel grid.
 */
const TREES = [
  { x: -1.75, z: 0.35, s: 1.05 },
  { x: 0.55, z: -1.5, s: 1.0 },
  { x: 2.75, z: -3.4, s: 1.1 },
];

export function createForest(canvas, { reduced }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 60);

  let seed = 11;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const pos = [], dat = [], kind = [];
  const push = (x, y, z, a, b, c, k) => { pos.push(x, y, z); dat.push(a, b, c, rnd()); kind.push(k); };

  TREES.forEach((t, ti) => {
    // ripples (rings) and meridians: position = (theta, radius, tree)
    for (let r = 0; r < 34; r++) {
      const rad = 0.1 + Math.pow(r / 33, 1.55) * 3.3;
      const n = Math.round(120 + rad * 250);
      for (let i = 0; i < n; i++) push((i / n) * 6.28318, rad, ti, t.x, t.z, r, 0);
    }
    for (let m = 0; m < 64; m++) for (let i = 0; i < 120; i++) push((m / 64) * 6.28318, 0.1 + Math.pow(i / 119, 1.4) * 4.2, ti, t.x, t.z, m, 1);
    // trunk: vertical signal lines
    for (let m = 0; m < 42; m++) for (let i = 0; i < 150; i++) push((m / 42) * 6.28318, i / 149, ti, t.x, t.z, m, 2);
    // crown
    const blobs = [];
    for (let i = 0; i < 26; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 1.15;
      blobs.push([Math.cos(a) * r, 2.35 + rnd() * 1.25 - r * 0.35, Math.sin(a) * r * 0.7, 0.26 + rnd() * 0.34]);
    }
    for (let i = 0; i < 13000; i++) {
      const b = blobs[Math.floor(rnd() * blobs.length)];
      const u = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - u * u), rr = b[3] * (0.72 + 0.34 * Math.pow(rnd(), 0.5));
      const nx = q * Math.cos(a), ny = u, nz = q * Math.sin(a);
      const l = Math.max(0, nx * 0.35 + ny * 0.75 + nz * 0.5);
      push(t.x + (b[0] + nx * rr) * t.s, (b[1] + ny * rr * 0.9) * t.s, t.z + (b[2] + nz * rr) * t.s, l, ti, 0, 3);
    }
  });
  // undergrowth in the foreground
  for (let i = 0; i < 12000; i++) {
    const x = (rnd() * 2 - 1) * 4.2, c = Math.sin(x * 2.1) * 0.12 + Math.sin(x * 5.3 + 1) * 0.07 + 0.16 + 0.1 * Math.abs(x) * 0.6;
    push(x, -0.12 + Math.pow(rnd(), 0.7) * c * 1.7, 2.9 + rnd() * 0.5, rnd(), 0, 0, 4);
  }
  // equaliser rising out of the undergrowth, on the right
  for (let b = 0; b < 84; b++) for (let i = 0; i < 46; i++) push(-0.1 + (b / 83) * 3.7, i / 46, 2.75, b / 83, i, 0, 5);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aD', new THREE.Float32BufferAttribute(dat, 4));
  geo.setAttribute('aK', new THREE.Float32BufferAttribute(kind, 1));
  const uni = { uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uQ: { value: 3 }, uIn: { value: 0 }, uMouse: { value: new THREE.Vector2() } };
  const mat = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec4 aD; attribute float aK;
      uniform float uTime, uDpr, uQ, uIn; uniform vec2 uRes, uMouse;
      varying vec3 vC;
      ${PALETTE_GLSL}
      const vec2 T[3] = vec2[3](vec2(-1.75,.35), vec2(.55,-1.5), vec2(2.75,-3.4));
      float lift(float d){ return .115 / (d * d * 1.5 + .055) ; }
      float ripple(float d, float ph){ return sin(d * 8. - uTime * .8 + ph) * .030 * smoothstep(.25, .9, d); }
      void main(){
        vec3 p = position; vec3 c = vec3(0.); float a = 1., size = 1.;
        if (aK < 1.5) {
          float th = p.x, d = p.y; int ti = int(p.z + .5);
          vec2 g = aD.xy + vec2(cos(th), sin(th)) * d;
          // bend the lines around the neighbouring trees
          for (int i = 0; i < 3; i++) if (i != ti) { vec2 q = g - T[i]; float l = length(q); g += q / max(l, .1) * .55 * exp(-l * 1.7); }
          float h = min(lift(d) * .82, 1.25) + ripple(d, float(ti));
          p = vec3(g.x, h - .35, g.y);
          float id = aD.z;
          if (aK < .5) {
            c = pal(floor(h11(id * 3.1 + float(ti) * 17.) * 8.));
            c = mix(c, vec3(1.), .22);
            float dash = step(.16, fract(th * 9. + h11(id) * 6. + uTime * .05 * (h11(id + 5.) - .5)));
            a = dash * (1. - smoothstep(1.3, 3.3, d)) * .95;
            a *= .6 + .4 * sin(d * 6. - uTime * 1.4);
          } else {
            c = mix(vec3(1.), pal(mod(id, 2.) < 1. ? 7. : 5.), .55);
            float dash = step(.42, fract(d * 7. - uTime * .10 + h11(id) * 2.));
            a = dash * smoothstep(.12, .5, d) * (1. - smoothstep(1.6, 4.1, d)) * .8;
          }
        } else if (aK < 2.5) {
          float th = p.x, v = p.y; int ti = int(p.z + .5); float id = aD.z;
          float h = mix(.34, 3.15, v);                       // same profile as the ground, continued upwards
          float r = max(sqrt(max(.0943 / h - .055, 0.) / 1.5), .115 + .02 * sin(v * 7. + float(ti)));
          p = vec3(aD.x + cos(th) * r, h - .35, aD.y + sin(th) * r);
          c = pal(floor(h11(id * 1.7 + floor(v * 16. - uTime * .7)) * 8.));
          a = step(.35, fract(v * 34. - uTime * (.3 + h11(id) * .7))) * (1. - v * .7) * .95;
        } else if (aK < 3.5) {
          float n = aD.w; float l = aD.x;
          p.x += sin(uTime * .6 + p.y * 1.7 + p.z) * .03; p.y += sin(uTime * .5 + p.x * 2.) * .012;
          vec3 deep = vec3(.13,.23,.36), midc = vec3(.32,.42,.70), hi = vec3(.72,.70,.97);
          c = mix(deep, midc, smoothstep(.0, .55, l + (n - .5) * .3)); c = mix(c, hi, smoothstep(.55, 1., l + (n - .5) * .25));
          a = .35 + .65 * l; a *= step(.18, fract(n * 7.3 + floor(uTime * (.4 + n)) * .13));
          c = mix(c, pal(floor(n * 31.)), step(.955, n));
          size = 1. + step(.8, n);
        } else if (aK < 4.5) {
          float n = aD.w; p.x += sin(uTime * .8 + p.x * 3.) * .015 * (p.y + .2);
          c = mix(vec3(.10,.17,.32), vec3(.38,.50,.86), n * n * smoothstep(-.1, .4, p.y) * 1.3);
          a = .35 + .65 * aD.x; size = 1. + step(.75, n);
        } else {
          float b = aD.x, i = aD.y;
          float amp = pow(vnoise(vec2(b * 9., uTime * .55)), 1.6) * .95 + .62 * exp(-pow((b - .78) * 7., 2.)) + .42 * exp(-pow((b - .42) * 6., 2.));
          amp *= smoothstep(0., .25, b) * (.65 + .35 * vnoise(vec2(b * 60., uTime * 3.)));
          float v = p.y;
          p = vec3(p.x, .12 + v * 1.25, p.z);
          a = 1.25 * step(v, amp) * step(.12, h21(vec2(floor(b * 84.), i + floor(uTime * 3.)))) * (1. - .55 * v / max(amp, .05));
          c = mix(pal(2.), pal(floor(h21(vec2(i, 3.)) * 6.)), smoothstep(.05, .35, v));
        }
        // assemble on first sight
        float r0 = h11(aD.w * 917. + aK);
        float inn = smoothstep(0., .5, uIn * 1.5 - r0);
        p.y += (1. - inn) * (r0 - .3) * 1.6; a *= inn;

        vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        vec2 px = (clip.xy / clip.w * .5 + .5) * uRes;
        px = (floor(px / uQ) + .5) * uQ;
        clip.xy = (px / uRes * 2. - 1.) * clip.w;
        gl_Position = a < .04 ? vec4(3.,3.,0.,1.) : clip;
        gl_PointSize = uQ * uDpr * size * (uQ < 2.5 ? 1. : .86);
        vC = c * a;
      }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, max(vC.r, max(vC.g, vC.b))); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => { mouse.tx = (e.clientX / innerWidth) * 2 - 1; mouse.ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });

  let visible = false, last = 0, W = 1, H = 1;
  const draw = (t) => {
    mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05;
    const wide = W / H;
    const dist = wide > 1.2 ? 8.6 : 12.2;
    cam.position.set(0.15 + mouse.x * 0.35, 1.95 - mouse.y * 0.12, dist);
    cam.lookAt(0.25, wide > 1.2 ? 1.22 : 1.35, 0);
    uni.uTime.value = t;
    renderer.render(scene, cam);
  };
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    W = r.width; H = r.height;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    uni.uRes.value.set(W, H); uni.uDpr.value = dpr; uni.uQ.value = W < 700 ? 2 : 3;
    cam.aspect = W / H; cam.fov = W / H > 1.2 ? 30 : 34; cam.updateProjectionMatrix();
    if (reduced) { uni.uIn.value = 1; draw(6); }
  };
  new ResizeObserver(resize).observe(canvas);
  resize();
  const loop = (now) => {
    if (!visible) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    uni.uIn.value = Math.min(1, uni.uIn.value + dt / 2.2);
    draw(now / 1000);
  };
  if (!reduced) new IntersectionObserver(([e]) => {
    const was = visible; visible = e.isIntersecting;
    if (visible && !was) { last = performance.now(); requestAnimationFrame(loop); }
  }, { rootMargin: '0px' }).observe(canvas);
}

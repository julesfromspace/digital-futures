import * as THREE from 'three';
import { createFlower } from './flower.js';
import { PALETTE_GLSL } from './palette.js';

/*
 * The opening of the Info page: pixels left over from the supernova gather into the flower.
 * The flower is rendered very small; every texel becomes one plus sign on the page.
 */
const GATHER = 2.8, OPEN = [1.2, 5]; // seconds after the page has loaded
const MAX_CELLS = 22000, NAV = 64; // pixels
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (t) => t * t * (3 - 2 * t);

export function createBloom(canvas, { reduced }) {
  const box = canvas.parentElement, text = box.querySelector('.lead');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  const flower = createFlower();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_CELLS * 3), 3));
  const u = {
    uRes: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uTime: { value: 0 }, uFlower: { value: flower.texture },
    uGrid: { value: new THREE.Vector2(1, 1) }, uOrigin: { value: new THREE.Vector2() }, uCell: { value: 8 },
    uIn: { value: 0 }, uSettle: { value: 0 }, uMouse: { value: new THREE.Vector3(-999, -999, 0) },
  };
  const points = new THREE.Points(geo, new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, uniforms: u,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      precision highp float; precision highp int;
      uniform sampler2D uFlower; uniform vec2 uRes, uGrid, uOrigin; uniform vec3 uMouse;
      uniform float uDpr, uTime, uCell, uIn, uSettle;
      out vec4 vC; flat out float vPlus;
      ${PALETTE_GLSL}
      void main(){
        float id = float(gl_VertexID);
        gl_Position = vec4(3., 3., 0., 1.); gl_PointSize = 0.; vC = vec4(0.); vPlus = 0.;
        vec4 s = vec4(h11(id + .13), h11(id * 1.31 + 7.), h11(id * .73 + 19.), h11(id * 2.17 + 31.));

        // adrift: on a shell around the heart of the flower, gathered in strands
        float strand = floor(s.y * 37.);
        float z = s.x * 2. - 1., a = ((strand + .5) / 37. + (s.y - (strand + .5) / 37.) * .6) * 6.28318 + uTime * .03;
        float r = .10 + .95 * pow(s.w, .6);
        vec2 drift = uRes * vec2(.5, .52) + sqrt(1. - z * z) * vec2(cos(a), sin(a)) * r * max(uRes.x, uRes.y) * .62 / max(1.12 - z * r, .35);
        drift += (vec2(vnoise(vec2(id, uTime * .25)), vnoise(vec2(uTime * .25, id))) - .5) * 40.;
        vec3 colD = mix(pal(floor(h11(strand) * 8. + step(.7, s.x) * 3. + r * 4.)), vec3(1.), step(.93, s.w) * .8);
        float sizeD = uCell * (.35 + .6 * s.z * s.z);
        float alD = uIn * (.55 + .45 * step(.3, h11(id + floor(uTime * 7.)))) * step(.6, h11(id + 77.));

        // bloom: one plus sign per texel
        vec2 g = vec2(mod(id, uGrid.x), floor(id / uGrid.x));
        vec3 fc = textureLod(uFlower, (g + .5) / uGrid, 0.).rgb;
        float lum = max(fc.r, max(fc.g, fc.b));
        if (lum < .055) { // not part of the flower: fades away
          alD *= 1. - smoothstep(.05, .75, uSettle * 1.2 - s.z * .3);
          if (alD < .01) return;
          vC = vec4(colD, 1.) * alD;
          gl_Position = vec4(drift / uRes * 2. - 1., 0., 1.);
          gl_PointSize = sizeD * uDpr;
          return;
        }
        float m = smoothstep(0., 1., clamp(uSettle * 1.45 - h21(g * .37 + 2.) * .45, 0., 1.));
        vec2 target = uOrigin + (g + .5) * uCell;
        vec2 dm = target - uMouse.xy; float push = uMouse.z * smoothstep(120., 0., length(dm));
        target += normalize(dm + .01) * push * push * 22.;
        float tk = step(.985, h21(g + floor(uTime * 2.5 + h21(g) * 5.)));
        float sizeF = uCell * mix(.34, 1.06, smoothstep(.04, .72, lum)) * (1. + tk * .35);
        vec3 colF = fc / max(lum, .001) * mix(.35, 1.05, smoothstep(.03, .8, lum));
        colF = mix(colF, vec3(1.), tk * .7 + push * .4);
        vec2 p = mix(drift, target, m);
        p += vec2(-(target - drift).y, (target - drift).x) * .18 * sin(m * 3.14159) * (s.z - .5);
        if (m < .985) p = (floor(p / 3.) + .5) * 3.;
        vPlus = step(.72, m);
        vC = vec4(min(mix(colD, colF, m), 1.), 1.) * mix(alD, 1., m);
        gl_Position = vec4(p / uRes * 2. - 1., 0., 1.);
        gl_PointSize = max(mix(sizeD, sizeF, m) * uDpr, 1.);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; in vec4 vC; flat in float vPlus; out vec4 o;
      void main(){
        vec2 q = abs(gl_PointCoord - .5);
        if (vPlus > .5 && min(q.x, q.y) > .17) discard;
        o = vC;
      }`,
  }));
  points.frustumCulled = false;
  const scene = new THREE.Scene(), cam = new THREE.Camera();
  scene.add(points);

  const mouse = { on: 0, tx: 0, ty: 0, sx: 0, sy: 0, soft: 0 };
  const S = { t: 0, settle: 0, open: 0 };
  const draw = (time) => {
    const settle = S.settle = reduced ? 1 : ease(clamp01(S.t / GATHER));
    // it opens by itself, and a little further while the page scrolls on
    S.open = reduced ? 0.7 : 0.1 + 0.46 * ease(clamp01((S.t - OPEN[0]) / (OPEN[1] - OPEN[0]))) + 0.16 * clamp01(scrollY / u.uRes.value.y / 0.6);
    flower.render(renderer, reduced ? 4 : time, S.open, mouse.sx * mouse.soft, mouse.sy * mouse.soft);
    u.uTime.value = reduced ? 1 : time;
    u.uIn.value = clamp01(S.t / 0.4);
    u.uSettle.value = settle;
    u.uMouse.value.z = mouse.soft * settle;
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(scene, cam);
  };

  const resize = () => {
    const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    const upright = w < h * 1.25; // a smaller flower, in the middle between nav and text
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    const cell = w < 700 ? 5 : Math.max(6.5, Math.min(8.5, w / 190));
    const fh = h * (upright ? 0.62 : 0.86), fw = Math.min(w, fh * 1.45);
    let cols = Math.floor(fw / cell), rows = Math.floor(fh / cell);
    while (cols * rows > MAX_CELLS) { cols = Math.floor(cols * 0.95); rows = Math.floor(rows * 0.95); }
    u.uRes.value.set(w, h);
    u.uDpr.value = dpr;
    u.uGrid.value.set(cols, rows);
    u.uCell.value = cell;
    const heart = NAV + (text.offsetTop - NAV) * 0.6; // where the petals meet, from the top
    u.uOrigin.value.set(Math.round((w - cols * cell) / 2), Math.round(h - rows * cell - (upright ? Math.max(0, heart - fh * 0.53) : 0)));
    geo.setDrawRange(0, cols * rows);
    flower.resize(cols, rows);
    if (reduced) draw(4);
  };
  resize();
  const size = new ResizeObserver(resize);
  size.observe(box);
  size.observe(text); // also fires when the fonts arrive

  if (!reduced) {
    if (matchMedia('(hover: hover)').matches) {
      addEventListener('pointermove', (e) => {
        const r = canvas.getBoundingClientRect();
        u.uMouse.value.set(e.clientX - r.left, r.height - (e.clientY - r.top), u.uMouse.value.z);
        mouse.on = 1;
        mouse.tx = (e.clientX / innerWidth) * 2 - 1;
        mouse.ty = (e.clientY / innerHeight) * 2 - 1;
      }, { passive: true });
      document.documentElement.addEventListener('pointerleave', () => { mouse.on = 0; });
    }
    let on = false, last = 0;
    const loop = (now) => {
      if (!on) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
      S.t += dt;
      mouse.soft += (mouse.on - mouse.soft) * (1 - Math.exp(-dt * 6));
      mouse.sx += (mouse.tx - mouse.sx) * (1 - Math.exp(-dt * 4));
      mouse.sy += (mouse.ty - mouse.sy) * (1 - Math.exp(-dt * 4));
      draw(now / 1000);
    };
    new IntersectionObserver(([e]) => {
      const was = on; on = e.isIntersecting;
      if (on && !was) { last = performance.now(); requestAnimationFrame(loop); }
    }).observe(box);
  }
  window.__bloom = S;
  return S;
}

import * as THREE from 'three';
import { PALETTE_GLSL } from './palette.js';

/*
 * The bloom that forms out of the supernova. Petals are bent strips whose
 * curvature is solved in the vertex shader, so the flower can open and breathe.
 * It is rendered very small; every texel becomes one plus sign on the page.
 */

const RINGS = [
  // count, length, width, base tilt closed -> open, bend, hue shift
  { n: 5, L: 0.66, W: 0.52, t0: 0.06, t1: 0.34, bend: 0.22, off: 0.2, hue: 0.0 },
  { n: 7, L: 1.02, W: 0.80, t0: 0.10, t1: 0.66, bend: 0.30, off: 0.0, hue: 0.35 },
  { n: 9, L: 1.2, W: 0.74, t0: 0.16, t1: 1.02, bend: 0.44, off: 0.33, hue: 0.7 },
  { n: 7, L: 1.06, W: 0.56, t0: 0.22, t1: 1.42, bend: 0.62, off: 0.1, hue: 1.0 },
];

export function createFlower() {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const uniforms = { uTime: { value: 0 }, uOpen: { value: 0 } };

  const strip = new THREE.PlaneGeometry(1, 1, 14, 26);
  strip.translate(0, 0.5, 0);
  const total = RINGS.reduce((s, r) => s + r.n, 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = strip.index;
  geo.setAttribute('position', strip.attributes.position);
  const a1 = new Float32Array(total * 4), a2 = new Float32Array(total * 4);
  let k = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const r of RINGS) {
    for (let i = 0; i < r.n; i++, k++) {
      const ang = ((i + r.off) / r.n) * Math.PI * 2 + (rnd() - 0.5) * 0.22;
      a1.set([ang, r.L * (0.9 + rnd() * 0.22), r.W * (0.88 + rnd() * 0.24), r.bend * (0.8 + rnd() * 0.5)], k * 4);
      a2.set([r.t0, r.t1 * (0.9 + rnd() * 0.2), r.hue, rnd()], k * 4);
    }
  }
  geo.setAttribute('aA', new THREE.InstancedBufferAttribute(a1, 4));
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(a2, 4));
  geo.instanceCount = total;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms, toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec4 aA, aB; uniform float uTime, uOpen;
      varying vec2 vUv; varying vec3 vN, vV; varying vec2 vS;
      vec3 petal(float u, float v){
        float L = aA.y, W = aA.z;
        float sway = sin(uTime * .7 + aB.w * 6.28) * .035;
        float tilt = mix(aB.x, aB.y, uOpen) + sway;
        float bend = aA.w * (.35 + .65 * uOpen) + sway * 1.5;
        float th = tilt + bend * v;
        // arc of a circle in the (radial, up) plane
        float b = max(abs(bend), .001) * sign(bend + .0001);
        vec2 p = L / b * vec2(cos(tilt) - cos(th), sin(th) - sin(tilt));
        float w = W * pow(max(sin(3.14159 * pow(v, .72)), 0.), .62) * (1. - .25 * v);
        float cup = (u * u) * w * .9 * (1. - .35 * v);
        vec2 n = vec2(-cos(th), sin(th));                    // towards the flower's centre
        p += n * cup;
        float ruffle = sin(v * 11. + aB.w * 20.) * .012 * abs(u) * 2.;
        vec3 q = vec3(p.x + .05, p.y + ruffle, u * w);
        float c = cos(aA.x), s = sin(aA.x);
        return vec3(c * q.x - s * q.z, q.y, s * q.x + c * q.z);
      }
      void main(){
        float u = position.x, v = position.y;
        vec3 p = petal(u, v);
        vec3 du = petal(u + .01, v) - p, dv = petal(u, v + .01) - p;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vN = normalize(normalMatrix * cross(dv, du)); vV = normalize(-mv.xyz);
        vUv = vec2(u, v); vS = aB.zw;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime; varying vec2 vUv; varying vec3 vN, vV; varying vec2 vS;
      ${PALETTE_GLSL}
      void main(){
        vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
        float key = max(dot(n, normalize(vec3(-.35, .75, .6))), 0.);
        float rim = pow(1. - abs(dot(n, normalize(vV))), 2.2);
        float v = vUv.y, u = vUv.x;
        // heart to tip: amber, coral, magenta, lavender, periwinkle, aqua
        vec3 warm = mix(pal(3.), pal(2.), smoothstep(.0, .12, v));
        warm = mix(warm, pal(1.), smoothstep(.08, .26, v));
        vec3 mid = mix(pal(0.), pal(7.), smoothstep(.22, .5, v));
        vec3 cool = mix(pal(6.), pal(5.), smoothstep(.2, 1., vS.x + (vS.y - .5) * .5));
        vec3 col = mix(warm, mid, smoothstep(.16, .34, v));
        col = mix(col, cool, smoothstep(.3 + .1 * vS.y, .72, v));
        // veins
        float vein = smoothstep(.62, 1., sin((u * (9. + 5. * v) + vS.y) * 6.2831) * .5 + .5);
        col = mix(col, mix(pal(4.), vec3(1.), .35), vein * .38 * smoothstep(.2, .5, v));
        float edge = smoothstep(.40, .5, abs(u));
        float l = .24 + .80 * key + .50 * rim + .30 * edge;
        l *= mix(1.15, .82, v) * (.8 + .4 * vnoise(vec2(u * 9., v * 7.) + vS.y * 30.));
        gl_FragColor = vec4(col * l, 1.);
      }`,
  });
  const petals = new THREE.Mesh(geo, mat);
  petals.frustumCulled = false;
  root.add(petals);

  // stamens
  const sg = new THREE.BufferGeometry();
  const sp = [], sc = [];
  for (let i = 0; i < 90; i++) {
    const a = i * 2.39996, r = 0.012 * Math.sqrt(i);
    for (let j = 0; j < 6; j++) {
      const t = j / 5;
      sp.push(Math.cos(a) * (r + t * 0.08), 0.04 + t * (0.34 - r), Math.sin(a) * (r + t * 0.08));
      sc.push(t);
    }
  }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sg.setAttribute('aT', new THREE.Float32BufferAttribute(sc, 1));
  root.add(new THREE.Points(sg, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `attribute float aT; varying float vT; void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = aT > .9 ? 3. : 1.5; }`,
    fragmentShader: `varying float vT; ${PALETTE_GLSL} void main(){ gl_FragColor = vec4(mix(pal(1.), mix(pal(3.), vec3(1.), .4), vT), 1.); }`,
  })));

  // roots: dotted strands trailing below
  const R = 26, SEG = 90;
  const rp = [], ra = [];
  for (let i = 0; i < R; i++) {
    const a = rnd() * Math.PI * 2, s = rnd();
    for (let j = 0; j < SEG; j++) { rp.push(a, s, i); ra.push(j / (SEG - 1)); }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setAttribute('aT', new THREE.Float32BufferAttribute(ra, 1));
  const roots = new THREE.Points(rg, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aT; uniform float uTime, uOpen; varying vec3 vC; varying float vA;
      ${PALETTE_GLSL}
      void main(){
        float a = position.x, s = position.y, id = position.z;
        float len = (.7 + s * 1.05) * uOpen;
        float r = .05 + (.25 + .75 * h11(id * 3.7)) * pow(aT, .55) * 1.05;
        float wob = sin(aT * 7. + uTime * .5 + id) * .05 * aT;
        vec3 p = vec3(cos(a) * r + wob, .03 - aT * aT * len - aT * .1, sin(a) * r * .6 + wob);
        vC = mix(pal(1.), pal(mod(id, 3.) < 1. ? 5. : (mod(id, 3.) < 2. ? 6. : 4.)), smoothstep(0., .25, aT));
        float pulse = smoothstep(.93, 1., sin(aT * 9. - uTime * 1.1 + id * 2.) * .5 + .5);
        vA = (1. - aT) * .62 + pulse * .6 * (1. - aT);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); gl_PointSize = 1.6;
      }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ gl_FragColor = vec4(vC * vA, 1.); }`,
  }));
  roots.frustumCulled = false;
  root.add(roots);

  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  cam.position.set(0, 0.9, 4.7);
  cam.lookAt(0, 0.1, 0);

  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, colorSpace: THREE.NoColorSpace });
  return {
    texture: rt.texture,
    resize(cols, rows) { rt.setSize(cols * 2, rows * 2); cam.aspect = cols / rows; cam.updateProjectionMatrix(); },
    render(renderer, time, open, mx, my) {
      uniforms.uTime.value = time;
      uniforms.uOpen.value = open;
      root.rotation.set(0.12 + my * 0.12, time * 0.06 + mx * 0.35, 0);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.setRenderTarget(null);
    },
  };
}

import * as THREE from 'three';
import { PALETTE_GLSL } from './palette.js';

const common = { glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export function createNova(flowerTex) {
  const shared = {
    uRes: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uTime: { value: 0 },
    uContact: { value: new THREE.Vector2() }, uE: { value: 0 }, uSpark: { value: 0 }, uGap: { value: 100 },
    uQ: { value: 6 },
  };

  /* ---- lattice: space itself as a pixel grid, bent by the shockwave ---- */
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  // Pass 1 solves one texel per lattice cell, pass 2 only draws the dots.
  const fieldRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const fieldScene = new THREE.Scene();
  const field = new THREE.Mesh(tri, new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: shared,
    vertexShader: `in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: /* glsl */ `
      precision highp float; precision highp int;
      uniform vec2 uRes, uContact; uniform float uDpr, uTime, uE, uSpark, uGap, uQ;
      out vec4 o;
      ${PALETTE_GLSL}

      // brightness of the warped grid at polar position (r, th); returns intensity, writes colour index
      float field(float r, float th, float e, float R, out float ci){
        float front = pow(e, .55) * 1.9;
        float age = front - r;
        if (age < 0.) { ci = 0.; return 0.; }
        float q = uQ / R;                                    // one lattice cell in units of r
        // rings: a coordinate that is compressed at the front and stretched at the core
        float N = 34.;
        float rr = pow(r + .002, .62) * N - e * 20.;
        float drr = N * .62 * pow(r + .002, -.38) * q;       // cells per ring, keeps lines one or two pixels thin
        float ringId = floor(rr);
        float ring = 1. - smoothstep(drr * .55, drr * 1.05 + .03, abs(fract(rr) - .5));
        // meridians, dragged along by the blast
        float tw = th + .55 * sin(r * 4.2 - e * 6.) * exp(-r * 1.2) + .10 * sin(th * 3. + r * 6.);
        float nR = r < .16 ? 48. : (r < .42 ? 96. : 192.);
        float ra = tw / 6.28318 * nR;
        float rayId = floor(ra);
        float ray = 1. - smoothstep(.0, .5, abs(fract(ra) - .5) - q * nR / (6.28318 * max(r, .02)) * .35);
        ray = step(.62, ray);
        float dash = step(.42, fract(rr * .9 + h11(rayId) * 3. - e * 7.));
        ci = mix(floor(ringId * .5 + h11(ringId) * 2.), floor(h11(rayId + 3.) * 8.), step(ring, .4));
        float dots = .55 + .45 * step(.35, fract(tw * 40.));
        float i = max(ring * dots, ray * dash * .8);
        float wave = exp(-age * 4.2) * 1.0 + .95 * exp(-age * .55);
        return i * wave;
      }

      void main(){
        vec2 cell = floor(gl_FragCoord.xy);
        vec2 p = (cell + .5) * uQ;
        vec2 d = p - uContact;
        float R = length(uRes) * .5;
        float r = length(d) / R, th = atan(d.y, d.x) + 3.14159;
        float n = h21(cell + floor(uTime * 10.));
        vec3 col = vec3(0.); float I = 0.;

        if (uE > 0.) {
          float ci, cj;
          float a = field(r, th, uE, R, ci);
          float b = field(r + uQ / R * 1.6, th, uE, R, cj);
          vec3 c0 = pal(ci), c1 = pal(cj + 3.);
          col = c0 * a + c1 * b * .55;
          I = max(a, b * .7);
          // white-hot front
          float front = pow(uE, .55) * 1.9;
          float hot = exp(-abs(front - r) * 26.) * step(r, front + .02) * (1. - smoothstep(.4, .75, uE));
          col = mix(col, vec3(1.), clamp(hot * 1.4 * step(.25, n), 0., 1.)); I = max(I, hot * step(.25, n) * 1.3);
          // solid pixel fill at the height of the explosion
          float peak = smoothstep(.10, .30, uE) * (1. - smoothstep(.36, .62, uE));
          float grain = vnoise(cell * .09 + vec2(uE * 6., -uE * 4.)) * .65 + n * .35;
          float fill = step(1. - peak * .50, grain) * step(r, front);
          vec3 fc = pal(floor(vnoise(cell * vec2(.035, .05) + 9.) * 7. + vnoise(cell * .16) * 3. + r * 5. - uE * 6.));
          col = mix(col, fc * (.45 + .75 * n), fill * .8 * step(I, .55)); I = max(I, fill * (.35 + .6 * n));
          // the void opens from the centre and everything thins out
          float hole = smoothstep(.34, .92, uE) * 1.35;
          I *= smoothstep(hole - .25, hole + .28, r + (n - .5) * .12);
          I *= 1. - smoothstep(.72, .98, uE);
          // core flash: a stepped cross, no blur
          float fl = smoothstep(0., .03, uE) * (1. - smoothstep(.05, .34, uE));
          float sx = abs(d.x) / R, sy = abs(d.y) / R;
          float star = max(exp(-sx * 3.2) * step(sy, .012 * fl + .16 * fl * exp(-sx * 14.)), exp(-sy * 4.2) * step(sx, .012 * fl + .16 * fl * exp(-sy * 14.)));
          star = max(star, step(r, .13 * fl));
          col = mix(col, mix(vec3(1.), pal(3.), .15), star * fl); I = max(I, star * fl * 1.3);
        }

        // static between the fingertips before they meet
        if (uSpark > 0.) {
          float half_ = max(uGap * .5, 6.);
          float along = d.x / half_;
          float lane = floor(uTime * 16.);
          float y = (vnoise(vec2(d.x * .055 + lane * 5.3, lane)) - .5) * 2. * half_ * .62 * (1. - along * along);
          float y2 = (vnoise(vec2(d.x * .07 - lane * 3.1, lane + 40.)) - .5) * 2. * half_ * .9 * (1. - along * along);
          float on = step(abs(along), 1.) * (step(abs(d.y - y), uQ * .55) + .7 * step(abs(d.y - y2), uQ * .5));
          float halo = uSpark * step(1. - uSpark * .55 * exp(-length(d) / (12. + 40. * uSpark)), n);
          vec3 sc = pal(floor(h21(cell + lane) * 8.));
          float s = clamp(on * step(.3, n) * uSpark * 1.4, 0., 1.);
          col = mix(col, mix(sc, vec3(1.), .45), s); I = max(I, s);
          col = mix(col, sc, halo * (1. - s)); I = max(I, halo * .9);
        }

        o = vec4(min(col, 1.), clamp(I, 0., 1.));
      }`,
  }));
  field.frustumCulled = false;
  fieldScene.add(field);
  const fieldCam = new THREE.Camera();
  const lattice = new THREE.Mesh(tri, new THREE.RawShaderMaterial({
    ...common, uniforms: { ...shared, uField: { value: fieldRT.texture } },
    vertexShader: `in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uField; uniform float uDpr, uQ; out vec4 o;
      void main(){
        vec2 px = gl_FragCoord.xy / uDpr / uQ;
        vec4 t = texelFetch(uField, ivec2(floor(px)), 0);
        vec2 f = abs(fract(px) - .5);
        float al = step(max(f.x, f.y), .16 + .30 * t.a) * smoothstep(.05, .30, t.a);
        if (al < .01) discard;
        o = vec4(t.rgb * al, al);
      }`,
  }));
  lattice.frustumCulled = false;

  /* ---- particles: debris that later settles into the bloom ---- */
  const MAX_CELLS = 22000, EXTRA = 9000, N = MAX_CELLS + EXTRA;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const pUni = {
    ...shared, uFlower: { value: flowerTex }, uFGrid: { value: new THREE.Vector2(120, 90) }, uFOrigin: { value: new THREE.Vector2() },
    uFCell: { value: 8 }, uSettle: { value: 0 }, uCells: { value: MAX_CELLS }, uMouse: { value: new THREE.Vector3(-999, -999, 0) },
  };
  const particles = new THREE.Points(geo, new THREE.RawShaderMaterial({
    ...common, uniforms: pUni,
    vertexShader: /* glsl */ `
      precision highp float; precision highp int;
      uniform sampler2D uFlower; uniform vec2 uRes, uContact, uFGrid, uFOrigin; uniform vec3 uMouse;
      uniform float uDpr, uTime, uE, uFCell, uSettle, uQ; uniform int uCells;
      out vec4 vC; flat out float vPlus;
      ${PALETTE_GLSL}
      void main(){
        int id = gl_VertexID; float fid = float(id);
        gl_Position = vec4(3., 3., 0., 1.); gl_PointSize = 0.; vC = vec4(0.); vPlus = 0.;
        if (uE <= 0.) return;
        vec4 s = vec4(h11(fid + .13), h11(fid * 1.31 + 7.), h11(fid * .73 + 19.), h11(fid * 2.17 + 31.));

        // burst: positions on expanding shells, projected with perspective
        float z = s.x * 2. - 1.; float a = (s.y + (floor(s.y * 37.) / 37. + .5 / 37. - s.y) * .72 * step(.35, s.w)) * 6.28318; // two thirds gather in strands
        vec3 dir = vec3(sqrt(1. - z*z) * vec2(cos(a), sin(a)), z);
        float t = 1. - exp(-uE * (2.2 + 3.4 * s.z));
        float R = max(uRes.x, uRes.y);
        float rad = t * (.10 + .95 * pow(s.w, .6));
        float persp = 1. / max(1.12 - dir.z * rad * .92, .12);
        a = rad * 1.1 * (1. - s.z);
        vec2 dxy = mat2(cos(a), sin(a), -sin(a), cos(a)) * dir.xy;
        vec2 burst = uContact + dxy * rad * R * .62 * persp;
        burst += (vec2(vnoise(vec2(fid, uTime * .25)), vnoise(vec2(uTime * .25, fid))) - .5) * 40. * uE;
        burst = (floor(burst / uQ) + .5) * uQ;
        float sizeB = uQ * clamp(floor(persp * (.4 + 1.5 * s.z * s.z)), 1., 7.) * .82;
        float life = 1. - smoothstep(.45, 1., uE) * .35;
        float strand = floor(s.y * 37.);
        vec3 colB = mix(pal(floor(h11(strand) * 8. + step(.7, s.x) * 3. + rad * 4.)), vec3(1.), step(.93, s.w) * .8);
        float tw = .55 + .45 * step(.3, h11(fid + floor(uTime * 7.)));
        float alB = smoothstep(0., .02, uE - .04 * s.x) * tw * life * step(mix(.25, .68, smoothstep(.1, .4, uE)), h11(fid + 77.));

        // bloom: one plus sign per texel
        bool cell = id < uCells;
        vec2 g = vec2(0.); vec3 fc = vec3(0.); float lum = 0.;
        if (cell) {
          float w = uFGrid.x; g = vec2(mod(fid, w), floor(fid / w));
          if (g.y < uFGrid.y) { fc = textureLod(uFlower, (g + .5) / uFGrid, 0.).rgb; lum = max(fc.r, max(fc.g, fc.b)); }
        }
        float st = h21(g * .37 + 2.) * .45;
        float m = smoothstep(0., 1., clamp((uSettle * 1.45 - st) / 1., 0., 1.));
        if (!cell || lum < .055) {
          alB *= 1. - smoothstep(.05, .75, uSettle * 1.2 - s.z * .3);
          vC = vec4(colB, 1.) * alB;
          if (alB < .01) return;
          gl_Position = vec4(burst / uRes * 2. - 1., 0., 1.);
          gl_PointSize = sizeB * uDpr * 1.;
          return;
        }
        vec2 target = uFOrigin + (g + .5) * uFCell;
        vec2 dm = target - uMouse.xy; float push = uMouse.z * smoothstep(120., 0., length(dm));
        target += normalize(dm + .01) * push * push * 22.;
        float tk = step(.985, h21(g + floor(uTime * 2.5 + h21(g) * 5.)));
        float sizeF = uFCell * mix(.34, 1.06, smoothstep(.04, .72, lum)) * (1. + tk * .35);
        vec3 colF = fc / max(lum, .001) * mix(.35, 1.05, smoothstep(.03, .8, lum));
        colF = mix(colF, vec3(1.), tk * .7 + push * .4);
        vec2 p = mix(burst, target, m);
        p += vec2(-(target - burst).y, (target - burst).x) * .18 * sin(m * 3.14159) * (s.z - .5);
        if (m < .985) p = (floor(p / 3.) + .5) * 3.;
        vPlus = step(.72, m);
        vC = vec4(min(mix(colB, colF, m), 1.), 1.) * mix(alB, 1., m);
        gl_Position = vec4(p / uRes * 2. - 1., 0., 1.);
        gl_PointSize = max(mix(sizeB, sizeF, m) * uDpr, 1.);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; in vec4 vC; flat in float vPlus; out vec4 o;
      void main(){
        vec2 q = abs(gl_PointCoord - .5);
        if (vPlus > .5 && min(q.x, q.y) > .17) discard;
        o = vC;
      }`,
  }));
  particles.frustumCulled = false;

  return {
    lattice, particles, shared, pUni,
    solve(renderer) {
      renderer.setRenderTarget(fieldRT);
      renderer.render(fieldScene, fieldCam);
      renderer.setRenderTarget(null);
    },
    resize(w, h, dpr) {
      shared.uRes.value.set(w, h);
      shared.uDpr.value = dpr;
      shared.uQ.value = w < 700 ? 5 : 6;
      fieldRT.setSize(Math.ceil(w / shared.uQ.value) + 1, Math.ceil(h / shared.uQ.value) + 1);
      const cell = w < 700 ? 5 : Math.max(6.5, Math.min(8.5, w / 190));
      const fh = h * (w < 700 ? 0.62 : 0.86);
      const fw = Math.min(w * 1.0, fh * 1.45);
      let cols = Math.floor(fw / cell), rows = Math.floor(fh / cell);
      while (cols * rows > MAX_CELLS) { cols = Math.floor(cols * 0.95); rows = Math.floor(rows * 0.95); }
      pUni.uFGrid.value.set(cols, rows);
      pUni.uFCell.value = cell;
      pUni.uFOrigin.value.set(Math.round((w - cols * cell) / 2), Math.round(h - rows * cell));
      pUni.uCells.value = Math.min(MAX_CELLS, cols * rows);
      geo.setDrawRange(0, w < 700 ? cols * rows + 3000 : N);
      return { cols, rows };
    },
  };
}

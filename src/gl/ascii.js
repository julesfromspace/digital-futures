import * as THREE from 'three';
import glyphFont from '../assets/code-glyphs.woff2?url';
import { PALETTE_GLSL } from './palette.js';

/*
 * Shape-aware ASCII.
 * Every glyph is measured in 2x3 zones. Each screen cell measures the rendered
 * hand in the same zones and picks the glyph whose ink distribution fits best,
 * so contours follow the strokes of the characters instead of a plain brightness ramp.
 */

const ROBOT = ` .:;,-_=+*/\\|!?^~<>()[]{}0123456789%#$&@xXABCDEF`;
const HUMAN = ` .:,'-~\`"iIl!jrtfcvxzsunoeaykhbdpqgwmXYJTLCUVZQOEHAKRNBWM&`;
const COLS = 16;

async function buildAtlas() {
  try {
    const face = new FontFace('Hand Glyphs', `url(${glyphFont})`, { weight: '500' });
    await face.load();
    document.fonts.add(face);
  } catch { /* fall back to the system monospace */ }

  const chars = [...ROBOT, ...HUMAN];
  const cw = 48, ch = 80;
  const rows = Math.ceil(chars.length / COLS);
  const cv = document.createElement('canvas');
  cv.width = COLS * cw;
  cv.height = rows * ch;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000';
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#fff';
  g.font = `500 ${ch * 0.86}px "Hand Glyphs", ui-monospace, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  chars.forEach((c, i) => g.fillText(c, (i % COLS) * cw + cw / 2, Math.floor(i / COLS) * ch + ch * 0.74));

  // ink per zone
  const vec = new Float32Array(chars.length * 8);
  let max = 0;
  chars.forEach((_, i) => {
    const d = g.getImageData((i % COLS) * cw, Math.floor(i / COLS) * ch, cw, ch).data;
    for (let zy = 0; zy < 3; zy++) for (let zx = 0; zx < 2; zx++) {
      let s = 0;
      const y0 = Math.floor((zy * ch) / 3), y1 = Math.floor(((zy + 1) * ch) / 3);
      for (let y = y0; y < y1; y++) for (let x = (zx * cw) / 2; x < ((zx + 1) * cw) / 2; x++) s += d[(y * cw + x) * 4];
      s /= 255 * (y1 - y0) * (cw / 2);
      vec[i * 8 + zy * 2 + zx] = s;
      max = Math.max(max, s);
    }
  });
  for (let i = 0; i < vec.length; i++) vec[i] /= max;

  const atlas = new THREE.CanvasTexture(cv);
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.flipY = false;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.anisotropy = 4;
  const vecs = new THREE.DataTexture(vec, 2, chars.length, THREE.RGBAFormat, THREE.FloatType);
  vecs.needsUpdate = true;
  return { atlas, vecs, split: [...ROBOT].length, count: chars.length, rows };
}

const QUAD_VS = /* glsl */ `void main(){ gl_Position = vec4(position.xy, 0., 1.); }`;

export async function createAscii(renderer) {
  const A = await buildAtlas();
  const handsRT = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace });
  const cellRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

  const cellMat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: {
      uHands: { value: handsRT.texture }, uVecs: { value: A.vecs },
      uGrid: { value: new THREE.Vector2() }, uSplit: { value: A.split }, uCount: { value: A.count },
      uDivide: { value: 0.5 }, uTime: { value: 0 }, uCell: { value: new THREE.Vector2() },
      uMouse: { value: new THREE.Vector3(-999, -999, 0) },
    },
    vertexShader: `in vec3 position; ${QUAD_VS}`,
    fragmentShader: /* glsl */ `
      precision highp float; precision highp int;
      uniform sampler2D uHands, uVecs; uniform vec2 uGrid, uCell; uniform int uSplit, uCount;
      uniform float uDivide, uTime; uniform vec3 uMouse;
      out vec4 o;
      ${PALETTE_GLSL}
      void main(){
        vec2 c = floor(gl_FragCoord.xy);
        float s[6]; vec3 sum = vec3(0.); float cov = 0.;
        for (int y = 0; y < 3; y++) for (int x = 0; x < 2; x++) {
          vec2 uv = (c + vec2((float(x)+.5)/2., 1. - (float(y)+.5)/3.)) / uGrid;
          vec4 t = texture(uHands, uv);
          float l = dot(t.rgb, vec3(.2126,.7152,.0722));
          s[y*2+x] = pow(clamp(l, 0., 1.), .58);
          sum += t.rgb; cov += t.a;
        }
        cov /= 6.;
        if (cov < .06) { o = vec4(0.); return; }
        vec3 lin = sum / (6. * max(cov, .25));
        bool robot = (c.x + .5) / uGrid.x < uDivide;

        // local contrast, so edges choose directional glyphs
        float mx = 0.; for (int i = 0; i < 6; i++) mx = max(mx, s[i]);
        for (int i = 0; i < 6; i++) s[i] = mx > 0. ? pow(s[i]/mx, 1.7) * mx : 0.;

        // slow mutation: cells re-roll at their own pace; the cursor makes them restless
        vec2 px = (c + .5) * uCell;
        float near = uMouse.z * smoothstep(130., 10., distance(px, uMouse.xy));
        float rate = mix(.55, 14., near);
        float roll = floor(uTime * rate + h21(c) * 9.);
        float mn = 1.; for (int i = 0; i < 6; i++) mn = min(mn, s[i]);
        float flatness = mx > 0. ? mn / mx : 1.;
        // even surfaces may pick freely among similar glyphs, contours stay strict
        float jitter = mix(mix(.10, .62, flatness), .95, near);

        int a = robot ? 0 : uSplit, b = robot ? uSplit : uCount;
        float best = 1e9; int pick = a;
        for (int g = a; g < b; g++) {
          vec4 v0 = texelFetch(uVecs, ivec2(0, g), 0), v1 = texelFetch(uVecs, ivec2(1, g), 0);
          float d = 0., e;
          e = s[0]-v0.x; d += e*e; e = s[1]-v0.y; d += e*e; e = s[2]-v0.z; d += e*e;
          e = s[3]-v0.w; d += e*e; e = s[4]-v1.x; d += e*e; e = s[5]-v1.y; d += e*e;
          d += jitter * h21(vec2(float(g) * 1.7 + roll, dot(c, vec2(1., 57.))));
          if (d < best) { best = d; pick = g; }
        }
        if (pick == a) pick = a + 1;                       // never lose a covered cell
        vec3 col = pow(clamp(lin, 0., 1.), vec3(1./2.2));
        float l = max(col.r, max(col.g, col.b));
        col = col / max(l, .001) * mix(.30, 1.08, smoothstep(.02, .86, l));
        col *= mix(.55, 1., smoothstep(.06, .5, cov));
        o = vec4(min(col, 1.), float(pick) / 255.);
      }`,
  });

  // one point sprite per cell, so glyphs can leave the grid
  const MAX = 34000;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);

  const glyphMat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      uCells: { value: cellRT.texture }, uAtlas: { value: A.atlas },
      uAtlasGrid: { value: new THREE.Vector2(COLS, A.rows) },
      uGrid: { value: new THREE.Vector2() }, uCell: { value: new THREE.Vector2() },
      uRes: { value: new THREE.Vector2() }, uDpr: { value: 1 },
      uMouse: { value: new THREE.Vector3(-999, -999, 0) },
      uContact: { value: new THREE.Vector2() }, uBurst: { value: 0 }, uTime: { value: 0 }, uIntro: { value: 0 },
      uFade: { value: 1 },
    },
    vertexShader: /* glsl */ `
      precision highp float; precision highp int;
      uniform sampler2D uCells; uniform vec2 uGrid, uCell, uRes, uContact, uAtlasGrid;
      uniform vec3 uMouse; uniform float uDpr, uBurst, uTime, uIntro, uFade;
      out vec4 vCol; flat out vec2 vTile; flat out float vBlock; flat out float vAspect;
      ${PALETTE_GLSL}
      void main(){
        int id = gl_VertexID, w = int(uGrid.x);
        ivec2 c = ivec2(id % w, id / w);
        gl_Position = vec4(3., 3., 0., 1.); gl_PointSize = 0.;
        vCol = vec4(0.); vTile = vec2(0.); vBlock = 0.; vAspect = uCell.x / uCell.y;
        if (c.y >= int(uGrid.y)) return;
        vec4 t = texelFetch(uCells, c, 0);
        float g = floor(t.a * 255. + .5);
        if (g < .5) return;
        vec2 p = (vec2(c) + .5) * uCell;                    // css px, origin bottom left
        float rnd = h21(vec2(c) + 3.1), rnd2 = h21(vec2(c) * 1.7 + 11.);
        float alpha = 1.;
        vec3 col = t.rgb;

        // load: characters are typed in from the outer edges towards the fingertips
        float dist = distance(p, uContact) / uRes.x;
        float typed = smoothstep(0., .08, uIntro * 1.25 - (.62 - dist) * 1.25 - rnd * .22);
        alpha *= typed;
        if (typed < .98) g = floor(mod(g + rnd * 40. + uTime * 30., 90.)) + 1.;

        // cursor pushes characters aside
        vec2 dm = p - uMouse.xy; float lm = length(dm);
        float push = uMouse.z * smoothstep(110., 0., lm);
        p += normalize(dm + .001) * push * push * 16.;
        col *= 1. + push * .6;

        // shockwave: glyphs turn into pixels and are thrown outwards
        if (uBurst > 0.) {
          vec2 d = p - uContact; float r = length(d); vec2 n = d / max(r, 1.);
          float front = uBurst * 2.6 * uRes.x;
          float a = clamp((front - r) / uRes.x, 0., 1.4);
          if (a > 0.) {
            float ang = (rnd - .5) * 1.1;
            n = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * n;
            p += n * a * (.25 + rnd2 * .95) * uRes.x * .62;
            p = floor(p / 6.) * 6. + 3.;
            vBlock = step(.045, a);
            col = mix(col, pal(floor(rnd * 8.)), smoothstep(.0, .12, a));
            alpha *= 1. - smoothstep(.35, .95, a + rnd * .25);
          }
        }
        vCol = vec4(col, alpha * uFade);
        vTile = vec2(mod(g, uAtlasGrid.x), floor(g / uAtlasGrid.x));
        gl_Position = vec4(p / uRes * 2. - 1., 0., 1.);
        gl_PointSize = uCell.y * uDpr * 1.12;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uAtlas; uniform vec2 uAtlasGrid;
      in vec4 vCol; flat in vec2 vTile; flat in float vBlock; flat in float vAspect;
      out vec4 o;
      void main(){
        vec2 q = gl_PointCoord;
        float m;
        if (vBlock > .5) {
          vec2 k = abs(q - .5); m = step(max(k.x, k.y), .26);
        } else {
          q.x = (q.x - .5) / vAspect + .5;
          if (q.x < 0. || q.x > 1.) discard;
          m = texture(uAtlas, (vTile + clamp(q, .01, .99)) / uAtlasGrid).r;
          m = smoothstep(.12, .72, m);
        }
        float a = m * vCol.a;
        if (a < .01) discard;
        o = vec4(vCol.rgb, a);
      }`,
  });
  const points = new THREE.Points(geo, glyphMat);
  points.frustumCulled = false;

  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const cellScene = new THREE.Scene();
  const cellMesh = new THREE.Mesh(tri, cellMat);
  cellMesh.frustumCulled = false;
  cellScene.add(cellMesh);
  const cam = new THREE.Camera();

  return {
    points, handsRT,
    uniforms: glyphMat.uniforms, cellUniforms: cellMat.uniforms,
    resize(w, h, dpr) {
      let cw = w < 700 ? 4.4 : Math.min(7.6, Math.max(5.8, w / 236));
      let chh = cw * 1.62;
      let cols = Math.ceil(w / cw), rows = Math.ceil(h / chh);
      while (cols * rows > MAX) { cw *= 1.05; chh = cw * 1.62; cols = Math.ceil(w / cw); rows = Math.ceil(h / chh); }
      handsRT.setSize(cols * 4, rows * 6);
      cellRT.setSize(cols, rows);
      for (const u of [glyphMat.uniforms, cellMat.uniforms]) { u.uGrid.value.set(cols, rows); u.uCell.value.set(cw, chh); }
      glyphMat.uniforms.uRes.value.set(w, h);
      glyphMat.uniforms.uDpr.value = dpr;
      geo.setDrawRange(0, cols * rows);
      return { viewW: cols * cw, viewH: rows * chh };
    },
    renderCells() {
      renderer.setRenderTarget(cellRT);
      renderer.render(cellScene, cam);
      renderer.setRenderTarget(null);
    },
  };
}

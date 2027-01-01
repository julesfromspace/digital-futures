import * as THREE from 'three';
import { createHands } from './gl/hands.js';
import { createAscii } from './gl/ascii.js';
import { createNova } from './gl/nova.js';
import { createFlower } from './gl/flower.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const span = (p, a, b) => clamp01((p - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);

/* Scroll choreography of the sticky stage, in fractions of its travel. */
export const CUES = { meet: [0.004, 0.04], hero: [0.047, 0.16], touch: 0.245, novaEnd: 0.612, settle: [0.4285, 0.704], open: [0.474, 0.911], lead: [0.612, 0.773] };

/* How the hands wait before any scrolling. turn: how far they are still tilted away;
   reach: how far the index fingers are already stretched; air: pixels between a fingertip and the button. */
const REST = { turn: 0.33, reach: 0.575, air: 10 };

/* Upper outline of the waiting robot arm: [distance left of its fingertip, height above it],
   in hand units. Used to keep the hand clear of the hero text. */
const OUTLINE = [[-0.05, 0.05], [0.08, 0.21], [0.43, 0.43], [0.63, 0.59], [1.13, 0.79], [1.63, 0.97], [2.23, 1.15], [3.23, 1.42]];
const outlineAt = (x) => {
  if (x <= OUTLINE[0][0]) return 0;
  const i = OUTLINE.findIndex(([d]) => d >= x);
  if (i < 0) return OUTLINE.at(-1)[1];
  const [x0, y0] = OUTLINE[i - 1] ?? [0, 0], [x1, y1] = OUTLINE[i];
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
};

export async function createStage({ canvas, section, text, button, reduced }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const [hands, ascii] = await Promise.all([createHands(), createAscii(renderer)]);
  const flower = createFlower();
  const nova = createNova(flower.texture);

  /* hands scene */
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 50);
  const D = 9;
  cam.position.z = D;
  const key = new THREE.DirectionalLight(0xffffff, 2.9);
  key.position.set(-1.4, 5.2, 4.6);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 4, bottom: -4, near: 0.1, far: 16 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.002;
  key.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight(0xffffff, 0.72);
  fill.position.set(2, -0.5, 6);
  const rim = new THREE.DirectionalLight(0xffffff, 0.8);
  rim.position.set(0, -4, -3);
  const glowA = new THREE.PointLight(0xe650c8, 0, 3.2, 1.6);
  const glowB = new THREE.PointLight(0x6cdde6, 0, 3.2, 1.6);
  scene.add(key, fill, rim, glowA, glowB, hands.human.group, hands.robot.group);

  /* output scene, drawn in css pixels by the shaders themselves */
  const out = new THREE.Scene();
  ascii.points.renderOrder = 1;
  nova.lattice.renderOrder = 2;
  nova.particles.renderOrder = 3;
  out.add(ascii.points, nova.lattice, nova.particles);
  const nullCam = new THREE.Camera();

  let W = 1, H = 1, view = { viewW: 1, viewH: 1 }, k = 200, contact = { x: 0, y: 0 }, drop = 0, gap = 0;
  /* The fingertips wait on either side of the button. On short windows the hero text
     reaches down to the hands, so they wait a little lower and the button follows. */
  const settleRest = () => {
    const box = canvas.parentElement.getBoundingClientRect();
    const tipY = H - contact.y;
    gap = button.offsetWidth / 2 + REST.air + 0.075 * k;
    let need = 0;
    for (const node of text) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const t = range.getBoundingClientRect();
      if (!t.width) continue;
      const above = outlineAt((contact.x - gap - (t.left - box.left)) / k) * k;
      need = Math.max(need, t.bottom - box.top + 14 - (tipY - above));
    }
    drop = Math.min(need, Math.max(0, H - tipY - 0.6 * k)) / k;
    button.style.top = `${tipY + drop * k}px`;
  };
  const resize = () => {
    const r = canvas.parentElement.getBoundingClientRect();
    W = Math.round(r.width);
    H = Math.round(r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    view = ascii.resize(W, H, dpr);
    const f = nova.resize(W, H, dpr);
    flower.resize(f.cols, f.rows);
    k = Math.min(Math.max(W * 0.172, 112), H * 0.36);
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(view.viewH / k / 2 / D));
    cam.aspect = view.viewW / view.viewH;
    cam.updateProjectionMatrix();
    contact = { x: W / 2, y: H * (W < 700 ? 0.36 : 0.345) };
    for (const u of [ascii.uniforms, nova.shared]) u.uContact.value.set(contact.x, contact.y);
    ascii.cellUniforms.uDivide.value = contact.x / view.viewW;
    settleRest();
  };
  resize();
  new ResizeObserver(resize).observe(canvas.parentElement);
  const textSize = new ResizeObserver(settleRest); // also fires when the fonts arrive
  for (const node of [...text, button]) textSize.observe(node);

  /* pointer */
  const mouse = { x: -999, y: -999, on: 0, tx: 0, ty: 0, sx: 0, sy: 0 };
  if (matchMedia('(hover: hover)').matches) {
    addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = r.height - (e.clientY - r.top);
      mouse.on = 1;
      mouse.tx = (e.clientX / innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { mouse.on = 0; });
  }

  const S = { p: 0, target: 0, burst: 0, intro: 0, mouseOn: 0 };

  /* The same story without scrolling, started by the button: the fingers meet (`onBurst`), the supernova
     fills the page (`peak`: time to swap what lies behind it), then it clears from the centre
     (`clear`: what lies behind may come forward). */
  const SHOW = { approach: 1.5, peak: 0.36, clear: 0.7, rise: 0.36, fall: 0.4 }; // seconds, burst level, burst per second
  let show = null;
  const play = (cues) => {
    if (reduced || show || S.burst > 0) return false;
    show = { t: 0, from: S.p, burst: false, peaked: false, cleared: false, ...cues };
    return true;
  };
  const stop = () => { if (show && !show.peaked) { show.onStop(); show = null; } }; // the scroll position takes over again
  const runShow = (dt) => {
    show.t += dt;
    const a = Math.min(1, show.t / SHOW.approach);
    S.p = show.from + (CUES.touch - show.from) * a * a * (3 - 2 * a);
    if (a < 1) return;
    if (!show.burst) { show.burst = true; show.onBurst(); }
    S.burst = Math.min(1, S.burst + dt * (show.peaked ? SHOW.fall : SHOW.rise));
    if (!show.peaked && S.burst >= SHOW.peak) { show.peaked = true; show.onPeak(); }
    if (!show.cleared && S.burst >= SHOW.clear) { show.cleared = true; show.onClear(); }
    canvas.style.opacity = 1 - span(S.burst, 0.72, 1);
    if (S.burst >= 1) {
      show.onEnd();
      show = null;
      canvas.style.opacity = '';
      S.p = progress();
    }
  };
  const progress = () => {
    const r = section.getBoundingClientRect();
    return clamp01(-r.top / Math.max(1, r.height - innerHeight));
  };
  S.p = S.target = progress();

  const world = (px, py) => [(px - view.viewW / 2) / k, (py - view.viewH / 2) / k];

  const frame = (now, dt) => {
    const time = now / 1000;
    S.target = progress();
    if (show) runShow(dt);
    else S.p += (S.target - S.p) * (reduced ? 1 : 1 - Math.exp(-dt * 9));
    const p = S.p;

    /* The explosion plays itself once the fingers touch; scrolling carries it on. */
    const scrub = span(p, CUES.touch, CUES.novaEnd);
    const touched = p >= CUES.touch - 0.002;
    const goal = touched ? Math.max(0.42, scrub) : 0;
    if (show) { /* runs on its own clock */ }
    else if (reduced) S.burst = touched ? 0.99 : 0; // no explosion, the bloom is simply there
    else if (goal > S.burst) S.burst = Math.min(goal, S.burst + dt * (S.burst < 0.42 ? 0.36 : 1.4));
    else S.burst = Math.max(goal, S.burst - dt * 0.9);
    const e = S.burst;
    const settle = reduced ? +touched : ease(span(p, ...CUES.settle)) * span(e, 0.4, 0.6);
    S.intro = Math.min(1, S.intro + dt / 1.9);
    S.mouseOn += (mouse.on - S.mouseOn) * (1 - Math.exp(-dt * 6));
    mouse.sx += (mouse.tx - mouse.sx) * (1 - Math.exp(-dt * 4));
    mouse.sy += (mouse.ty - mouse.sy) * (1 - Math.exp(-dt * 4));

    renderer.setRenderTarget(null);
    renderer.clear();

    const showHands = e < 0.62;
    ascii.points.visible = showHands;
    if (showHands) {
      const a = span(p, 0, CUES.touch);
      const approach = a * a * (3 - 2 * a) * 0.55 + a * 0.45;
      const reach = REST.reach + (1 - REST.reach) * ease(span(a, 0, 0.92));
      const idle = 1 - approach;
      const calm = REST.turn * idle;
      const breathe = reduced ? 0 : Math.sin(time * 0.9) * idle * 0.6;
      const breathe2 = reduced ? 0 : Math.sin(time * 0.75 + 1.7) * idle * 0.6;
      hands.human.update(reach, breathe2);
      hands.robot.update(reach, breathe);

      const offX = gap * idle;
      const [cx, cy] = world(contact.x, contact.y);
      const touchPad = 0.012;
      hands.robot.group.position.set(cx - offX / k - touchPad, cy - drop * idle + calm * 0.06 + breathe * 0.018, 0);
      hands.human.group.position.set(cx + offX / k + touchPad, cy - drop * idle - calm * 0.12 + breathe2 * 0.02, 0);
      const d = THREE.MathUtils.degToRad;
      const mx = mouse.sx * S.mouseOn, my = mouse.sy * S.mouseOn;
      hands.robot.tilt.rotation.set(d(14 + my * 8), d(-22 - mx * 7), d(17 - calm * 17));
      hands.human.tilt.rotation.set(d(-4 + my * 8), d(-20 + mx * 7), d(-15 + calm * 7));

      const near = span(a, 0.55, 1);
      const flick = reduced ? 1 : 0.75 + 0.25 * Math.sin(time * 31) * Math.sin(time * 17);
      const glow = near * near * 1.6 * flick + (e > 0 ? 7 * (1 - span(e, 0, 0.3)) : 0);
      glowA.intensity = glow * 1.1;
      glowB.intensity = glow;
      glowA.position.set(cx + 0.05, cy + 0.22, 0.5);
      glowB.position.set(cx - 0.05, cy - 0.22, 0.5);

      renderer.setRenderTarget(ascii.handsRT);
      renderer.clear();
      renderer.render(scene, cam);
      const cu = ascii.cellUniforms, gu = ascii.uniforms;
      cu.uTime.value = gu.uTime.value = reduced ? 0 : time;
      cu.uMouse.value.set(mouse.x, mouse.y, S.mouseOn);
      gu.uMouse.value.set(mouse.x, mouse.y, S.mouseOn);
      ascii.renderCells();
      gu.uBurst.value = e;
      gu.uIntro.value = reduced ? 1 : S.intro;
      nova.shared.uSpark.value = e > 0 ? 0 : span(a, 0.6, 1);
      nova.shared.uGap.value = 2 * offX;
    } else nova.shared.uSpark.value = 0;

    nova.lattice.visible = (e > 0 && e < 0.985) || nova.shared.uSpark.value > 0;
    nova.particles.visible = e > 0;
    if (e > 0) {
      const open = reduced ? 0.7 : 0.1 + 0.62 * ease(span(p, ...CUES.open));
      flower.render(renderer, reduced ? 4 : time, open, mouse.sx * S.mouseOn, mouse.sy * S.mouseOn);
    }
    nova.shared.uTime.value = reduced ? 1 : time;
    nova.shared.uE.value = e;
    nova.pUni.uSettle.value = settle;
    nova.pUni.uMouse.value.set(mouse.x, mouse.y, S.mouseOn * settle);

    if (nova.lattice.visible) nova.solve(renderer);
    renderer.setRenderTarget(null);
    renderer.render(out, nullCam);
    return { p, e, settle };
  };

  return { frame, play, stop, renderer, state: S };
}

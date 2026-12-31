import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import handUrl from '../assets/hand.glb?url';

/*
 * Both hands share one skeleton (the 25 WebXR hand joints).
 *
 * Bind space of the source mesh: fingers point along -Y, the back of the hand
 * faces +X, the thumb sits towards -Z. Every joint gets a delta matrix T_j that
 * maps bind space to posed space, so a skinned mesh (human) and rigid parts
 * (robot) can be driven by exactly the same pose.
 */

const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const FINGER_JOINTS = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'];
const THUMB_JOINTS = ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'];

const rad = THREE.MathUtils.degToRad;
const lerp = THREE.MathUtils.lerp;

/* Angles in degrees. Fingers: [knuckle, middle, end, splay]. Positive = curl towards the palm. */
export const POSES = {
  human: {
    rest: {
      wrist: [6, 0, 0],
      thumb: [14, 10, 18, 6],
      index: [16, 26, 16, 0],
      middle: [44, 44, 26, 0],
      ring: [56, 52, 30, 0],
      pinky: [58, 48, 28, 0],
    },
    reach: {
      wrist: [-7, 0, 0],
      thumb: [12, 6, 12, 4],
      index: [-3, 9, 5, 0],
      middle: [33, 44, 26, 0],
      ring: [47, 54, 32, 0],
      pinky: [50, 52, 30, 0],
    },
  },
  robot: {
    rest: {
      wrist: [16, 0, 0],
      thumb: [2, 8, 16, 2],
      index: [-2, 24, 16, 0],
      middle: [20, 44, 26, 0],
      ring: [36, 48, 28, 0],
      pinky: [46, 44, 28, 0],
    },
    reach: {
      wrist: [13, 0, 0],
      thumb: [0, 6, 14, 2],
      index: [-8, 10, 6, 0],
      middle: [24, 48, 28, 0],
      ring: [38, 52, 32, 0],
      pinky: [44, 50, 32, 0],
    },
  },
};

const mixPose = (a, b, t) => {
  const out = {};
  for (const k in a) out[k] = a[k].map((v, i) => lerp(v, b[k][i], t));
  return out;
};

class Rig {
  constructor(joints) {
    this.p = joints; // name -> Vector3 in bind space
    this.T = {};
    for (const k in joints) this.T[k] = new THREE.Matrix4();
    this._r = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this.axis = {};
    const up = new THREE.Vector3(1, 0, 0);
    for (const f of FINGERS) {
      const dir = joints[`${f}-tip`].clone().sub(joints[`${f}-phalanx-proximal`]).normalize();
      this.axis[f] = new THREE.Vector3().crossVectors(up, dir).normalize(); // curl axis
    }
    const td = joints['thumb-tip'].clone().sub(joints['thumb-phalanx-proximal']).normalize();
    this.axis.thumb = new THREE.Vector3().crossVectors(new THREE.Vector3(0.25, 0, -1).normalize(), td).normalize();
    this.up = up;
  }

  rotateAbout(name, parent, q) {
    const p = this.p[name];
    const m = this._r.makeRotationFromQuaternion(q);
    const e = m.elements;
    const x = p.x, y = p.y, z = p.z;
    e[12] = x - (e[0] * x + e[4] * y + e[8] * z);
    e[13] = y - (e[1] * x + e[5] * y + e[9] * z);
    e[14] = z - (e[2] * x + e[6] * y + e[10] * z);
    this.T[name].multiplyMatrices(parent, m);
  }

  pose(P) {
    const { _q: q, _q2: q2 } = this;
    const I = new THREE.Matrix4();
    // Wrist: pitch (curl), yaw (sideways), roll
    q.setFromAxisAngle(new THREE.Vector3(0, 0, -1), rad(P.wrist[0]));
    q2.setFromAxisAngle(this.up, rad(P.wrist[1]));
    q.multiply(q2);
    this.rotateAbout('wrist', I, q);

    for (const f of FINGERS) {
      const a = P[f.split('-')[0]];
      const ax = this.axis[f];
      this.T[`${f}-metacarpal`].copy(this.T.wrist);
      q.setFromAxisAngle(this.up, rad(a[3]));
      q2.setFromAxisAngle(ax, rad(a[0]));
      this.rotateAbout(`${f}-phalanx-proximal`, this.T.wrist, q.multiply(q2));
      this.rotateAbout(`${f}-phalanx-intermediate`, this.T[`${f}-phalanx-proximal`], q.setFromAxisAngle(ax, rad(a[1])));
      this.rotateAbout(`${f}-phalanx-distal`, this.T[`${f}-phalanx-intermediate`], q.setFromAxisAngle(ax, rad(a[2])));
      this.T[`${f}-tip`].copy(this.T[`${f}-phalanx-distal`]);
    }
    const t = P.thumb;
    const ax = this.axis.thumb;
    q.setFromAxisAngle(ax, rad(t[0]));
    q2.setFromAxisAngle(new THREE.Vector3(0, 0, -1), rad(t[3]));
    this.rotateAbout('thumb-metacarpal', this.T.wrist, q.multiply(q2));
    this.rotateAbout('thumb-phalanx-proximal', this.T['thumb-metacarpal'], q.setFromAxisAngle(ax, rad(t[1])));
    this.rotateAbout('thumb-phalanx-distal', this.T['thumb-phalanx-proximal'], q.setFromAxisAngle(ax, rad(t[2])));
    this.T['thumb-tip'].copy(this.T['thumb-phalanx-distal']);
  }

  tip(target) {
    return target.copy(this.p['index-finger-tip']).applyMatrix4(this.T['index-finger-tip']);
  }
}

/* ---------- human ---------- */

// Radial cross-section of a closed mesh at height y.
function slice(geo, y, seg) {
  const p = geo.attributes.position, ix = geo.index;
  const pts = [];
  for (let i = 0; i < ix.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = ix.getX(i + k), b = ix.getX(i + ((k + 1) % 3));
      const ya = p.getY(a) - y, yb = p.getY(b) - y;
      if (ya * yb < 0) {
        const t = ya / (ya - yb);
        pts.push([lerp(p.getX(a), p.getX(b), t), lerp(p.getZ(a), p.getZ(b), t)]);
      }
    }
  }
  const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const polar = pts.map(([x, z]) => [Math.atan2(z - cz, x - cx), Math.hypot(x - cx, z - cz)]).sort((a, b) => a[0] - b[0]);
  const radius = [];
  for (let s = 0; s < seg; s++) {
    let a = (s / seg) * Math.PI * 2;
    if (a > Math.PI) a -= Math.PI * 2;
    let hi = polar.findIndex((q) => q[0] > a);
    let lo = hi - 1;
    let A, B;
    if (hi <= 0) { A = polar[polar.length - 1]; B = polar[0]; }
    else { A = polar[lo]; B = polar[hi]; }
    let a0 = A[0], b0 = B[0], aa = a;
    if (b0 < a0) { b0 += Math.PI * 2; if (aa < a0) aa += Math.PI * 2; }
    radius.push(lerp(A[1], B[1], b0 === a0 ? 0 : (aa - a0) / (b0 - a0)));
  }
  return { cx, cz, radius };
}

function buildHuman(srcMesh, rig, order) {
  const g = srcMesh.geometry.clone();
  const pos = g.attributes.position;
  const n = pos.count;

  // Blood-warm knuckles and fingertips, paler nails: gives the skin some life at glyph scale.
  const col = new Float32Array(n * 3);
  const base = new THREE.Color(0xd79b78);
  const rosy = new THREE.Color(0xd0705a);
  const pale = new THREE.Color(0xf3cdb0);
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const warm = [];
  for (const f of [...FINGERS, 'thumb']) {
    for (const j of f === 'thumb' ? THUMB_JOINTS : FINGER_JOINTS) {
      if (j === 'metacarpal') continue;
      warm.push([rig.p[`${f}-${j}`], j === 'tip' ? 0.016 : 0.011, j === 'tip' ? 0.75 : 0.5]);
    }
  }
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i);
    let k = 0;
    for (const [p, r, s] of warm) k = Math.max(k, s * Math.max(0, 1 - p.distanceTo(v) / r));
    c.copy(base).lerp(rosy, k);
    if (v.x < 0.018 && v.y > -0.05) c.lerp(pale, 0.35); // palm
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // a touch more flesh on the slim source mesh, so the fingers carry enough glyphs
  const nrm = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    const k = 0.0011 * THREE.MathUtils.smoothstep(0.02 - pos.getY(i), 0, 0.03);
    pos.setXYZ(i, pos.getX(i) + nrm.getX(i) * k, pos.getY(i) + nrm.getY(i) * k, pos.getZ(i) + nrm.getZ(i) * k);
  }

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
  const mesh = new THREE.SkinnedMesh(g, mat);
  mesh.bindMode = 'detached';
  mesh.frustumCulled = false;
  const bones = [...order, 'arm'].map(() => new THREE.Bone());
  const skel = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
  mesh.bind(skel, new THREE.Matrix4());
  mesh.castShadow = mesh.receiveShadow = true;

  const root = new THREE.Group();
  root.add(mesh);

  // Forearm: lofted from the real cross-section of the wrist into an ellipse, and
  // skinned between the wrist and the (static) arm so the joint bends smoothly.
  const seg = 48, ringN = 34, L = 0.6;
  const y0 = 0.058;
  const { cx, cz, radius } = slice(g, y0, seg);
  const fp = [], fi = [], fc = [], sIdx = [], sW = [];
  const WRIST = order.indexOf('wrist'), ARM = order.length;
  for (let i = 0; i <= ringN; i++) {
    const t = i / ringN;
    const y = y0 - 0.004 + t * L;
    const morph = THREE.MathUtils.smoothstep(t, 0.0, 0.16);
    const swell = THREE.MathUtils.smoothstep(t, 0.04, 0.62);
    const rx = lerp(0.0215, 0.043, swell), rz = lerp(0.0285, 0.049, swell);
    const bend = THREE.MathUtils.smoothstep(t, 0.0, 0.1);
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ell = 1 / Math.hypot(ca / rx, sa / rz);
      const r = lerp(radius[s] * 1.012, ell, morph);
      fp.push(cx - 0.004 * swell + ca * r, y, cz + sa * r);
      c.copy(base).lerp(pale, 0.3 * Math.max(0, -ca));
      fc.push(c.r, c.g, c.b);
      sIdx.push(WRIST, ARM, 0, 0);
      sW.push(1 - bend, bend, 0, 0);
      if (i < ringN) {
        const a0 = i * seg + s, a1 = i * seg + ((s + 1) % seg);
        fi.push(a0, a0 + seg, a1, a1, a0 + seg, a1 + seg);
      }
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
  fg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
  fg.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4));
  fg.setIndex(fi);
  fg.computeVertexNormals();
  // make sure the tube faces outwards
  const nn = fg.attributes.normal;
  if (nn.getX(seg * 10) < 0) {
    for (let k = 0; k < nn.array.length; k++) nn.array[k] *= -1;
    for (let k = 0; k < fi.length; k += 3) [fi[k], fi[k + 1]] = [fi[k + 1], fi[k]];
    fg.setIndex(fi);
  }
  const arm = new THREE.SkinnedMesh(fg, mat);
  arm.bindMode = 'detached';
  arm.frustumCulled = false;
  arm.bind(skel, new THREE.Matrix4());
  arm.castShadow = arm.receiveShadow = true;
  root.add(arm);

  return {
    root,
    apply() {
      order.forEach((name, i) => bones[i].matrixWorld.copy(rig.T[name]));
      skel.update();
    },
  };
}

/* ---------- robot ---------- */

function buildRobot(rig) {
  const root = new THREE.Group();
  const groups = {};
  const group = (name) => {
    if (!groups[name]) {
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      root.add(g);
      groups[name] = g;
    }
    return groups[name];
  };

  const shell = new THREE.MeshStandardMaterial({ color: 0xe9e9ea, roughness: 0.34, metalness: 0.12 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x6c6d72, roughness: 0.34, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5, metalness: 0.4 });

  const add = (parent, geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const Y = new THREE.Vector3(0, 1, 0);
  const alongAxis = (m, a, b, t = 0.5) => {
    m.position.lerpVectors(a, b, t);
    m.quaternion.setFromUnitVectors(Y, b.clone().sub(a).normalize());
  };

  // A finger segment: a dark core, a pale shell with a gap at each end, a slotted top plate.
  const segment = (g, a, b, r, { gap = 0.17, taper = 1 } = {}) => {
    const len = a.distanceTo(b);
    alongAxis(add(g, new THREE.CylinderGeometry(r * 0.52, r * 0.52, len, 12), dark), a, b);
    const s = len * (1 - gap * 2);
    const sh = add(g, new RoundedBoxGeometry(r * 1.86, s, r * 1.94 * taper, 4, r * 0.62), shell);
    alongAxis(sh, a, b);
    return sh;
  };
  const pin = (g, p, r, w, axis) => {
    const m = add(g, new THREE.CylinderGeometry(r, r, w, 22), steel);
    m.position.copy(p);
    m.quaternion.setFromUnitVectors(Y, axis);
    const h = add(g, new THREE.CylinderGeometry(r * 0.5, r * 0.5, w * 1.12, 16), dark);
    h.position.copy(p);
    h.quaternion.copy(m.quaternion);
  };

  const R = { 'index-finger': 0.0088, 'middle-finger': 0.0092, 'ring-finger': 0.0087, 'pinky-finger': 0.0076 };
  for (const f of FINGERS) {
    const r = R[f];
    const J = FINGER_JOINTS.map((j) => rig.p[`${f}-${j}`]);
    const ax = rig.axis[f];
    const tip = J[4].clone().add(J[4].clone().sub(J[3]).normalize().multiplyScalar(0.002));
    segment(group(`${f}-phalanx-proximal`), J[1], J[2], r * 1.06);
    segment(group(`${f}-phalanx-intermediate`), J[2], J[3], r * 0.98, { gap: 0.2 });
    // fingertip: capsule with a dark contact pad
    const g = group(`${f}-phalanx-distal`);
    const cap = add(g, new THREE.CapsuleGeometry(r * 0.86, J[3].distanceTo(tip) * 0.42, 8, 18), shell);
    alongAxis(cap, J[3], tip, 0.6);
    pin(group(`${f}-phalanx-proximal`), J[1], r * 1.12, r * 2.1, ax);
    pin(group(`${f}-phalanx-intermediate`), J[2], r * 0.98, r * 2.16, ax);
    pin(g, J[3], r * 0.84, r * 2.0, ax);
    // metacarpal rods on the back of the hand
    const m0 = J[0].clone().lerp(J[1], 0.1), m1 = J[0].clone().lerp(J[1], 0.86);
    alongAxis(add(group('wrist'), new THREE.CylinderGeometry(r * 0.7, r * 0.8, m0.distanceTo(m1), 12), steel), m0, m1);
  }

  // Thumb
  {
    const J = THUMB_JOINTS.map((j) => rig.p[`thumb-${j}`]);
    const ax = rig.axis.thumb;
    segment(group('thumb-metacarpal'), J[0], J[1], 0.0112, { gap: 0.1 });
    segment(group('thumb-phalanx-proximal'), J[1], J[2], 0.0104, { gap: 0.18 });
    const g = group('thumb-phalanx-distal');
    const cap = add(g, new THREE.CapsuleGeometry(0.0094, 0.008, 8, 18), shell);
    alongAxis(cap, J[2], J[3], 0.72);
    pin(group('thumb-phalanx-proximal'), J[1], 0.0112, 0.023, ax);
    pin(g, J[2], 0.0096, 0.022, ax);
    pin(group('thumb-metacarpal'), J[0], 0.0135, 0.025, ax);
  }

  // Palm: back plate, palm plate, side cheek
  {
    const g = group('wrist');
    const w = rig.p.wrist;
    const k = rig.p['middle-finger-phalanx-proximal'];
    const cy = lerp(w.y, k.y, 0.52), len = Math.abs(w.y - k.y);
    const z0 = 0.0145;
    const back = add(g, new RoundedBoxGeometry(0.0105, len * 0.66, 0.064, 5, 0.005), shell);
    back.position.set(0.0425, cy - 0.004, z0);
    back.rotation.z = 0.05;
    const core = add(g, new RoundedBoxGeometry(0.022, len * 0.86, 0.056, 4, 0.006), dark);
    core.position.set(0.03, cy, z0);
    const palm = add(g, new RoundedBoxGeometry(0.0115, len * 0.6, 0.06, 5, 0.005), shell);
    palm.position.set(0.0155, cy - 0.006, z0 + 0.003);
    const cheek = add(g, new RoundedBoxGeometry(0.0155, len * 0.42, 0.007, 4, 0.003), shell);
    cheek.position.set(0.0305, cy - 0.02, z0 - 0.031);
    // wrist joint
    pin(g, new THREE.Vector3(w.x - 0.007, w.y + 0.002, w.z + 0.002), 0.0195, 0.046, new THREE.Vector3(0, 0, 1));
  }

  // Forearm (does not follow the wrist)
  {
    const w = rig.p.wrist;
    const cx = w.x - 0.007, cz = w.z + 0.003;
    const ring = (y, r, h, mat) => {
      const m = add(root, new THREE.CylinderGeometry(r, r, h, 40), mat);
      m.position.set(cx, y, cz);
      m.scale.z = 1.14;
      return m;
    };
    ring(w.y + 0.024, 0.0205, 0.011, steel);
    ring(w.y + 0.034, 0.0165, 0.02, dark);
    ring(w.y + 0.046, 0.0245, 0.01, shell);
    ring(w.y + 0.054, 0.02, 0.01, dark);
    const plate = (y0, y1, r0, r1) => {
      const m = add(root, new THREE.CylinderGeometry(r1, r0, y1 - y0, 40), shell);
      m.position.set(cx, (y0 + y1) / 2, cz);
      m.scale.z = 1.12;
      return m;
    };
    plate(w.y + 0.06, w.y + 0.128, 0.0285, 0.0345);
    ring(w.y + 0.133, 0.029, 0.014, dark);
    plate(w.y + 0.139, w.y + 0.27, 0.0365, 0.0435);
    ring(w.y + 0.276, 0.037, 0.016, dark);
    plate(w.y + 0.283, w.y + 0.5, 0.044, 0.046);
    // pistons along the viewer-facing side
    for (const dx of [-0.0135, 0.0135]) {
      const p = add(root, new THREE.CylinderGeometry(0.0032, 0.0032, 0.07, 10), steel);
      p.position.set(cx + dx, w.y + 0.034, cz - 0.0225);
      const s = add(root, new RoundedBoxGeometry(0.006, 0.062, 0.006, 3, 0.002), dark);
      s.position.set(cx + dx * 1.1, w.y + 0.098, cz - 0.0365);
    }
    const slot = add(root, new RoundedBoxGeometry(0.03, 0.075, 0.004, 3, 0.0018), dark);
    slot.position.set(cx, w.y + 0.205, cz - 0.0455);
    const led = add(root, new RoundedBoxGeometry(0.016, 0.05, 0.004, 3, 0.0018), steel);
    led.position.set(cx, w.y + 0.205, cz - 0.047);
  }

  return {
    root,
    apply() {
      for (const name in groups) groups[name].matrix.copy(rig.T[name]);
    },
  };
}

/* ---------- public ---------- */

const CANON = new THREE.Matrix4().set(0, 1, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1); // bind -> points left, thumb to viewer
const SCALE = 10;

async function decode(url) {
  // The one-file build embeds the mesh; decode it directly, since strict hosts block fetch() on data: URLs.
  const buf = url.startsWith('data:')
    ? Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer
    : await (await fetch(url)).arrayBuffer();
  return new GLTFLoader().parseAsync(buf, '');
}

export async function createHands() {
  const gltf = await decode(handUrl);
  let src;
  gltf.scene.traverse((o) => { if (o.isSkinnedMesh) src = o; });
  const order = src.skeleton.bones.map((b) => b.name);
  const joints = {};
  gltf.scene.updateMatrixWorld(true);
  // joint positions from the inverse bind matrices, so they match the geometry exactly
  src.skeleton.boneInverses.forEach((m, i) => {
    joints[order[i]] = new THREE.Vector3().setFromMatrixPosition(m.clone().invert());
  });

  const make = (kind) => {
    const rig = new Rig(joints);
    const built = kind === 'human' ? buildHuman(src, rig, order) : buildRobot(rig);
    // outer: placed so that the index fingertip sits on the group's origin
    const outer = new THREE.Group();
    const tilt = new THREE.Group();
    const canon = new THREE.Group();
    canon.matrixAutoUpdate = false;
    canon.add(built.root);
    tilt.add(canon);
    outer.add(tilt);
    if (kind === 'robot') outer.scale.x = -1;
    const tip = new THREE.Vector3();
    return {
      group: outer,
      tilt,
      update(reach, wobble = 0) {
        const P = mixPose(POSES[kind].rest, POSES[kind].reach, reach);
        const s = kind === 'human' ? 1 : -1;
        P.wrist[0] += wobble * 1.6 * s;
        P.index[0] += wobble * 1.2;
        P.middle[0] -= wobble * 2.0;
        P.ring[0] -= wobble * 1.4;
        P.thumb[1] += wobble * 1.5;
        rig.pose(P);
        built.apply();
        rig.tip(tip);
        canon.matrix.makeTranslation(-tip.x, -tip.y, -tip.z).premultiply(CANON);
        canon.matrix.premultiply(new THREE.Matrix4().makeScale(SCALE, SCALE, SCALE));
        canon.matrixWorldNeedsUpdate = true;
      },
    };
  };
  return { human: make('human'), robot: make('robot') };
}

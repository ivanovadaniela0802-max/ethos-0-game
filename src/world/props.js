// Street prop factories used by city.js (imported as P.*). Every prop is a grounded, physical object
// built procedurally at real-world size: base at local y = 0, metres, shared materials from M.
// Sub-meshes are merged per material (kit()) to keep draw calls low; the city's static batcher then
// merges props placed in its static root even further.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M } from '../core/materials.js';
import { TEX, worldUV, makeSignTexture } from '../core/textures.js';
import { mulberry32 } from '../core/util.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const rbox = (w, h, d, r = 0.02, x = 0, y = 0, z = 0, s = 2) =>
  new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)).translate(x, y, z);
const cyl = (r0, r1, h, seg = 16, x = 0, y = 0, z = 0, open = false) => new THREE.CylinderGeometry(r1, r0, h, seg, 1, open).translate(x, y, z);
const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

function norm(g) {
  const x = g.index ? g.toNonIndexed() : g;
  for (const n of Object.keys(x.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') x.deleteAttribute(n);
  if (!x.attributes.normal) x.computeVertexNormals();
  if (!x.attributes.uv) x.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2));
  x.morphAttributes = {};
  x.clearGroups();
  return x;
}
const merge = (geos) => (geos.length === 1 ? norm(geos[0]) : mergeGeometries(geos.map(norm), false));

/** Collect geometries per material, then emit one mesh per material. */
function kit() {
  const map = new Map();
  return {
    p(mat, ...geos) {
      if (!map.has(mat)) map.set(mat, []);
      map.get(mat).push(...geos);
    },
    build(group, { cast = true, receive = true, tile = 2.5, noBatch = false, castSmall = null } = {}) {
      const meshes = [];
      for (const [mat, geos] of map) {
        const g = merge(geos);
        if (!g) continue;
        if (mat.map && mat.map.wrapS === THREE.RepeatWrapping) worldUV(g, tile);
        const m = new THREE.Mesh(g, mat);
        m.castShadow = cast && !mat.transparent && !(castSmall && castSmall.has(mat));
        m.receiveShadow = receive;
        if (noBatch) m.userData.noBatch = true;
        group.add(m);
        meshes.push(m);
      }
      return meshes;
    },
  };
}

// ---------------------------------------------------------------------------
// Cached local materials
// ---------------------------------------------------------------------------
const C = {};
function mats() {
  if (C.ready) return C;
  C.ready = true;
  C.bark = new THREE.MeshStandardMaterial({ color: 0x2a231f, roughness: 0.92 });
  C.dumpGreen = new THREE.MeshStandardMaterial({ color: 0x2f4a36, roughness: 0.6, metalness: 0.45 });
  C.dumpGrey = new THREE.MeshStandardMaterial({ color: 0x5c6166, roughness: 0.62, metalness: 0.45 });
  C.trashBag = new THREE.MeshStandardMaterial({ color: 0x121315, roughness: 0.35, metalness: 0.0 });
  C.crateBlue = new THREE.MeshStandardMaterial({ color: 0x2a4f7a, roughness: 0.6 });
  C.crateRed = new THREE.MeshStandardMaterial({ color: 0x8a2b24, roughness: 0.6 });
  C.bottle = new THREE.MeshStandardMaterial({ color: 0x1d3a22, roughness: 0.1, metalness: 0.2 });
  C.ceramic = new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.35 });
  C.tea = new THREE.MeshStandardMaterial({ color: 0x3a1d0c, roughness: 0.08 });
  C.paper = new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.9 });
  C.bread = new THREE.MeshStandardMaterial({ color: 0xc89a5e, roughness: 0.85 });
  C.tarp = new THREE.MeshStandardMaterial({ color: 0x4c5530, roughness: 0.95 });
  C.rope = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.95 });
  C.panelSkin = new THREE.MeshStandardMaterial({ color: 0xd8dcdf, roughness: 0.55, metalness: 0.2 });
  C.panelCore = new THREE.MeshStandardMaterial({ color: 0xc9b27a, roughness: 0.95 });
  C.enamel = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.3 });
  C.copper = new THREE.MeshStandardMaterial({ color: 0xb87333, roughness: 0.35, metalness: 1.0 });
  C.valveBody = new THREE.MeshStandardMaterial({ color: 0x575d64, roughness: 0.55, metalness: 0.7 });
  C.plugOrange = new THREE.MeshStandardMaterial({ color: 0xd88a1e, roughness: 0.5 });
  C.char = new THREE.MeshStandardMaterial({ color: 0x17120e, roughness: 1.0 });
  C.lensOff = new THREE.MeshStandardMaterial({ color: 0x3a3a36, roughness: 0.3 });
  C.headlight = new THREE.MeshStandardMaterial({ color: 0xcfd3d6, roughness: 0.15, metalness: 0.3 });
  C.taillight = new THREE.MeshStandardMaterial({ color: 0x5a0c0c, roughness: 0.25 });
  C.plate = new THREE.MeshStandardMaterial({ color: 0xe6e8ea, roughness: 0.5 });
  C.signBoards = [0x5a4a3a, 0x3b4a52, 0x6a5a3a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  C.ventGlow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff7a2e, emissiveIntensity: 0.9 });
  C.insulator = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.3 });
  // Dark wet melt ring (soft radial alpha) for under vents and fire barrels
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.95)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  C.wet = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.3, metalness: 0.0, envMapIntensity: 0.5, alphaMap: t, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  C.paint = new Map();
  C.signs = new Map();
  return C;
}
function wetDecal(r, y = 0.022) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2).translate(0, y, 0), mats().wet);
  m.receiveShadow = true;
  m.renderOrder = 1;
  m.userData.noBatch = true;
  return m;
}

// ===========================================================================
// Roadside & rooftop
// ===========================================================================
export function createJerseyBarrier() {
  const group = new THREE.Group();
  const K = kit();
  const s = new THREE.Shape();
  [[-0.3, 0], [0.3, 0], [0.3, 0.08], [0.2, 0.33], [0.08, 0.8], [-0.08, 0.8], [-0.2, 0.33], [-0.3, 0.08]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const body = new THREE.ExtrudeGeometry(s, { depth: 2.0, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 1 }).translate(0, 0, -1).rotateY(Math.PI / 2);
  K.p(M.concrete, body);
  K.p(M.snow, rbox(1.96, 0.05, 0.19, 0.02, 0, 0.83, 0));
  K.build(group);
  return { group };
}

export function createChimney() {
  const group = new THREE.Group();
  const K = kit();
  K.p(M.brick, box(0.6, 1.2, 0.6, 0, 0.6, 0));
  K.p(M.concreteDark, box(0.74, 0.08, 0.74, 0, 1.24, 0), cyl(0.09, 0.08, 0.28, 12, 0.12, 1.42, 0.1), cyl(0.09, 0.08, 0.22, 12, -0.14, 1.39, -0.1));
  K.p(M.snow, rbox(0.7, 0.06, 0.7, 0.025, 0, 1.31, 0));
  K.build(group);
  return { group };
}

export function createAntenna() {
  const group = new THREE.Group();
  const K = kit();
  const geos = [cyl(0.025, 0.02, 3.2, 8, 0, 1.6, 0), box(1.6, 0.025, 0.025, 0.2, 2.9, 0), box(1.1, 0.02, 0.02, 0.1, 2.3, 0)];
  for (let i = 0; i < 8; i++) geos.push(box(0.012, 0.012, 0.9 - i * 0.07, -0.55 + i * 0.2, 2.9, 0));
  for (let i = 0; i < 5; i++) geos.push(box(0.01, 0.01, 0.6 - i * 0.06, -0.35 + i * 0.2, 2.3, 0));
  geos.push(box(0.3, 0.04, 0.3, 0, 0.02, 0));
  K.p(M.steelDark, ...geos);
  K.build(group, { cast: false });
  return { group };
}

let balcSeed = 1;
export function createBalcony(width = 2.8) {
  const group = new THREE.Group();
  const rand = mulberry32(balcSeed++ * 977);
  const K = kit();
  const D = 1.2;
  K.p(M.concrete, box(width, 0.15, D, 0, 0.075, D / 2));
  const infill = rand() > 0.45 ? M.corrugated : M.concrete;
  K.p(infill, box(width - 0.12, 0.62, 0.05, 0, 0.47, D - 0.04));
  K.p(M.concrete, box(0.08, 0.62, D - 0.08, -width / 2 + 0.04, 0.47, D / 2 - 0.02), box(0.08, 0.62, D - 0.08, width / 2 - 0.04, 0.47, D / 2 - 0.02));
  const rail = [cyl(0.022, 0.022, width, 8).rotateZ(Math.PI / 2).translate(0, 1.02, D - 0.03)];
  for (let x = -width / 2 + 0.2; x < width / 2; x += 0.25) rail.push(box(0.016, 0.24, 0.016, x, 0.89, D - 0.03));
  [-1, 1].forEach((s) => rail.push(cyl(0.022, 0.022, D, 8).rotateX(Math.PI / 2).translate(s * (width / 2 - 0.04), 1.02, D / 2)));
  K.p(M.steelDark, ...rail);
  K.p(M.snow, rbox(width - 0.1, 0.04, 0.09, 0.018, 0, 1.055, D - 0.03), rbox(width - 0.3, 0.06, 0.45, 0.025, 0, 0.18, D - 0.3), rbox(width + 0.02, 0.035, D, 0.015, 0, -0.01, D / 2));
  if (rand() > 0.55) K.p(M.woodPallet, rbox(0.5, 0.4, 0.4, 0.02, -width / 2 + 0.5, 0.35, 0.4));
  if (rand() > 0.6) K.p(M.cardboard, rbox(0.4, 0.35, 0.35, 0.02, width / 2 - 0.45, 0.33, 0.35));
  K.build(group);
  return { group };
}

let shopSeed = 1;
export function createShopfront(w = 4.4, h = 3.0) {
  const group = new THREE.Group();
  const rand = mulberry32(shopSeed++ * 331);
  const c = mats();
  const K = kit();
  const sh = h - 0.9;
  K.p(M.concreteDark, box(0.24, h, 0.2, -w / 2 + 0.12, h / 2, 0.1), box(0.24, h, 0.2, w / 2 - 0.12, h / 2, 0.1), box(w, h - sh - 0.3, 0.16, 0, (sh + 0.3 + h) / 2, 0.08), box(w - 0.48, 0.12, 0.16, 0, 0.06, 0.08));
  K.p(M.shutter, box(w - 0.48, sh - 0.12, 0.04, 0, 0.12 + (sh - 0.12) / 2, 0.06));
  K.p(M.steelDark, rbox(w - 0.42, 0.3, 0.3, 0.04, 0, sh + 0.15, 0.14), box(w - 0.5, 0.05, 0.05, 0, 0.15, 0.09), box(0.12, 0.05, 0.04, 0.3, 0.16, 0.12));
  K.p(M.brushedSteel, box(0.05, 0.07, 0.03, 0.3, 0.1, 0.13));
  K.p(c.signBoards[Math.floor(rand() * 3)], box(w - 0.7, 0.42, 0.04, 0, h - 0.3, 0.18));
  K.p(M.snow, rbox(w - 0.42, 0.04, 0.3, 0.015, 0, sh + 0.32, 0.14));
  K.build(group);
  return { group };
}

export function createSignPost(text = 'СТОЧНА ГАРА') {
  const group = new THREE.Group();
  const c = mats();
  let mat = c.signs.get(text);
  if (!mat) { mat = new THREE.MeshStandardMaterial({ map: makeSignTexture(text), roughness: 0.45, metalness: 0.1 }); c.signs.set(text, mat); }
  const K = kit();
  K.p(M.steelDark, cyl(0.045, 0.04, 2.95, 10, 0, 1.475, 0), box(0.06, 0.04, 0.06, 0, 2.97, 0), box(0.06, 0.04, 0.05, 0.03, 2.75, 0), box(0.06, 0.04, 0.05, 0.03, 2.45, 0));
  K.p(mat, new THREE.PlaneGeometry(1.1, 0.28).translate(0.6, 2.6, 0.016), new THREE.PlaneGeometry(1.1, 0.28).rotateY(Math.PI).translate(0.6, 2.6, -0.016));
  K.p(M.steelDark, box(1.12, 0.3, 0.028, 0.6, 2.6, 0));
  K.p(M.snow, rbox(1.12, 0.035, 0.06, 0.015, 0.6, 2.76, 0));
  K.build(group, { cast: true });
  return { group };
}

export function createSnowDrift(seed = 1, w = 3, h = 1.4) {
  const group = new THREE.Group();
  const rand = mulberry32(seed * 613 + 11);
  const depth = 0.7 + h * 0.75;
  const z0 = -0.7;
  const g = new THREE.PlaneGeometry(w, depth - z0, 26, 12).rotateX(-Math.PI / 2).translate(0, 0, (depth + z0) / 2);
  const p = g.attributes.position;
  const hm = h * (0.32 + rand() * 0.18);
  const ph = [rand() * 6, rand() * 6, rand() * 6];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const u = (x + w / 2) / w, t = (z - z0) / (depth - z0);
    const along = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.55);
    const across = Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, t)), 0.62));
    const n = 1 + 0.16 * Math.sin(x * 2.1 + ph[0]) + 0.1 * Math.sin(x * 5.3 + z * 3.1 + ph[1]) + 0.06 * Math.sin(z * 7 + ph[2]);
    p.setY(i, Math.max(0, hm * along * across * n) - 0.01);
  }
  g.computeVertexNormals();
  worldUV(g);
  const m = new THREE.Mesh(g, M.snow);
  m.receiveShadow = true;
  m.castShadow = false;
  group.add(m);
  return { group };
}

// ===========================================================================
// Street furniture
// ===========================================================================
export function createStreetLamp({ lit = true } = {}) {
  const group = new THREE.Group();
  const K = kit();
  const arm = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(0, 7.55, 0), V(0, 8.25, 0.25), V(0, 8.08, 1.55)), 12, 0.045, 6, false);
  K.p(M.steelDark, cyl(0.13, 0.07, 7.9, 14, 0, 3.95, 0), cyl(0.2, 0.2, 0.7, 14, 0, 0.35, 0), cyl(0.15, 0.15, 0.08, 14, 0, 0.74, 0), arm, rbox(0.34, 0.15, 0.66, 0.05, 0, 8.06, 1.72));
  K.p(lit ? M.sodium : mats().lensOff, box(0.24, 0.03, 0.48, 0, 7.975, 1.74));
  K.p(M.snow, rbox(0.3, 0.045, 0.6, 0.018, 0, 8.15, 1.72));
  K.build(group);
  const lampLocal = V(0, 7.9, 1.74);
  if (lit) {
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.lampGlow, color: 0xffb066, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75 }));
    glow.position.copy(lampLocal).y -= 0.05;
    glow.scale.setScalar(1.8);
    glow.userData.noBatch = true;
    group.add(glow);
  }
  return { group, lampLocal };
}

export function createTrolleyPole() {
  const group = new THREE.Group();
  const K = kit();
  K.p(M.steelDark, cyl(0.16, 0.1, 7.2, 12, 0, 3.6, 0), cyl(0.22, 0.22, 0.4, 12, 0, 0.2, 0), box(0.06, 0.06, 0.85, 0, 6.6, 0.42), box(0.04, 0.5, 0.04, 0, 6.85, 0.3).rotateX(0));
  K.p(mats().insulator, cyl(0.035, 0.035, 0.12, 8, 0, 6.6, 0.82).rotateX(0));
  K.build(group);
  return { group, wireLocal: V(0, 6.6, 0.85) };
}

function paintMat(color) {
  const c = mats();
  let m = c.paint.get(color);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.55, envMapIntensity: 1.1 }); c.paint.set(color, m); }
  return m;
}

export function createParkedCar(type = 'sedan', color = 0x3b444f) {
  const group = new THREE.Group();
  const c = mats();
  const paint = paintMat(color);
  const K = kit();
  const van = type === 'van';
  const L = van ? 4.9 : 4.4, Wd = van ? 1.95 : 1.75;
  const wr = van ? 0.33 : 0.31;
  const wheels = [], rims = [];
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
    const x = sx * L * (van ? 0.33 : 0.31), z = sz * (Wd / 2 - 0.12);
    wheels.push(cyl(wr, wr, 0.21, 18, 0, 0, 0).rotateX(Math.PI / 2).translate(x, wr, z));
    rims.push(cyl(wr * 0.6, wr * 0.6, 0.215, 12, 0, 0, 0).rotateX(Math.PI / 2).translate(x, wr, z));
  });
  K.p(M.rubber, ...wheels);
  K.p(M.steel, ...rims);
  if (!van) {
    K.p(paint, rbox(L, 0.6, Wd, 0.16, 0, 0.6, 0, 3), rbox(L * 0.47, 0.5, Wd * 0.84, 0.12, -L * 0.04, 1.12, 0, 3), box(0.08, 0.37, Wd * 0.855, -L * 0.04, 1.11, 0));
    K.p(M.darkGlass, rbox(L * 0.49, 0.34, Wd * 0.85, 0.08, -L * 0.04, 1.11, 0));
    K.p(M.snow, rbox(L * 0.42, 0.1, Wd * 0.78, 0.045, -L * 0.04, 1.41, 0), rbox(L * 0.24, 0.08, Wd * 0.88, 0.035, L * 0.36, 0.92, 0), rbox(L * 0.2, 0.08, Wd * 0.86, 0.035, -L * 0.39, 0.92, 0));
  } else {
    K.p(paint, rbox(L * 0.76, 1.58, Wd, 0.14, -L * 0.12, 1.1, 0, 3), rbox(L * 0.26, 0.72, Wd * 0.98, 0.14, L * 0.36, 0.67, 0, 3));
    K.p(M.darkGlass, box(0.04, 0.62, Wd * 0.84, L * 0.26, 1.44, 0).rotateZ(0), box(L * 0.14, 0.5, Wd + 0.01, L * 0.18, 1.46, 0));
    K.p(M.snow, rbox(L * 0.74, 0.12, Wd * 0.94, 0.05, -L * 0.12, 1.95, 0), rbox(L * 0.24, 0.07, Wd * 0.9, 0.03, L * 0.36, 1.06, 0));
  }
  const bh = van ? 0.4 : 0.45;
  K.p(M.blackPlastic, rbox(0.14, 0.2, Wd * 0.96, 0.05, L / 2 - 0.02, bh, 0), rbox(0.14, 0.2, Wd * 0.96, 0.05, -L / 2 + 0.02, bh, 0),
    box(0.1, 0.06, 0.16, L * (van ? 0.24 : 0.18), van ? 1.35 : 0.98, Wd / 2 + 0.06), box(0.1, 0.06, 0.16, L * (van ? 0.24 : 0.18), van ? 1.35 : 0.98, -Wd / 2 - 0.06));
  K.p(c.headlight, box(0.04, 0.1, 0.3, L / 2 + 0.005, 0.72, Wd / 2 - 0.28), box(0.04, 0.1, 0.3, L / 2 + 0.005, 0.72, -Wd / 2 + 0.28));
  K.p(c.taillight, box(0.04, 0.12, 0.26, -L / 2 - 0.005, 0.76, Wd / 2 - 0.24), box(0.04, 0.12, 0.26, -L / 2 - 0.005, 0.76, -Wd / 2 + 0.24));
  K.p(c.plate, box(0.02, 0.11, 0.52, L / 2 + 0.06, bh, 0), box(0.02, 0.11, 0.52, -L / 2 - 0.06, bh, 0));
  K.build(group);
  return { group };
}

export function createWinterTree(seed = 1, scale = 1) {
  const group = new THREE.Group();
  const c = mats();
  const rand = mulberry32(seed * 131 + 7);
  const geos = [];
  const up = V(0, 1, 0);
  const q = new THREE.Quaternion();
  const seg = (a, b, r0, r1, radial) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, true).translate(0, len / 2, 0);
    g.applyQuaternion(q.setFromUnitVectors(up, d.normalize()));
    geos.push(g.translate(a.x, a.y, a.z));
  };
  const branch = (p, dir, len, r, depth) => {
    const radial = depth === 0 ? 9 : depth <= 2 ? 6 : 4;
    const mid = p.clone().addScaledVector(dir, len * 0.5);
    const dir2 = dir.clone().add(V((rand() - 0.5) * 0.35, 0.04, (rand() - 0.5) * 0.35)).normalize();
    const end = mid.clone().addScaledVector(dir2, len * 0.5);
    const rm = r * 0.86, re = r * 0.7;
    seg(p, mid, r, rm, radial);
    seg(mid, end, rm, re, radial);
    if (depth >= 4) return;
    const n = depth === 0 ? 3 : rand() > 0.45 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU + rand() * 1.3;
      const tilt = depth === 0 ? 0.42 + rand() * 0.3 : 0.32 + rand() * 0.45;
      const perp = V(Math.cos(ang), 0, Math.sin(ang));
      const nd = dir2.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(perp, Math.sin(tilt)).add(V(0, 0.12, 0)).normalize();
      const start = i === 0 || depth === 0 ? end : mid.clone().lerp(end, 0.3 + rand() * 0.6);
      branch(start, nd, len * (0.6 + rand() * 0.18), Math.max(0.006, re * (0.72 + rand() * 0.14)), depth + 1);
    }
  };
  branch(V(0, 0, 0), V((rand() - 0.5) * 0.06, 1, (rand() - 0.5) * 0.06).normalize(), 3.1 * scale, 0.19 * scale, 0);
  const K = kit();
  K.p(c.bark, ...geos);
  K.p(M.snow, new THREE.SphereGeometry(0.62, 14, 5, 0, TAU, 0, Math.PI / 2).scale(1, 0.22, 1));
  K.p(M.steelDark, box(1.3, 0.03, 0.06, 0, 0.015, 0.62), box(1.3, 0.03, 0.06, 0, 0.015, -0.62), box(0.06, 0.03, 1.3, 0.62, 0.015, 0), box(0.06, 0.03, 1.3, -0.62, 0.015, 0));
  K.build(group);
  return { group };
}

export function createHostileBench() {
  const group = new THREE.Group();
  const K = kit();
  const frame = [];
  [-0.8, 0.8].forEach((x) => {
    frame.push(box(0.06, 0.42, 0.06, x, 0.21, 0.2), box(0.06, 0.42, 0.06, x, 0.21, -0.2), box(0.06, 0.06, 0.5, x, 0.4, 0), box(0.06, 0.55, 0.06, x, 0.68, -0.27).rotateX(0));
  });
  [-0.32, 0.32].forEach((x) => {
    frame.push(box(0.05, 0.2, 0.06, x, 0.56, 0.16), box(0.05, 0.05, 0.42, x, 0.66, -0.02), box(0.05, 0.2, 0.06, x, 0.56, -0.2));
  });
  K.p(M.steelDark, ...frame);
  const slats = [];
  for (let i = 0; i < 4; i++) slats.push(rbox(1.9, 0.04, 0.1, 0.012, 0, 0.45, -0.18 + i * 0.12));
  for (let i = 0; i < 3; i++) slats.push(rbox(1.9, 0.1, 0.035, 0.012, 0, 0.62 + i * 0.13, -0.29 - i * 0.015));
  K.p(M.woodPallet, ...slats);
  K.p(M.snow, rbox(0.55, 0.035, 0.42, 0.015, -0.62, 0.485, 0), rbox(0.55, 0.035, 0.42, 0.015, 0.62, 0.485, 0), rbox(0.56, 0.03, 0.4, 0.012, 0, 0.485, 0));
  K.build(group);
  return { group };
}

export function createPalletGeos(K, x = 0, y = 0, z = 0) {
  const g = [];
  for (let i = 0; i < 5; i++) g.push(box(1.2, 0.022, 0.1, x, y + 0.133, z - 0.35 + i * 0.175));
  [-0.55, 0, 0.55].forEach((bx) => [-0.35, 0, 0.35].forEach((bz) => g.push(box(0.145, 0.078, 0.1, x + bx, y + 0.083, z + bz))));
  [-0.35, 0, 0.35].forEach((bz) => g.push(box(1.2, 0.022, 0.1, x, y + 0.011, z + bz)));
  [-0.55, 0, 0.55].forEach((bx) => g.push(box(0.145, 0.022, 0.8, x + bx, y + 0.111, z)));
  K.p(M.woodPallet, ...g);
}

export function createPallet() {
  const group = new THREE.Group();
  const K = kit();
  createPalletGeos(K);
  K.p(M.snow, rbox(0.9, 0.025, 0.5, 0.01, 0.1, 0.156, 0.05));
  K.build(group);
  return { group };
}

export function createClutter(seed = 1) {
  const group = new THREE.Group();
  const c = mats();
  const rand = mulberry32(seed * 7717 + 3);
  const K = kit();
  const at = () => [(rand() - 0.5) * 2.4, (rand() - 0.5) * 2.0];
  for (let i = 0; i < 2 + Math.floor(rand() * 2); i++) { const [x, z] = at(); K.p(M.cardboard, box(0.7, 0.012, 0.5, 0, 0.008, 0).rotateY(rand() * 3).translate(x, i * 0.012, z)); }
  if (rand() > 0.3) { const [x, z] = at(); const s = 0.35 + rand() * 0.15; K.p(M.cardboard, rbox(s, s * 0.8, s, 0.02, 0, s * 0.4, 0).rotateY(rand() * 3).rotateZ(0.06).translate(x, 0, z)); }
  if (rand() > 0.4) {
    const [x, z] = at();
    const r = rand() * 3, mat = rand() > 0.5 ? c.crateBlue : c.crateRed;
    const cr = [box(0.4, 0.03, 0.3, 0, 0.015, 0), box(0.4, 0.26, 0.02, 0, 0.14, 0.14), box(0.4, 0.26, 0.02, 0, 0.14, -0.14), box(0.02, 0.26, 0.3, 0.19, 0.14, 0), box(0.02, 0.26, 0.3, -0.19, 0.14, 0)];
    K.p(mat, ...cr.map((g) => g.rotateY(r).translate(x, 0, z)));
  }
  if (rand() > 0.3) { const [x, z] = at(); K.p(c.trashBag, new THREE.SphereGeometry(0.28, 12, 9).scale(1, 0.75, 0.9).translate(x, 0.2, z), new THREE.ConeGeometry(0.05, 0.12, 6).translate(x, 0.44, z)); }
  for (let i = 0; i < Math.floor(rand() * 3); i++) { const [x, z] = at(); K.p(c.bottle, lathe([[0, 0], [0.035, 0], [0.036, 0.18], [0.014, 0.24], [0.013, 0.29], [0, 0.29]], 10).rotateZ(Math.PI / 2).rotateY(rand() * 3).translate(x, 0.036, z)); }
  if (rand() > 0.6) { const [x, z] = at(); K.p(M.rubber, new THREE.TorusGeometry(0.28, 0.1, 10, 20).rotateX(Math.PI / 2).translate(x, 0.1, z)); }
  for (let i = 0; i < 2; i++) { const [x, z] = at(); K.p(M.snow, new THREE.SphereGeometry(0.3 + rand() * 0.3, 10, 5, 0, TAU, 0, Math.PI / 2).scale(1, 0.3, 0.8).translate(x, -0.01, z)); }
  K.build(group);
  return { group };
}

// ===========================================================================
// Heat sources
// ===========================================================================
export function createVentGrate() {
  const group = new THREE.Group();
  const c = mats();
  const K = kit();
  K.p(M.concrete, box(1.9, 0.08, 0.15, 0, 0.04, 0.575), box(1.9, 0.08, 0.15, 0, 0.04, -0.575), box(0.15, 0.08, 1.0, 0.875, 0.04, 0), box(0.15, 0.08, 1.0, -0.875, 0.04, 0));
  const bars = [];
  for (let i = 0; i < 15; i++) bars.push(box(0.025, 0.04, 1.0, -0.7 + i * 0.1, 0.055, 0));
  for (let i = 0; i < 4; i++) bars.push(box(1.6, 0.03, 0.025, 0, 0.045, -0.36 + i * 0.24));
  K.p(M.steelDark, ...bars);
  K.p(c.ventGlow, new THREE.PlaneGeometry(1.6, 1.0).rotateX(-Math.PI / 2).translate(0, 0.012, 0));
  K.build(group, { cast: false });
  group.add(wetDecal(2.3));
  return { group, steamLocal: V(0, 0.1, 0) };
}

let barrelSeed = 1;
export function createOilBarrel({ lit = true } = {}) {
  const group = new THREE.Group();
  const c = mats();
  const seed = barrelSeed++ * 1.37;
  const emberMat = new THREE.MeshStandardMaterial({ color: 0x1a0a04, emissive: 0xff5a14, emissiveIntensity: 0, roughness: 0.9 });
  const holeMat = new THREE.MeshStandardMaterial({ color: 0x050302, emissive: 0xff6a1e, emissiveIntensity: 0, roughness: 0.9 });
  const K = kit();
  const drum = lathe([
    [0, 0], [0.28, 0], [0.29, 0.02], [0.29, 0.28], [0.302, 0.29], [0.302, 0.31], [0.29, 0.32], [0.29, 0.56], [0.302, 0.57], [0.302, 0.59],
    [0.29, 0.6], [0.29, 0.86], [0.296, 0.875], [0.284, 0.885], [0.276, 0.87], [0.276, 0.55],
  ], 30);
  K.p(M.rust, drum);
  const holes = [];
  const rand = mulberry32(Math.floor(seed * 1000));
  for (let i = 0; i < 14; i++) {
    const a = rand() * TAU, y = 0.12 + rand() * 0.4;
    holes.push(new THREE.CircleGeometry(0.022 + rand() * 0.018, 10).translate(0, 0, 0.293).rotateY(a).translate(0, y, 0));
  }
  K.p(holeMat, ...holes);
  const coals = [new THREE.CircleGeometry(0.272, 22).rotateX(-Math.PI / 2).translate(0, 0.78, 0)];
  for (let i = 0; i < 9; i++) coals.push(new THREE.DodecahedronGeometry(0.04 + rand() * 0.03, 0).translate((rand() - 0.5) * 0.36, 0.8, (rand() - 0.5) * 0.36));
  K.p(emberMat, ...coals);
  const sticks = [];
  for (let i = 0; i < 4; i++) sticks.push(cyl(0.025, 0.02, 0.5, 6, 0, 0.25, 0).rotateZ(0.5 + rand() * 0.4).rotateY(rand() * TAU).translate((rand() - 0.5) * 0.2, 0.74, (rand() - 0.5) * 0.2));
  K.p(c.char, ...sticks);
  K.build(group, { noBatch: true });
  const snowCap = new THREE.Mesh(new THREE.CircleGeometry(0.27, 22).rotateX(-Math.PI / 2).translate(0, 0.83, 0), M.snow);
  snowCap.userData.noBatch = true;
  group.add(snowCap);
  const decal = wetDecal(1.4);
  group.add(decal);
  const light = { intensity: 0 };
  const api = {
    group, light, fireLocal: V(0, 0.86, 0),
    setLit(on) {
      api.lit = on;
      snowCap.visible = !on;
      decal.visible = on;
      light.intensity = on ? 1 : 0;
      emberMat.emissiveIntensity = on ? 1.6 : 0;
      holeMat.emissiveIntensity = on ? 2.2 : 0;
    },
    update(dt, t) {
      if (!api.lit) return;
      const f = 1.12 + 0.22 * Math.sin(t * 11 + seed) * Math.sin(t * 3.1 + seed * 2) + 0.12 * Math.sin(t * 23.7 + seed * 3);
      light.intensity = Math.min(1.5, Math.max(0.8, f));
      emberMat.emissiveIntensity = 1.5 * f;
      holeMat.emissiveIntensity = 2.1 * f;
    },
  };
  api.setLit(lit);
  return api;
}

// ===========================================================================
// Scavenging
// ===========================================================================
let dumpSeed = 1;
export function createDumpster() {
  const group = new THREE.Group();
  const c = mats();
  const rand = mulberry32(dumpSeed++ * 4243);
  const body = rand() > 0.4 ? c.dumpGreen : c.dumpGrey;
  const K = kit();
  K.p(body, rbox(1.4, 1.0, 1.1, 0.05, 0, 0.75, 0), rbox(1.46, 0.08, 1.16, 0.03, 0, 1.22, 0), cyl(0.04, 0.04, 0.12, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.76, 0.95, 0), cyl(0.04, 0.04, 0.12, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(-0.76, 0.95, 0));
  const lid = (x, open) => {
    const g = rbox(0.69, 0.05, 1.16, 0.02, 0, 0, 0.58).rotateX(-open).translate(x, 1.28, -0.58);
    const s = rbox(0.62, 0.05, 1.04, 0.02, 0, 0.05, 0.58).rotateX(-open).translate(x, 1.28, -0.58);
    return [g, s];
  };
  const a = lid(-0.35, 0), b = lid(0.35, 0.18 + rand() * 0.2);
  K.p(M.blackPlastic, a[0], b[0]);
  K.p(M.snow, a[1], b[1]);
  const wh = [];
  [[0.6, 0.45], [0.6, -0.45], [-0.6, 0.45], [-0.6, -0.45]].forEach(([x, z]) => { wh.push(cyl(0.09, 0.09, 0.06, 12, 0, 0, 0).rotateX(Math.PI / 2).translate(x, 0.09, z), box(0.06, 0.1, 0.1, x, 0.2, z)); });
  K.p(M.rubber, ...wh);
  K.p(c.trashBag, new THREE.SphereGeometry(0.25, 12, 8).scale(1, 0.7, 1).translate(0.35, 1.25, 0.25), new THREE.SphereGeometry(0.28, 12, 8).scale(1, 0.75, 0.9).translate(-0.85, 0.2, 0.35));
  K.build(group);
  return { group };
}

export function createAlleyCrates(seed = 1) {
  const group = new THREE.Group();
  const c = mats();
  const rand = mulberry32(seed * 911);
  const K = kit();
  const crate = (x, y, z, r, w = 0.5, h = 0.4, d = 0.4) => {
    const g = [rbox(w, h, d, 0.015, 0, h / 2, 0)];
    for (let i = 0; i < 3; i++) g.push(box(w + 0.01, 0.025, d + 0.01, 0, 0.06 + i * (h - 0.12) / 2, 0));
    K.p(M.woodPallet, ...g.map((q) => q.rotateY(r).translate(x, y, z)));
    K.p(M.snow, rbox(w - 0.04, 0.03, d - 0.04, 0.01, 0, h + 0.012, 0).rotateY(r).translate(x, y, z));
  };
  crate(0, 0, 0, rand() * 0.4);
  crate(0.55, 0, 0.1, rand() * 0.6);
  if (rand() > 0.3) crate(0.1, 0.4, 0.02, rand() * 0.5 - 0.25);
  const r = rand() * 3;
  K.p(rand() > 0.5 ? c.crateBlue : c.crateRed, ...[box(0.4, 0.03, 0.3, 0, 0.015, 0), box(0.4, 0.28, 0.02, 0, 0.15, 0.14), box(0.4, 0.28, 0.02, 0, 0.15, -0.14), box(0.02, 0.28, 0.3, 0.19, 0.15, 0), box(0.02, 0.28, 0.3, -0.19, 0.15, 0)].map((g) => g.rotateY(r).translate(-0.5, 0, 0.3)));
  K.p(M.cardboard, box(0.7, 0.012, 0.5, 0, 0.006, 0).rotateY(rand() * 3).translate(-0.3, 0, -0.45));
  K.build(group);
  return { group };
}

export function createThermosSet() {
  const group = new THREE.Group();
  const c = mats();
  const K = kit();
  const g = [rbox(0.6, 0.45, 0.45, 0.015, 0, 0.225, 0)];
  for (let i = 0; i < 2; i++) g.push(box(0.61, 0.03, 0.46, 0, 0.12 + i * 0.2, 0));
  K.p(M.woodPallet, ...g);
  K.p(M.snow, rbox(0.12, 0.02, 0.4, 0.008, -0.23, 0.46, 0));
  K.build(group);

  const consumable = new THREE.Group();
  const CK = kit();
  const T0 = 0.45;
  CK.p(M.brushedSteel, lathe([[0, 0], [0.042, 0], [0.046, 0.008], [0.046, 0.25], [0.04, 0.27], [0.03, 0.285], [0.03, 0.295], [0, 0.295]], 28).translate(0.08, T0, -0.04));
  CK.p(M.blackPlastic,
    lathe([[0, 0.29], [0.049, 0.29], [0.05, 0.36], [0.045, 0.372], [0, 0.372]], 24).translate(0.08, T0, -0.04),
    new THREE.TorusGeometry(0.05, 0.009, 6, 14, Math.PI).rotateZ(-Math.PI / 2).translate(0.128, T0 + 0.14, -0.04),
    lathe([[0, 0.008], [0.047, 0.008], [0.047, 0.03], [0, 0.03]], 24).translate(0.08, T0 - 0.008, -0.04));
  CK.p(c.ceramic, lathe([[0, 0], [0.036, 0], [0.04, 0.01], [0.042, 0.095], [0.037, 0.095], [0.035, 0.012], [0, 0.012]], 22).translate(-0.06, T0, 0.06),
    new THREE.TorusGeometry(0.026, 0.007, 6, 12, Math.PI).rotateZ(-Math.PI / 2).translate(-0.018, T0 + 0.05, 0.06));
  CK.p(c.tea, new THREE.CircleGeometry(0.036, 18).rotateX(-Math.PI / 2).translate(-0.06, T0 + 0.078, 0.06));
  CK.p(c.paper, rbox(0.16, 0.05, 0.1, 0.012, 0, 0, 0).rotateY(0.4).translate(-0.17, T0 + 0.025, -0.08));
  CK.p(c.bread, rbox(0.07, 0.04, 0.09, 0.012, 0, 0, 0).rotateY(0.4).translate(-0.23, T0 + 0.045, -0.06));
  CK.build(consumable, { cast: false, noBatch: true });
  group.add(consumable);
  return { group, consumable, steamLocal: V(-0.06, T0 + 0.11, 0.06) };
}

// ===========================================================================
// Mission parts
// ===========================================================================
export function createAluBeamsPallet() {
  const group = new THREE.Group();
  const K = kit();
  createPalletGeos(K);
  const beams = [], grooves = [];
  for (let row = 0; row < 2; row++) {
    const n = row === 0 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * 0.045, y = 0.144 + 0.02 + row * 0.042;
      beams.push(box(2.2, 0.04, 0.04, 0, y, z));
      grooves.push(box(2.2, 0.004, 0.01, 0, y + 0.02, z), box(2.2, 0.01, 0.004, 0, y, z + 0.0205));
    }
  }
  K.p(M.aluminium, ...beams);
  K.p(M.steelDark, ...grooves);
  K.p(M.blackPlastic, box(0.035, 0.1, 0.205, 0.6, 0.204, 0), box(0.035, 0.1, 0.205, -0.6, 0.204, 0), box(0.035, 0.012, 0.205, 0.6, 0.26, 0), box(0.035, 0.012, 0.205, -0.6, 0.26, 0));
  K.p(M.snow, rbox(1.4, 0.015, 0.12, 0.006, -0.2, 0.256, 0));
  K.build(group, { noBatch: true });
  return { group };
}

function caster(K, x, y, z, r = 0) {
  const p = [box(0.1, 0.012, 0.1, 0, 0.13, 0), cyl(0.02, 0.02, 0.02, 10, 0, 0.115, 0), box(0.008, 0.08, 0.05, 0.022, 0.075, 0), box(0.008, 0.08, 0.05, -0.022, 0.075, 0)];
  K.p(M.steel, ...p.map((g) => g.rotateY(r).translate(x, y, z)));
  K.p(M.rubber, cyl(0.05, 0.05, 0.034, 16, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, 0.05, 0).rotateY(r).translate(x, y, z));
}
export function createCasterCrate() {
  const group = new THREE.Group();
  const K = kit();
  K.p(M.woodPallet, box(0.62, 0.03, 0.5, 0, 0.015, 0), box(0.62, 0.2, 0.025, 0, 0.11, 0.24), box(0.62, 0.2, 0.025, 0, 0.11, -0.24), box(0.025, 0.2, 0.5, 0.3, 0.11, 0), box(0.025, 0.2, 0.5, -0.3, 0.11, 0));
  caster(K, -0.13, 0.03, -0.1, 0.3);
  caster(K, 0.13, 0.03, 0.1, 1.2);
  caster(K, 0.14, 0.03, -0.11, 0.1);
  caster(K, 0.5, 0.0, 0.25, 2.1);
  K.p(M.cardboard, box(0.45, 0.01, 0.35, -0.6, 0.005, -0.1).rotateY(0.3));
  K.build(group, { noBatch: true });
  return { group };
}

export function createRolledTarp() {
  const group = new THREE.Group();
  const c = mats();
  const K = kit();
  K.p(c.tarp, cyl(0.15, 0.15, 1.6, 22, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, 0.15, 0), box(0.5, 0.012, 0.3, -1.0, 0.006, 0.1).rotateY(0.1));
  const rings = [];
  [-0.802, 0.802].forEach((x) => [0.04, 0.08, 0.12].forEach((r) => rings.push(new THREE.TorusGeometry(r, 0.006, 4, 20).rotateY(Math.PI / 2).translate(x, 0.15, 0))));
  K.p(M.blackPlastic, ...rings);
  K.p(c.rope, new THREE.TorusGeometry(0.154, 0.01, 6, 22).rotateY(Math.PI / 2).translate(0.45, 0.15, 0), new THREE.TorusGeometry(0.154, 0.01, 6, 22).rotateY(Math.PI / 2).translate(-0.45, 0.15, 0));
  K.p(M.snow, rbox(1.4, 0.02, 0.1, 0.008, 0, 0.3, 0));
  K.build(group, { noBatch: true });
  return { group };
}

export function createWallPanels() {
  const group = new THREE.Group();
  const c = mats();
  const K = kit();
  K.p(M.concreteDark, box(0.15, 0.1, 1.0, 0.7, 0.05, 0), box(0.15, 0.1, 1.0, -0.7, 0.05, 0));
  const skins = [], cores = [];
  for (let i = 0; i < 5; i++) {
    const y = 0.1 + i * 0.062, r = (i % 2 ? 1 : -1) * 0.02 * i, dx = (i % 3 - 1) * 0.02;
    skins.push(box(2.0, 0.008, 1.0, 0, 0.004, 0).rotateY(r).translate(dx, y, 0), box(2.0, 0.008, 1.0, 0, 0.056, 0).rotateY(r).translate(dx, y, 0));
    cores.push(box(1.99, 0.045, 0.99, 0, 0.03, 0).rotateY(r).translate(dx, y, 0));
  }
  K.p(c.panelSkin, ...skins);
  K.p(c.panelCore, ...cores);
  K.p(M.snow, rbox(1.6, 0.03, 0.7, 0.012, 0.1, 0.43, 0));
  K.build(group, { noBatch: true });
  return { group };
}

export function createHeaterKit() {
  const group = new THREE.Group();
  const c = mats();
  const K = kit();
  createPalletGeos(K);
  K.p(c.enamel, cyl(0.22, 0.22, 0.7, 26, -0.25, 0.144 + 0.39, 0), new THREE.SphereGeometry(0.22, 26, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.25, 1).translate(-0.25, 0.144 + 0.74, 0));
  K.p(M.blackPlastic, cyl(0.03, 0.03, 0.03, 12, 0, 0, 0).rotateX(Math.PI / 2).translate(-0.25, 0.42, 0.225), box(0.12, 0.07, 0.006, -0.25, 0.58, 0.22));
  const pipes = [];
  for (let i = 0; i < 6; i++) pipes.push(cyl(0.016, 0.016, 1.3, 10, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.1, 0.163 + (i % 2) * 0.03, -0.12 + Math.floor(i / 2) * 0.034 + (i % 2) * 0.017));
  pipes.push(new THREE.TorusGeometry(0.05, 0.016, 8, 12, Math.PI / 2).translate(0.32, 0.16, 0.2), cyl(0.02, 0.02, 0.24, 10, 0.25, 0.144 + 0.12 + 0.72, 0));
  K.p(c.copper, ...pipes);
  K.p(M.snow, new THREE.SphereGeometry(0.2, 18, 5, 0, TAU, 0, Math.PI / 2).scale(1, 0.12, 1).translate(-0.25, 0.144 + 0.785, 0));
  K.build(group, { noBatch: true });
  return { group };
}

export function createSteamValve() {
  const group = new THREE.Group();
  const c = mats();
  const K = kit();
  const Y = 0.15;
  const body = [cyl(0.085, 0.085, 0.5, 18, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, Y, 0), new THREE.SphereGeometry(0.12, 18, 12).translate(0, Y, 0), cyl(0.065, 0.06, 0.22, 16, 0, Y + 0.18, 0), cyl(0.085, 0.085, 0.04, 16, 0, Y + 0.09, 0)];
  [-0.25, 0.25].forEach((x) => {
    body.push(cyl(0.15, 0.15, 0.035, 22, 0, 0, 0).rotateZ(Math.PI / 2).translate(x, Y, 0));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; body.push(cyl(0.012, 0.012, 0.06, 6, 0, 0, 0).rotateZ(Math.PI / 2).translate(x, Y + Math.cos(a) * 0.115, Math.sin(a) * 0.115)); }
  });
  K.p(c.valveBody, ...body);
  K.p(M.steel, cyl(0.014, 0.014, 0.16, 8, 0, Y + 0.33, 0));
  K.build(group, { noBatch: true });
  const wheel = new THREE.Group();
  wheel.name = 'handwheel';
  wheel.position.set(0, Y + 0.36, 0);
  const WK = kit();
  const w = [new THREE.TorusGeometry(0.2, 0.017, 8, 36).rotateX(Math.PI / 2), cyl(0.035, 0.035, 0.05, 14, 0, 0, 0)];
  for (let k = 0; k < 5; k++) w.push(box(0.2, 0.014, 0.016, 0.1, 0, 0).rotateY((k / 5) * TAU));
  WK.p(M.paintRed, ...w);
  WK.build(wheel, { noBatch: true });
  group.add(wheel);
  return { group, wheel };
}

export function createCableCoil() {
  const group = new THREE.Group();
  const c = mats();
  const K = kit();
  const rand = mulberry32(4401);
  const loops = [];
  for (let i = 0; i < 6; i++) loops.push(new THREE.TorusGeometry(0.32 + (rand() - 0.5) * 0.04, 0.028, 8, 40).rotateX(Math.PI / 2).rotateZ((rand() - 0.5) * 0.06).translate((rand() - 0.5) * 0.03, 0.03 + i * 0.05, (rand() - 0.5) * 0.03));
  loops.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.32, 0.28, 0), V(0.5, 0.15, 0.1), V(0.7, 0.03, 0.35), V(0.95, 0.03, 0.42)]), 20, 0.028, 8, false));
  K.p(M.rubber, ...loops);
  K.p(c.plugOrange, rbox(0.14, 0.08, 0.09, 0.02, 1.02, 0.045, 0.43).rotateY(0));
  K.p(M.brushedSteel, box(0.04, 0.012, 0.012, 1.1, 0.05, 0.41), box(0.04, 0.012, 0.012, 1.1, 0.05, 0.45));
  K.p(M.snow, new THREE.TorusGeometry(0.32, 0.012, 4, 30).rotateX(Math.PI / 2).translate(0, 0.31, 0));
  K.build(group, { noBatch: true });
  return { group };
}

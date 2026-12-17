// Procedural civilian humans as single skinned meshes (one draw call each, shared vertex-colour
// material). Bodies are built from smooth elliptical ring-sweeps in a hanging-arm bind pose,
// skinned to a 17-bone skeleton with blended joint weights, then scaled so the top of the head is
// exactly 1.75 m with the soles at y = 0. Clothing (hoodies, parkas, coats, jeans, beanies, scarves,
// backpacks) is modelled into the silhouette with fold displacement and vertex-colour shading.
// Characters face local +Z. Never uses Soldier.glb / robot models.
import * as THREE from 'three';
import { mulberry32, clamp, damp } from '../core/util.js';

export const HUMAN_HEIGHT = 1.75;

const TAU = Math.PI * 2;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// Bone indices
const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4;
const UA_L = 5, FA_L = 6, HD_L = 7, UA_R = 8, FA_R = 9, HD_R = 10;
const TH_L = 11, SH_L = 12, FT_L = 13, TH_R = 14, SH_R = 15, FT_R = 16;
const BONE_NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const PARENT = [-1, HIPS, SPINE, CHEST, NECK, CHEST, UA_L, FA_L, CHEST, UA_R, FA_R, HIPS, TH_L, SH_L, HIPS, TH_R, SH_R];

let sharedMat = null;
let glassMat = null, wineMat = null;
function materials() {
  if (!sharedMat) {
    sharedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
    glassMat = new THREE.MeshStandardMaterial({ color: 0xf2f6f8, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.32, depthWrite: false, envMapIntensity: 1.4 });
    wineMat = new THREE.MeshStandardMaterial({ color: 0x4a0710, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.9 });
  }
  return sharedMat;
}

// ---------------------------------------------------------------------------
// Geometry builder: accumulates skinned, vertex-coloured parts with computed smooth normals
// ---------------------------------------------------------------------------
class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.si = []; this.sw = []; this.idx = []; }

  add(verts, tris, centers, colorFn, weightFn) {
    const n = verts.length;
    const nrm = new Float32Array(n * 3);
    const face = (a, b, c) => {
      const A = verts[a], B = verts[b], C = verts[c];
      const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z;
      const vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const i of [a, b, c]) { nrm[i * 3] += nx; nrm[i * 3 + 1] += ny; nrm[i * 3 + 2] += nz; }
    };
    for (let i = 0; i < tris.length; i += 3) face(tris[i], tris[i + 1], tris[i + 2]);
    // Orientation check: normals must point away from the sweep centre.
    let score = 0;
    for (let i = 0; i < n; i++) {
      const c = centers[i];
      score += nrm[i * 3] * (verts[i].x - c[0]) + nrm[i * 3 + 1] * (verts[i].y - c[1]) + nrm[i * 3 + 2] * (verts[i].z - c[2]);
    }
    const flip = score < 0;
    const base = this.pos.length / 3;
    const tmp = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const v = verts[i];
      this.pos.push(v.x, v.y, v.z);
      let nx = nrm[i * 3], ny = nrm[i * 3 + 1], nz = nrm[i * 3 + 2];
      const l = Math.hypot(nx, ny, nz) || 1;
      const s = flip ? -1 / l : 1 / l;
      this.nor.push(nx * s, ny * s, nz * s);
      const c = colorFn(v, tmp);
      this.col.push(c.r, c.g, c.b);
      const w = weightFn(v);
      for (let k = 0; k < 4; k++) {
        this.si.push(w[k] ? w[k][0] : 0);
        this.sw.push(w[k] ? w[k][1] : 0);
      }
    }
    for (let i = 0; i < tris.length; i += 3) {
      if (flip) this.idx.push(base + tris[i], base + tris[i + 2], base + tris[i + 1]);
      else this.idx.push(base + tris[i], base + tris[i + 1], base + tris[i + 2]);
    }
  }

  maxY() { let m = -Infinity; for (let i = 1; i < this.pos.length; i += 3) m = Math.max(m, this.pos[i]); return m; }
  minY() { let m = Infinity; for (let i = 1; i < this.pos.length; i += 3) m = Math.min(m, this.pos[i]); return m; }

  geometry(scale) {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(this.pos);
    for (let i = 0; i < p.length; i++) p[i] *= scale;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * Sweep horizontal elliptical cross-sections (rings) into a smooth closed or open tube.
 * rings: [{ y, x, z, rx, rz }]. Options: segs, arc [a0,a1] (open), sq (superellipse exponent),
 * fold(a, y, i) radial multiplier offset, deform(p, a, i, ring), capStart, capEnd, color, weight.
 * Angle a = 0 faces +Z (front), a = π/2 faces +X (character's left).
 */
function sweep(B, rings, o) {
  const segs = o.segs || 16;
  const arc = o.arc || null;
  const n = arc ? segs + 1 : segs;
  const verts = [], centers = [], tris = [];
  rings.forEach((r, i) => {
    const cx = r.x || 0, cz = r.z || 0;
    for (let s = 0; s < n; s++) {
      const a = arc ? arc[0] + (arc[1] - arc[0]) * (s / segs) : (s / segs) * TAU;
      let sa = Math.sin(a), ca = Math.cos(a);
      if (o.sq) { sa = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / o.sq); ca = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / o.sq); }
      const k = 1 + (o.fold ? o.fold(a, r.y, i) : 0);
      const p = { x: cx + sa * r.rx * k, y: r.y, z: cz + ca * r.rz * k, a, ring: i };
      if (o.deform) o.deform(p, a, i, r);
      verts.push(p);
      centers.push([cx, r.y, cz]);
    }
  });
  const next = (s) => (arc ? s + 1 : (s + 1) % n);
  const quads = arc ? segs : n;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let s = 0; s < quads; s++) {
      const a = i * n + s, b = i * n + next(s), c = (i + 1) * n + s, d = (i + 1) * n + next(s);
      tris.push(a, c, b, b, c, d);
    }
  }
  const cap = (ri, start) => {
    const r = rings[ri];
    const ci = verts.length;
    const p = { x: r.x || 0, y: r.y, z: r.z || 0, a: 0, ring: ri, cap: true };
    if (o.deform) o.deform(p, 0, ri, r);
    verts.push(p);
    // centre's "outward" is along the sweep axis; push the reference point inward
    const inner = rings[start ? Math.min(1, rings.length - 1) : Math.max(0, rings.length - 2)];
    centers.push([inner.x || 0, inner.y, inner.z || 0]);
    for (let s = 0; s < quads; s++) {
      const a = ri * n + s, b = ri * n + next(s);
      if (start) tris.push(a, b, ci); else tris.push(b, a, ci);
    }
  };
  if (o.capStart) cap(0, true);
  if (o.capEnd) cap(rings.length - 1, false);
  B.add(verts, tris, centers, o.color, o.weight);
}

/** Ellipsoid via sweep: centre c, radii r, theta range [t0, t1] from the top pole. */
function ellipsoid(B, c, r, o) {
  const rings = [];
  const nR = o.rings || 10;
  const t0 = o.t0 ?? 0.0, t1 = o.t1 ?? Math.PI;
  for (let i = 0; i <= nR; i++) {
    const th = lerp(Math.max(0.02, t0), Math.min(Math.PI - 0.02, t1), i / nR);
    const s = Math.sin(th);
    rings.push({ y: c.y + r.y * Math.cos(th), x: c.x, z: c.z, rx: r.x * s, rz: r.z * s });
  }
  sweep(B, rings, { capStart: t0 <= 0.05, capEnd: t1 >= Math.PI - 0.05, ...o });
}

/** Normalised weights from [[bone, w], ...] pairs (≤4 kept). */
function W(...pairs) {
  const m = new Map();
  for (const [b, w] of pairs) if (w > 1e-4) m.set(b, (m.get(b) || 0) + w);
  const arr = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = arr.reduce((s, e) => s + e[1], 0) || 1;
  return arr.map(([b, w]) => [b, w / sum]);
}

// Stable hash noise for per-vertex colour variation
const hash3 = (x, y, z) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

// ---------------------------------------------------------------------------
// Wardrobe presets
// ---------------------------------------------------------------------------
const SKINS = [0xe2b9a0, 0xd6a688, 0xc8957a, 0xb07c60, 0xe9c6ad];
const HAIRS = [0x3b2a1e, 0x24180f, 0x56402c, 0x1b1511, 0x6a5038];
const SURV_COATS = [0x3d4436, 0x4a3b30, 0x2f3540, 0x5a4f45, 0x3a3a3e, 0x56473a, 0x2c3a3a, 0x5b3f3a, 0x463e36];
const HATS = [0x2a2c30, 0x6b2f2f, 0x3c4a5a, 0x5e5a50, 0x2f4a3a, 0x4a3a2a];
const TROUSERS = [0x2e3138, 0x3b4252, 0x3a352f, 0x2a2a2a, 0x37404f];
const SCARVES = [0x6b2a2f, 0x3a4a5c, 0x5c5a48, 0x2f2f33, 0x7a5a3a];

function specFor(variant, opts, rand) {
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const female = !!opts.female;
  if (variant === 'player') {
    return {
      female: false, skin: 0xdcb196, hair: 0x4a3222, hairStyle: 'tousled', hat: null, tired: true, stubble: 0.25,
      top: { kind: 'hoodie', color: 0x2c2e33, hem: 0.93, open: true, tee: 0xd9d6cf, hoodDown: true, bulk: 0.012, fold: 0.05 },
      legs: { color: 0x3e4c66, loose: 0.012, worn: true }, shoes: { kind: 'sneaker', color: 0x2b2d31, sole: 0xe6e3dc },
      backpack: 0x1f2328, scarf: null,
    };
  }
  if (variant === 'kamen') {
    return {
      female: false, skin: 0xc8957a, hair: 0x6e6a66, hairStyle: 'short', hat: 'beanie', hatColor: 0x232528, stubble: 0.7, beardColor: 0x8b8680,
      top: { kind: 'parka', color: 0x4f5537, hem: 0.74, puffy: true, hoodDown: true, fur: 0x7a6e5e, bulk: 0.03, fold: 0.04 },
      legs: { color: 0x2f3134, loose: 0.01 }, shoes: { kind: 'boot', color: 0x2a2219, sole: 0x161412 },
      scarf: null, gloves: 0x2a2a2a,
    };
  }
  if (variant === 'mira') {
    return {
      female: true, skin: 0xe2b9a0, hair: 0x3a2618, hairStyle: 'long', hat: null,
      top: { kind: 'coat', color: 0x25304a, hem: 0.70, bulk: 0.022, fold: 0.035, worn: true },
      legs: { color: 0x2a2d35, loose: 0.004 }, shoes: { kind: 'boot', color: 0x2c241d, sole: 0x151311 },
      scarf: 0x7a2a33, scarfTail: true,
    };
  }
  if (variant === 'elite') {
    const coat = opts.coat ?? pick([0x2a2c31, 0xe8e2d6, 0xb8925e]);
    const light = new THREE.Color(coat).getHSL({}).l > 0.5;
    return {
      female, skin: pick(SKINS), hair: pick([0x2a1d14, 0x4a3628, 0x8a6a4a, 0x1d1712]), hairStyle: female ? 'bun' : 'neat', hat: null,
      top: { kind: 'tailored', color: coat, hem: 0.56, bulk: 0.018, fold: 0.008, lapel: light ? 0x2b2b30 : 0xe9e4da },
      legs: { color: light ? 0x3a3a40 : 0x1e1f23, loose: 0.0 }, shoes: { kind: 'dress', color: 0x141416, sole: 0x0e0e0f },
      scarf: rand() > 0.6 ? (light ? 0xb8925e : 0x8a1f2a) : null, glass: !!opts.holdGlass,
    };
  }
  // street survivor
  const long = rand() > 0.5;
  const hatRoll = rand();
  return {
    female, skin: pick(SKINS), hair: pick(HAIRS), hairStyle: female ? (rand() > 0.5 ? 'long' : 'bun') : 'short',
    hat: hatRoll < 0.45 ? 'beanie' : hatRoll < 0.75 ? 'hoodUp' : null, hatColor: pick(HATS), stubble: female ? 0 : rand() * 0.8,
    top: { kind: long ? 'coat' : 'parka', color: pick(SURV_COATS), hem: long ? 0.68 + rand() * 0.06 : 0.84 + rand() * 0.06, puffy: !long && rand() > 0.4, hoodDown: true, fur: rand() > 0.6 ? 0x6e6456 : null, bulk: 0.025 + rand() * 0.015, fold: 0.045, worn: true },
    legs: { color: pick(TROUSERS), loose: 0.01, worn: rand() > 0.5 }, shoes: { kind: 'boot', color: pick([0x2a2219, 0x1c1c1e, 0x3a2e22]), sole: 0x141210 },
    scarf: rand() > 0.45 ? pick(SCARVES) : null, gloves: rand() > 0.5 ? 0x2a2a2a : null,
  };
}

// ---------------------------------------------------------------------------
// Body construction
// ---------------------------------------------------------------------------
function buildBody(spec, rand) {
  const B = new Builder();
  const F = spec.female;
  const sh = F ? 0.168 : 0.186; // shoulder joint x
  const hx = F ? 0.093 : 0.09; // hip joint x
  const J = [
    [0, 0.95, 0], [0, 1.07, -0.005], [0, 1.25, -0.01], [0, 1.455, -0.01], [0, 1.545, 0.0],
    [sh, 1.415, -0.012], [sh + 0.018, 1.135, -0.02], [sh + 0.026, 0.885, -0.004],
    [-sh, 1.415, -0.012], [-sh - 0.018, 1.135, -0.02], [-sh - 0.026, 0.885, -0.004],
    [hx, 0.925, 0], [hx + 0.006, 0.51, 0.008], [hx + 0.011, 0.088, -0.012],
    [-hx, 0.925, 0], [-hx - 0.006, 0.51, 0.008], [-hx - 0.011, 0.088, -0.012],
  ];
  const kneeY = 0.51, elbowY = 1.135, wristY = 0.885;
  const top = spec.top;
  const bulk = top.bulk || 0;
  const C = (hex) => new THREE.Color(hex);
  const cTop = C(top.color), cLegs = C(spec.legs.color), cSkin = C(spec.skin), cHair = C(spec.hair);
  const cDark = new THREE.Color(0x101113);

  // Seeded fold field — soft wrinkles that read as cloth at a distance
  const ph = [rand() * 6, rand() * 6, rand() * 6, rand() * 6];
  const foldFn = (amp) => (a, y) => amp * (0.5 * Math.sin(a * 3 + ph[0] + y * 11) + 0.3 * Math.sin(a * 7 + ph[1] - y * 23) + 0.2 * Math.sin(y * 41 + ph[2] + a * 2));
  const shade = (out, base, v, amt = 0.07) => {
    const n = hash3(v.x * 40, v.y * 40, v.z * 40);
    return out.copy(base).multiplyScalar(1 + (n - 0.5) * amt);
  };

  // ---- weights -----------------------------------------------------------
  const wTorso = (v) => {
    const y = v.y, ax = Math.abs(v.x);
    const hip = 1 - ss(0.99, 1.13, y);
    const chest = ss(1.12, 1.29, y);
    const spine = Math.max(0, 1 - hip - chest);
    const neck = ss(1.43, 1.5, y);
    const arm = ss(0.11, 0.175, ax) * ss(1.27, 1.40, y) * 0.55;
    const thigh = ss(0.94, 0.86, y) * ss(0.02, 0.09, ax) * 0.5;
    const side = v.x >= 0;
    return W([HIPS, hip * (1 - thigh)], [SPINE, spine], [CHEST, chest * (1 - neck) * (1 - arm)], [NECK, chest * neck],
      [side ? UA_L : UA_R, chest * arm], [side ? TH_L : TH_R, hip * thigh]);
  };
  const wSkirt = (v) => {
    const side = v.x >= 0;
    const t = ss(0.015, 0.11, Math.abs(v.x)) * ss(0.97, 0.74, v.y) * 0.62;
    const chest = ss(1.12, 1.29, v.y);
    return W([HIPS, (1 - t) * (1 - chest)], [side ? TH_L : TH_R, t], [SPINE, chest * 0.3]);
  };
  const wLeg = (L) => (v) => {
    const th = L ? TH_L : TH_R, sn = L ? SH_L : SH_R, ft = L ? FT_L : FT_R;
    const hip = ss(0.89, 0.99, v.y) * 0.55;
    const shin = ss(kneeY + 0.05, kneeY - 0.05, v.y);
    const foot = ss(0.125, 0.065, v.y);
    return W([HIPS, hip], [th, (1 - hip) * (1 - shin)], [sn, shin * (1 - foot)], [ft, shin * foot]);
  };
  const wArm = (L) => (v) => {
    const ua = L ? UA_L : UA_R, fa = L ? FA_L : FA_R, hd = L ? HD_L : HD_R;
    const chest = ss(1.37, 1.47, v.y) * 0.45;
    const fore = ss(elbowY + 0.045, elbowY - 0.045, v.y);
    const hand = ss(wristY + 0.02, wristY - 0.025, v.y);
    return W([CHEST, chest], [ua, (1 - chest) * (1 - fore)], [fa, fore * (1 - hand)], [hd, fore * hand]);
  };
  const wFoot = (L) => (v) => {
    const sn = L ? SH_L : SH_R, ft = L ? FT_L : FT_R;
    const s = ss(0.085, 0.15, v.y);
    return W([ft, 1 - s], [sn, s]);
  };
  const wBone = (b) => () => [[b, 1]];
  const wNeck = (v) => W([NECK, 1 - ss(1.52, 1.565, v.y) - ss(1.45, 1.41, v.y)], [HEAD, ss(1.52, 1.565, v.y)], [CHEST, ss(1.45, 1.41, v.y)]);

  // ---- torso / top garment -------------------------------------------------
  const tRows = [
    [0.86, 0.150, 0.100, 0.000], [0.92, 0.160, 0.108, 0.000], [0.99, 0.162, 0.108, 0.000],
    [1.06, 0.150, 0.104, 0.002], [1.14, 0.155, 0.110, 0.004], [1.22, 0.166, 0.118, 0.006],
    [1.30, 0.176, 0.122, 0.004], [1.37, 0.184, 0.116, 0.000], [1.42, 0.172, 0.100, -0.006],
    [1.455, 0.120, 0.076, -0.008], [1.478, 0.062, 0.056, -0.008],
  ];
  const torsoRings = [];
  for (let i = 0; i < tRows.length; i++) {
    let [y, rx, rz, z] = tRows[i];
    if (F) {
      if (y >= 0.9 && y <= 1.0) rx += 0.014;
      if (y > 1.03 && y < 1.1) rx -= 0.014;
      if (y > 1.18 && y < 1.33) rz += 0.012;
      if (y > 1.33 && y < 1.43) rx -= 0.018;
    }
    const garment = y > top.hem - 0.02 && y < 1.46;
    const b = garment ? bulk * (y > 1.44 ? 0.5 : 1) : (top.hem < 0.86 ? bulk : 0.004);
    torsoRings.push({ y, rx: rx + b, rz: rz + b, z });
    // extra rings for smoothness between rows
    if (i < tRows.length - 1 && y < 1.4) {
      const [y2, rx2, rz2, z2] = tRows[i + 1];
      torsoRings.push({ y: (y + y2) / 2, rx: (rx + rx2) / 2 + b + (F && y > 1.03 && y < 1.1 ? -0.01 : 0), rz: (rz + rz2) / 2 + b, z: (z + z2) / 2 });
    }
  }
  const puffy = top.puffy;
  const torsoFold = (a, y) => {
    let f = foldFn(top.fold * 0.35)(a, y);
    if (puffy && y > top.hem && y < 1.42) f += 0.05 * Math.abs(Math.sin((y - top.hem) * Math.PI / 0.085));
    return f;
  };
  const cTee = top.tee ? C(top.tee) : null, cLapel = top.lapel ? C(top.lapel) : null;
  const cRib = cTop.clone().multiplyScalar(0.82);
  const torsoColor = (v, out) => {
    const y = v.y, a = Math.atan2(v.x, v.z), fa = Math.abs(a);
    if (y < top.hem) return shade(out, cLegs, v);
    if (top.kind === 'hoodie') {
      if (y < top.hem + 0.045) return shade(out, cRib, v);
      if (top.open && y > top.hem + 0.05 && y < 1.44) {
        const w = 0.36 + (y - 1.0) * 0.18;
        if (fa < w) return shade(out, cTee, v, 0.05);
        if (fa < w + 0.05) return out.copy(cDark).lerp(cTop, 0.3);
      }
    }
    if (top.kind === 'tailored' && y > 1.04 && y < 1.45) {
      const w = 0.08 + (y - 1.04) * 0.75;
      if (fa < w) return shade(out, cLapel, v, 0.03);
      if (fa < w + 0.07) return out.copy(cTop).multiplyScalar(0.8);
      if (y < 1.2 && fa < 0.02) return out.copy(cDark);
    }
    if ((top.kind === 'coat' || top.kind === 'parka') && fa < 0.035) return out.copy(cTop).multiplyScalar(0.6); // zip / placket
    out.copy(cTop);
    if (puffy) out.multiplyScalar(0.86 + 0.16 * Math.abs(Math.sin((y - top.hem) * Math.PI / 0.085)));
    if (top.worn) out.multiplyScalar(0.92 + 0.12 * hash3(v.x * 9, v.y * 7, v.z * 9));
    // darker underside of the chest and lower back (soft AO)
    out.multiplyScalar(0.88 + 0.12 * ss(1.0, 1.35, y));
    return shade(out, out, v, 0.05);
  };
  sweep(B, torsoRings, { segs: 28, capStart: true, fold: torsoFold, color: torsoColor, weight: wTorso });

  // Long coat / parka skirt over the thighs
  if (top.hem < 0.86) {
    const rings = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const y = lerp(0.99, top.hem, i / steps);
      const d = 0.99 - y;
      const fl = top.kind === 'tailored' ? 0.09 : 0.13;
      rings.push({ y, rx: 0.166 + (F ? 0.012 : 0) + bulk + d * fl, rz: 0.112 + bulk + d * fl * 0.85, z: -0.004 });
    }
    const hemC = cTop.clone().multiplyScalar(0.78);
    sweep(B, rings, {
      segs: 28, fold: (a, y) => foldFn(top.fold)(a, y) * (0.4 + (0.99 - y) * 2.2) + (puffy ? 0.04 * Math.abs(Math.sin((y - top.hem) * Math.PI / 0.085)) : 0),
      color: (v, out) => {
        const fa = Math.abs(Math.atan2(v.x, v.z));
        if (v.y < top.hem + 0.025) return out.copy(hemC);
        if (fa < 0.03) return out.copy(cTop).multiplyScalar(0.55);
        out.copy(cTop).multiplyScalar(0.8 + 0.2 * ss(top.hem, 0.95, v.y));
        if (top.worn) out.multiplyScalar(0.92 + 0.12 * hash3(v.x * 9, v.y * 7, v.z * 9));
        return shade(out, out, v, 0.05);
      },
      weight: wSkirt,
    });
  }

  // ---- legs ---------------------------------------------------------------
  const legRows = [
    [0.97, 0.085, 0.092, 0.0, 0.0], [0.88, 0.083, 0.088, 0.003, 0.004], [0.76, 0.074, 0.078, 0.006, 0.006],
    [0.64, 0.064, 0.068, 0.008, 0.008], [0.55, 0.056, 0.061, 0.009, 0.012], [0.47, 0.055, 0.060, 0.010, 0.010],
    [0.37, 0.058, 0.064, 0.011, -0.004], [0.26, 0.048, 0.052, 0.012, 0.0], [0.17, 0.041, 0.045, 0.012, 0.0],
    [0.10, 0.043, 0.047, 0.012, 0.0],
  ];
  const loose = spec.legs.loose || 0;
  const cLegWet = cLegs.clone().multiplyScalar(0.62);
  const cKnee = cLegs.clone().lerp(new THREE.Color(0x8796ad), 0.28);
  [true, false].forEach((L) => {
    const sx = L ? 1 : -1;
    const rings = legRows.map(([y, rx, rz, dx, dz]) => ({
      y, x: sx * (hx + dx + (F && y > 0.6 ? 0.006 : 0)), z: dz,
      rx: rx + loose * (y < 0.6 ? 1.2 : 0.8) - (F ? 0.006 : 0), rz: rz + loose - (F ? 0.004 : 0),
    }));
    sweep(B, rings, {
      segs: 16, capEnd: true, fold: foldFn(0.06 + loose * 2),
      color: (v, out) => {
        shade(out, cLegs, v, 0.08);
        if (spec.legs.worn && Math.abs(v.y - kneeY) < 0.07 && v.z > 0) out.lerp(cKnee, 1 - Math.abs(v.y - kneeY) / 0.07);
        if (v.y < 0.2) out.lerp(cLegWet, ss(0.2, 0.11, v.y)); // slush-soaked hems
        if (spec.legs.worn && v.y > 0.72 && v.y < 0.86 && v.z > 0.02) out.multiplyScalar(1.08);
        return out;
      },
      weight: wLeg(L),
    });
  });

  // ---- shoes ---------------------------------------------------------------
  const cShoe = C(spec.shoes.color), cSole = C(spec.shoes.sole);
  [true, false].forEach((L) => {
    const sx = L ? 1 : -1;
    const kind = spec.shoes.kind;
    const len = kind === 'dress' ? 0.128 : kind === 'boot' ? 0.13 : 0.132;
    const fx = sx * (hx + 0.012);
    ellipsoid(B, { x: fx, y: 0.052, z: 0.045 }, { x: kind === 'dress' ? 0.043 : 0.05, y: kind === 'dress' ? 0.048 : 0.058, z: len }, {
      segs: 16, rings: 10,
      deform: (p) => {
        if (p.y < 0.0) p.y = 0.0; // flat sole on the ground
        if (p.z > 0.06) p.y = Math.min(p.y, 0.1 - (p.z - 0.06) * 0.55); // toe box slopes down
      },
      color: (v, out) => {
        if (v.y < (kind === 'sneaker' ? 0.026 : 0.014)) return out.copy(cSole);
        out.copy(cShoe);
        if (kind === 'sneaker' && v.y > 0.07 && v.z > 0.02 && v.z < 0.12 && Math.abs(v.x - fx) < 0.018) out.lerp(new THREE.Color(0xd8d6d0), 0.75); // laces
        if (kind === 'boot') out.multiplyScalar(0.85 + 0.25 * hash3(v.x * 30, v.y * 30, v.z * 30));
        if (kind !== 'dress' && v.y < 0.05) out.lerp(new THREE.Color(0x9aa0a6), 0.18); // salt line
        return out;
      },
      weight: wFoot(L),
    });
    if (kind === 'boot') {
      sweep(B, [0.04, 0.09, 0.14, 0.175].map((y, i) => ({ y, x: fx, z: -0.008, rx: 0.052 - i * 0.002, rz: 0.058 - i * 0.003 })), {
        segs: 14, capStart: true, fold: foldFn(0.05), color: (v, out) => shade(out, v.y < 0.02 ? cSole : cShoe, v, 0.12), weight: wFoot(L),
      });
    }
  });

  // ---- arms / sleeves -------------------------------------------------------
  const armRows = [
    [1.45, 0.046, -0.014, -0.006], [1.415, 0.056, 0.0, -0.006], [1.33, 0.051, 0.006, -0.009], [1.23, 0.046, 0.011, -0.013],
    [1.135, 0.041, 0.018, -0.018], [1.05, 0.041, 0.021, -0.014], [0.96, 0.035, 0.025, -0.008], [0.905, 0.031, 0.027, -0.004],
  ];
  const sleeveBulk = bulk * 0.8 + (top.kind === 'hoodie' ? 0.004 : 0);
  const cCuff = cTop.clone().multiplyScalar(0.78);
  [true, false].forEach((L) => {
    const sx = L ? 1 : -1;
    const rings = armRows.map(([y, r, dx, dz], i) => {
      let rr = r + sleeveBulk * (i === 0 ? 0.5 : 1) - (F ? 0.005 : 0);
      if (i === armRows.length - 1) rr -= (top.kind === 'hoodie' ? 0.006 : 0); // rib cuff
      return { y, x: sx * (sh + dx), z: dz, rx: rr * 0.92, rz: rr };
    });
    sweep(B, rings, {
      segs: 14, capStart: true, capEnd: true,
      fold: (a, y) => foldFn(top.fold * 0.9)(a, y) + (Math.abs(y - elbowY) < 0.06 ? 0.05 * Math.sin(y * 160) : 0) + (puffy ? 0.06 * Math.abs(Math.sin(y * 34)) : 0),
      color: (v, out) => {
        if (v.y < 0.93) return out.copy(cCuff);
        out.copy(cTop).multiplyScalar(0.9 + 0.1 * ss(1.0, 1.4, v.y));
        if (puffy) out.multiplyScalar(0.86 + 0.16 * Math.abs(Math.sin(v.y * 34)));
        return shade(out, out, v, 0.06);
      },
      weight: wArm(L),
    });
  });

  // ---- hands ----------------------------------------------------------------
  const cHand = spec.gloves ? C(spec.gloves) : cSkin;
  [true, false].forEach((L) => {
    const sx = L ? 1 : -1;
    const hxp = sx * (sh + 0.03);
    ellipsoid(B, { x: hxp, y: 0.81, z: 0.004 }, { x: 0.021, y: 0.082, z: 0.043 }, {
      segs: 12, rings: 9,
      deform: (p) => { if (p.y < 0.79) p.z += (0.79 - p.y) * 0.35; if (p.y < 0.77) p.x -= sx * (0.77 - p.y) * 0.25; }, // relaxed finger curl
      color: (v, out) => {
        shade(out, cHand, v, 0.05);
        if (!spec.gloves && v.y < 0.79) out.lerp(new THREE.Color(0xc77a6a), 0.25); // cold-reddened fingers
        return out;
      },
      weight: () => [[L ? HD_L : HD_R, 1]],
    });
    ellipsoid(B, { x: sx * (sh + 0.02), y: 0.845, z: 0.036 }, { x: 0.014, y: 0.032, z: 0.014 }, {
      segs: 8, rings: 6, color: (v, out) => shade(out, cHand, v, 0.05), weight: () => [[L ? HD_L : HD_R, 1]],
    });
  });

  // ---- neck ------------------------------------------------------------------
  sweep(B, [[1.40, 0.054, 0.056], [1.46, 0.048, 0.051], [1.52, 0.046, 0.05], [1.57, 0.05, 0.056]].map(([y, rx, rz]) => ({ y, rx, rz, z: 0.004 })), {
    segs: 14, color: (v, out) => shade(out, cSkin, v, 0.04).multiplyScalar(0.9), weight: wNeck,
  });

  // ---- head --------------------------------------------------------------------
  const HC = { x: 0, y: 1.64, z: 0.012 };
  const cCheek = new THREE.Color(0xd07a6a), cUnder = new THREE.Color(0x7a5a62);
  const cBeard = C(spec.beardColor || spec.hair);
  ellipsoid(B, HC, { x: F ? 0.073 : 0.077, y: 0.112, z: F ? 0.09 : 0.094 }, {
    segs: 26, rings: 16,
    deform: (p) => {
      const jaw = lerp(F ? 0.68 : 0.74, 1, ss(1.535, 1.635, p.y));
      p.x *= jaw;
      const front = Math.cos(p.a);
      if (front > 0 && p.y < 1.6) p.z = HC.z + (p.z - HC.z) * lerp(0.9, 1, ss(1.53, 1.6, p.y)); // chin
      if (front < -0.2 && p.y > 1.6) p.z = HC.z + (p.z - HC.z) * 1.05; // occiput
      if (front > 0.7 && p.y > 1.6 && p.y < 1.69) p.z = HC.z + (p.z - HC.z) * 0.975; // flatter face plane
    },
    color: (v, out) => {
      shade(out, cSkin, v, 0.04);
      const front = v.z - HC.z > 0.03;
      if (front) {
        for (const s of [-1, 1]) {
          const dc = Math.hypot(v.x - s * 0.046, v.y - 1.612);
          if (dc < 0.03) out.lerp(cCheek, (1 - dc / 0.03) * 0.28);
          const de = Math.hypot(v.x - s * 0.032, v.y - 1.642);
          if (spec.tired && de < 0.018) out.lerp(cUnder, (1 - de / 0.018) * 0.35);
        }
        if (spec.stubble && v.y < 1.605 && Math.abs(v.x) < 0.065) out.lerp(cBeard, spec.stubble * 0.45 * ss(1.605, 1.585, v.y));
      }
      return out;
    },
    weight: wBone(HEAD),
  });
  const feature = (c, r, col, o = {}) => ellipsoid(B, c, r, { segs: o.segs || 10, rings: o.rings || 6, color: (v, out) => out.copy(col), weight: wBone(HEAD), ...o });
  const cWhite = new THREE.Color(0xe8e4dc), cIris = new THREE.Color(spec.female ? 0x3a2a1e : 0x2a2420);
  for (const s of [-1, 1]) {
    feature({ x: s * 0.031, y: 1.652, z: HC.z + 0.072 }, { x: 0.0125, y: 0.0095, z: 0.011 }, cWhite);
    feature({ x: s * 0.031, y: 1.652, z: HC.z + 0.082 }, { x: 0.0062, y: 0.0062, z: 0.0035 }, cIris, { segs: 8, rings: 5 });
    feature({ x: s * 0.033, y: 1.672, z: HC.z + 0.079 }, { x: 0.018, y: 0.0042, z: 0.007 }, cHair.clone().multiplyScalar(0.8), { segs: 8, rings: 4 });
    feature({ x: s * (F ? 0.074 : 0.078), y: 1.638, z: HC.z - 0.004 }, { x: 0.011, y: 0.027, z: 0.017 }, cSkin.clone().multiplyScalar(0.93), { segs: 8, rings: 6 });
  }
  feature({ x: 0, y: 1.627, z: HC.z + 0.085 }, { x: 0.012, y: 0.024, z: 0.017 }, cSkin.clone().lerp(cCheek, 0.18));
  feature({ x: 0, y: 1.586, z: HC.z + 0.076 }, { x: F ? 0.019 : 0.021, y: 0.0062, z: 0.009 }, cSkin.clone().lerp(new THREE.Color(F ? 0xa04a4e : 0x9a5a55), 0.55), { segs: 10, rings: 4 });

  // ---- hair & hats ----------------------------------------------------------------
  const style = spec.hairStyle;
  if (style !== 'bald' && spec.hat !== 'hoodUp') {
    const tous = style === 'tousled' ? 0.09 : style === 'neat' ? 0.015 : 0.04;
    const hairFold = (a, y, i) => tous * (0.5 * Math.sin(a * 5 + ph[3] + i) + 0.5 * Math.sin(a * 11 - i * 1.7 + ph[1])) * (0.4 + 0.6 * ss(1.66, 1.74, y));
    ellipsoid(B, { x: 0, y: 1.662, z: 0.004 }, { x: (F ? 0.079 : 0.083), y: 0.094, z: (F ? 0.097 : 0.101) }, {
      segs: 22, rings: 12, t0: 0, t1: style === 'long' ? 0.86 * Math.PI : 0.74 * Math.PI, fold: hairFold,
      deform: (p) => {
        const front = Math.cos(p.a);
        const line = style === 'tousled' ? 1.685 : 1.695;
        if (front > 0.35 && p.y < line) { const k = 0.86; p.x *= k; p.z = 0.004 + (p.z - 0.004) * k; } // hairline: tuck inside the skull
        if (Math.abs(Math.sin(p.a)) > 0.8 && p.y < 1.635 && style !== 'long') { p.x *= 0.9; }
        if (style === 'tousled' && front > 0.3 && p.y > line) p.y += 0.006 * Math.sin(p.a * 9 + ph[2]); // fringe
      },
      color: (v, out) => shade(out, cHair, v, 0.22),
      weight: wBone(HEAD),
    });
    if (style === 'tousled') {
      for (let i = 0; i < 7; i++) {
        const a = -1.2 + i * 0.4 + (rand() - 0.5) * 0.2;
        feature({ x: Math.sin(a) * 0.05, y: 1.735 + rand() * 0.012, z: 0.02 + Math.cos(a) * 0.045 }, { x: 0.026, y: 0.014, z: 0.03 }, cHair.clone().multiplyScalar(0.85 + rand() * 0.3), { segs: 8, rings: 5 });
      }
    }
    if (style === 'long') ellipsoid(B, { x: 0, y: 1.53, z: -0.06 }, { x: 0.08, y: 0.13, z: 0.045 }, { segs: 14, rings: 8, fold: (a, y) => 0.08 * Math.sin(a * 9 + y * 30), color: (v, out) => shade(out, cHair, v, 0.25), weight: (v) => W([HEAD, ss(1.45, 1.6, v.y)], [NECK, 1 - ss(1.45, 1.6, v.y)]) });
    if (style === 'bun') feature({ x: 0, y: 1.71, z: -0.085 }, { x: 0.036, y: 0.034, z: 0.032 }, cHair.clone().multiplyScalar(0.9), { segs: 12, rings: 8 });
  }
  if (spec.hat === 'beanie') {
    const cHat = C(spec.hatColor);
    ellipsoid(B, { x: 0, y: 1.668, z: 0.004 }, { x: 0.091, y: 0.097, z: 0.106 }, {
      segs: 26, rings: 10, t0: 0, t1: 0.56 * Math.PI, fold: (a) => 0.018 * Math.sin(a * 36),
      color: (v, out) => shade(out, cHat, v, 0.1).multiplyScalar(0.9 + 0.12 * Math.abs(Math.sin(Math.atan2(v.x, v.z) * 18))), weight: wBone(HEAD),
    });
    sweep(B, [1.648, 1.668, 1.69, 1.705].map((y, i) => ({ y, x: 0, z: 0.004, rx: 0.094 + (i === 1 || i === 2 ? 0.006 : 0), rz: 0.109 + (i === 1 || i === 2 ? 0.006 : 0) })), {
      segs: 26, capStart: true, fold: (a) => 0.025 * Math.sin(a * 36), color: (v, out) => shade(out, cHat, v, 0.08).multiplyScalar(0.82), weight: wBone(HEAD),
    });
  }
  if (spec.hat === 'hoodUp') {
    ellipsoid(B, { x: 0, y: 1.66, z: -0.014 }, { x: 0.108, y: 0.128, z: 0.12 }, {
      segs: 22, rings: 12, t0: 0, t1: 0.78 * Math.PI, arc: [0.62, TAU - 0.62], fold: foldFn(0.08),
      color: (v, out) => shade(out, cTop, v, 0.08).multiplyScalar(0.92), weight: (v) => W([HEAD, ss(1.52, 1.6, v.y)], [NECK, 1 - ss(1.52, 1.6, v.y)]),
    });
  }

  // ---- hood resting on the back, fur trim, scarf, backpack ------------------------
  if (top.hoodDown && spec.hat !== 'hoodUp') {
    ellipsoid(B, { x: 0, y: 1.455, z: -0.085 - bulk }, { x: 0.13 + bulk, y: 0.055, z: 0.065 }, {
      segs: 16, rings: 8, fold: foldFn(0.12), color: (v, out) => shade(out, cTop, v, 0.08).multiplyScalar(0.85), weight: (v) => W([CHEST, 0.7], [NECK, 0.3]),
    });
    if (top.fur) {
      const cFur = C(top.fur);
      ellipsoid(B, { x: 0, y: 1.49, z: -0.085 - bulk }, { x: 0.128 + bulk, y: 0.03, z: 0.06 }, {
        segs: 22, rings: 6, fold: (a, y, i) => 0.18 * Math.sin(a * 23 + i * 2.1), color: (v, out) => shade(out, cFur, v, 0.35), weight: (v) => W([CHEST, 0.6], [NECK, 0.4]),
      });
    }
    if (top.kind === 'hoodie') {
      const cStr = new THREE.Color(0xcfccc4);
      for (const s of [-1, 1]) sweep(B, [1.44, 1.39, 1.33, 1.29].map((y) => ({ y, x: s * 0.045, z: 0.118 + bulk + (1.44 - y) * 0.05, rx: 0.0045, rz: 0.0045 })), { segs: 6, capEnd: true, color: (v, out) => out.copy(cStr), weight: wBone(CHEST) });
    }
  }
  if (spec.scarf) {
    const cS = C(spec.scarf);
    sweep(B, [[1.395, 0.105, 0.088], [1.43, 0.088, 0.08], [1.47, 0.074, 0.074], [1.51, 0.066, 0.07]].map(([y, rx, rz]) => ({ y, x: 0, z: 0.004, rx: rx + bulk * 0.5, rz: rz + bulk * 0.3 })), {
      segs: 22, capStart: true, capEnd: true, fold: (a, y, i) => 0.12 * Math.sin(a * 4 + i * 1.3 + ph[0]) + 0.05 * Math.sin(a * 13),
      color: (v, out) => shade(out, cS, v, 0.12).multiplyScalar(0.9 + 0.12 * Math.abs(Math.sin(v.y * 140))), weight: (v) => W([NECK, ss(1.40, 1.5, v.y)], [CHEST, 1 - ss(1.40, 1.5, v.y)]),
    });
    if (spec.scarfTail) {
      ellipsoid(B, { x: 0.05, y: 1.27, z: 0.13 + bulk }, { x: 0.048, y: 0.15, z: 0.016 }, {
        segs: 12, rings: 8, fold: (a, y) => 0.1 * Math.sin(y * 60), color: (v, out) => shade(out, cS, v, 0.1).multiplyScalar(v.y < 1.14 ? 0.8 : 1), weight: wBone(CHEST),
      });
    }
  }
  if (spec.backpack) {
    const cBP = C(spec.backpack);
    const bz = -0.118 - bulk - 0.07;
    ellipsoid(B, { x: 0, y: 1.22, z: bz }, { x: 0.15, y: 0.205, z: 0.075 }, {
      segs: 20, rings: 10, sq: 4.5, fold: foldFn(0.03),
      color: (v, out) => {
        shade(out, cBP, v, 0.1);
        if (Math.abs(v.y - 1.36) < 0.006 || (v.z < bz - 0.05 && Math.abs(v.y - 1.12) < 0.005)) out.copy(cDark); // zips
        return out;
      },
      weight: (v) => W([CHEST, ss(1.05, 1.3, v.y) * 0.8 + 0.2], [SPINE, 1 - (ss(1.05, 1.3, v.y) * 0.8 + 0.2)]),
    });
    ellipsoid(B, { x: 0, y: 1.13, z: bz - 0.07 }, { x: 0.11, y: 0.085, z: 0.03 }, { segs: 14, rings: 7, sq: 4, color: (v, out) => shade(out, cBP, v, 0.1).multiplyScalar(0.85), weight: wBone(SPINE) });
    for (const s of [-1, 1]) {
      const fz = 0.12 + bulk;
      sweep(B, [1.40, 1.33, 1.24, 1.14, 1.08].map((y) => ({ y, x: s * 0.098, z: fz + (y > 1.3 ? -0.01 : 0) + (y < 1.2 ? -0.008 : 0), rx: 0.022, rz: 0.008 })), { segs: 8, capStart: true, capEnd: true, color: (v, out) => out.copy(cBP).multiplyScalar(0.7), weight: wTorso });
      ellipsoid(B, { x: s * 0.1, y: 1.428 + bulk * 0.5, z: 0.02 }, { x: 0.024, y: 0.016, z: 0.11 + bulk }, { segs: 8, rings: 5, color: (v, out) => out.copy(cBP).multiplyScalar(0.7), weight: () => W([CHEST, 0.75], [s > 0 ? UA_L : UA_R, 0.25]) });
    }
  }

  // ---- scale so the crown is exactly 1.75 m -------------------------------------
  const measured = B.maxY();
  const scale = HUMAN_HEIGHT / measured;
  const geo = B.geometry(scale);
  const joints = J.map((j) => j.map((c) => c * scale));
  return { geo, joints, scale, measured, minY: B.minY() * scale };
}

// ---------------------------------------------------------------------------
// Poses
// ---------------------------------------------------------------------------
const NB = 17;
function poseInto(out, action, t, seed, holdGlass) {
  out.fill(0);
  const set = (b, x, y, z) => { out[b * 3] = x; out[b * 3 + 1] = y; out[b * 3 + 2] = z; };
  const add = (b, x, y, z) => { out[b * 3] += x; out[b * 3 + 1] += y; out[b * 3 + 2] += z; };
  const br = Math.sin(t * 1.7 + seed);
  const look = Math.sin(t * 0.21 + seed) * Math.sin(t * 0.13 + seed * 2.3);
  // relaxed standing base
  set(SPINE, 0.03 + br * 0.008, 0, Math.sin(t * 0.5 + seed) * 0.012);
  set(CHEST, -br * 0.015, 0, 0);
  set(NECK, 0.04, look * 0.12, 0);
  set(HEAD, 0.03 + Math.sin(t * 0.37 + seed) * 0.03, look * 0.28, 0);
  set(UA_L, 0.04, 0, 0.075); set(UA_R, 0.04, 0, -0.075);
  set(FA_L, -0.16, 0, 0); set(FA_R, -0.16, 0, 0);
  set(HD_L, 0.05, 0, 0); set(HD_R, 0.05, 0, 0);
  set(TH_L, -0.02, 0, 0.012); set(TH_R, 0.015, 0, -0.012);
  set(SH_L, 0.04, 0, 0); set(SH_R, 0.03, 0, 0);
  set(FT_L, -0.02, 0, 0); set(FT_R, -0.045, 0, 0);

  if (action === 'warmHands') {
    const rub = Math.sin(t * 5.5 + seed);
    set(SPINE, 0.12, 0, 0); set(CHEST, 0.05, 0, 0); set(NECK, 0.1, look * 0.05, 0); set(HEAD, 0.14, look * 0.1, 0);
    set(UA_L, -0.78, 0, -0.1); set(UA_R, -0.78, 0, 0.1);
    set(FA_L, -0.95 + rub * 0.06, 0, -0.42); set(FA_R, -0.95 - rub * 0.06, 0, 0.42);
    set(HD_L, -0.35 + rub * 0.12, 0, 0.2); set(HD_R, -0.35 - rub * 0.12, 0, -0.2);
    set(TH_L, -0.08, 0, 0.03); set(TH_R, 0.04, 0, -0.03); set(SH_L, 0.16, 0, 0); set(SH_R, 0.06, 0, 0); set(FT_L, -0.08, 0, 0);
  } else if (action === 'cold') {
    // arms wrapped around the body, shoulders up
    set(SPINE, 0.1, 0, 0); set(NECK, 0.12, look * 0.1, 0); set(HEAD, 0.06, look * 0.2, 0);
    set(UA_L, -0.42, 0, -0.18); set(UA_R, -0.42, 0, 0.18);
    set(FA_L, -1.55, 0, -0.95); set(FA_R, -1.45, 0, 0.95);
    add(CHEST, Math.sin(t * 19 + seed) * 0.006, 0, 0); // shiver
  } else if (action === 'crank') {
    const c = t * 3.0;
    set(SPINE, 0.22, 0, 0); set(CHEST, 0.08, 0, 0); set(HEAD, 0.2, 0, 0);
    set(UA_L, -0.95 + Math.sin(c) * 0.25, 0, -0.15 + Math.cos(c) * 0.12); set(UA_R, -0.95 - Math.sin(c) * 0.25, 0, 0.15 - Math.cos(c) * 0.12);
    set(FA_L, -0.6, 0, -0.3); set(FA_R, -0.6, 0, 0.3);
    set(TH_L, -0.25, 0, 0.04); set(SH_L, 0.35, 0, 0); set(FT_L, -0.1, 0, 0); set(TH_R, 0.12, 0, -0.04); set(SH_R, 0.12, 0, 0);
  }

  if (holdGlass || action === 'drink') {
    const p = (t + seed * 3) % 7.5;
    const sip = action === 'drink' ? ss(0.2, 0.9, p) * ss(2.6, 1.9, p) : 0;
    set(UA_R, -0.2 - 0.5 * sip, 0, -0.06);
    set(FA_R, -1.25 - 0.62 * sip, 0, 0.16);
    set(HD_R, 1.45 + 0.52 * sip, 0, -0.1);
    if (action === 'drink') {
      add(HEAD, -0.16 * sip, 0, 0);
      set(UA_L, 0.07, 0, 0.1); set(FA_L, -0.35, 0, -0.08);
      set(SPINE, 0.0 + br * 0.006, 0, 0);
    }
  }
}

function walkInto(out, ph, run) {
  out.fill(0);
  const set = (b, x, y, z) => { out[b * 3] = x; out[b * 3 + 1] = y; out[b * 3 + 2] = z; };
  const s = Math.sin(ph), c = Math.cos(ph);
  const A = 0.42 + run * 0.28;
  set(TH_L, -A * s - run * 0.15, 0, 0.02); set(TH_R, A * s - run * 0.15, 0, -0.02);
  set(SH_L, 0.08 + (0.62 + run * 0.6) * Math.pow(Math.max(0, c), 1.4), 0, 0);
  set(SH_R, 0.08 + (0.62 + run * 0.6) * Math.pow(Math.max(0, -c), 1.4), 0, 0);
  set(FT_L, (A * s) * 0.55 - 0.1 * Math.max(0, -s), 0, 0);
  set(FT_R, (-A * s) * 0.55 - 0.1 * Math.max(0, s), 0, 0);
  const arm = 0.34 + run * 0.35;
  set(UA_L, arm * s, 0, 0.08); set(UA_R, -arm * s, 0, -0.08);
  set(FA_L, -0.22 - run * 0.9 - 0.18 * Math.max(0, -s), 0, 0); set(FA_R, -0.22 - run * 0.9 - 0.18 * Math.max(0, s), 0, 0);
  set(HIPS, 0, 0.07 * s, 0.025 * c);
  set(SPINE, 0.05 + run * 0.14, -0.05 * s, 0);
  set(CHEST, 0.0, -0.08 * s, -0.02 * c);
  set(NECK, 0.02 - run * 0.08, 0.06 * s, 0);
  set(HEAD, 0.02 - run * 0.04, 0.05 * s, 0);
}

// ---------------------------------------------------------------------------
// Public factory
// ---------------------------------------------------------------------------
/**
 * createHuman(variant, opts) → { root, height, update(dt, speed, t), setAction(name), mouthWorld(v) }
 * variant: 'player' | 'kamen' | 'mira' | 'survivor' | 'elite'
 * opts: { seed, female, coat, holdGlass }
 */
export function createHuman(variant = 'survivor', opts = {}) {
  const seed = opts.seed ?? 1;
  const rand = mulberry32(seed * 9301 + 49297);
  const spec = specFor(variant, opts, rand);
  const { geo, joints, measured } = buildBody(spec, rand);

  const root = new THREE.Group();
  root.name = `human:${variant}`;
  const bones = BONE_NAMES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  bones.forEach((b, i) => {
    const p = PARENT[i];
    const j = joints[i];
    if (p < 0) b.position.set(j[0], j[1], j[2]);
    else { const q = joints[p]; b.position.set(j[0] - q[0], j[1] - q[1], j[2] - q[2]); bones[p].add(b); }
  });
  const mesh = new THREE.SkinnedMesh(geo, materials());
  mesh.add(bones[HIPS]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);
  root.add(mesh);

  // Wine glass held in the right hand (child of the hand bone, stays upright with the pose)
  if (spec.glass) {
    materials();
    const g = new THREE.Group();
    const prof = [[0, 0], [0.032, 0], [0.034, 0.004], [0.004, 0.008], [0.003, 0.1], [0.012, 0.106], [0.036, 0.13], [0.042, 0.165], [0.038, 0.2], [0.036, 0.205]].map(([x, y]) => new THREE.Vector2(x, y));
    const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), glassMat);
    const wine = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.112], [0.014, 0.112], [0.034, 0.132], [0.039, 0.152], [0, 0.152]].map(([x, y]) => new THREE.Vector2(x, y)), 18), wineMat);
    glass.renderOrder = 3; wine.renderOrder = 2;
    g.add(wine, glass);
    g.position.set(0.0, -0.165, 0.045);
    g.scale.setScalar(0.92);
    bones[HD_R].add(g);
  }

  const restHipY = bones[HIPS].position.y;
  const st = { act: 'idle', prev: 'idle', ab: 1, walkW: 0, run: 0, phase: rand() * TAU };
  const poseA = new Float32Array(NB * 3), poseB = new Float32Array(NB * 3), walk = new Float32Array(NB * 3);
  const holdGlass = !!spec.glass;
  const mouthLocal = new THREE.Vector3(0, (1.586 - 1.545) * (HUMAN_HEIGHT / measured), 0.1 * (HUMAN_HEIGHT / measured));
  const seedF = (seed % 97) * 0.37;

  function update(dt, speed = 0, t = 0) {
    st.walkW = damp(st.walkW, clamp(speed / 1.1, 0, 1), 7, dt);
    st.run = damp(st.run, clamp((speed - 2.3) / 1.6, 0, 1), 4, dt);
    const stride = 1.35 + st.run * 0.9;
    st.phase = (st.phase + dt * (speed / stride) * TAU) % (TAU * 1000);
    st.ab = Math.min(1, st.ab + dt * 2.2);
    poseInto(poseA, st.prev, t, seedF, holdGlass);
    poseInto(poseB, st.act, t, seedF, holdGlass);
    walkInto(walk, st.phase, st.run);
    const ab = st.ab * st.ab * (3 - 2 * st.ab);
    const w = st.walkW;
    for (let b = 0; b < NB; b++) {
      const keepArm = holdGlass && (b === UA_R || b === FA_R || b === HD_R);
      for (let k = 0; k < 3; k++) {
        const i = b * 3 + k;
        const base = poseA[i] + (poseB[i] - poseA[i]) * ab;
        out[i] = keepArm ? base : base + (walk[i] - base) * w;
      }
      bones[b].rotation.set(out[b * 3], out[b * 3 + 1], out[b * 3 + 2]);
    }
    bones[HIPS].position.y = restHipY + w * (0.022 * Math.cos(st.phase * 2) - 0.012) - (st.act === 'warmHands' ? 0.02 * ab : 0) - (st.act === 'crank' ? 0.05 * ab : 0);
  }
  const out = new Float32Array(NB * 3);

  function setAction(name) {
    if (name === st.act) return;
    st.prev = st.act;
    st.act = name;
    st.ab = 0;
  }

  function mouthWorld(v = new THREE.Vector3()) {
    v.copy(mouthLocal);
    bones[HEAD].updateWorldMatrix(true, false);
    return bones[HEAD].localToWorld(v);
  }

  update(0, 0, 0);
  return { root, height: HUMAN_HEIGHT, measuredHeight: measured, mesh, bones, update, setAction, mouthWorld, variant };
}

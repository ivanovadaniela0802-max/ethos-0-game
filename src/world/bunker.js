// Ending A — Sector 0: the opulent double-height underground sanctuary (28 m × 24 m × 7.8 m)
// positioned at world (200, 0, 200). Static geometry is batched per material to keep draw calls low.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from '../core/merge.js';
import { M } from '../core/materials.js';
import { TEX, worldUV, makeArtTexture } from '../core/textures.js';
import { mulberry32 } from '../core/util.js';

const OX = 200, OZ = 200;
const W = 28, D = 24, H = 7.8, WT = 0.35;
const IX = W / 2 - WT / 2; // 13.825 inner wall face (x)
const IZ = D / 2 - WT / 2; // 11.825 inner wall face (z)
const MEZ_Y = 4.0, MEZ_T = 0.28, MEZ_TOP = MEZ_Y + MEZ_T / 2;
const MEZ_EDGE_Z = -IZ + 4.4; // -7.425
const MEZ_EDGE_X = IX - 4.2; // 9.625
const PR = 0.35; // player radius used to expand colliders

// ---------------------------------------------------------------------------
// Geometry batching: merge static pieces per material (non-indexed, pos/normal/uv only)
// ---------------------------------------------------------------------------
class Batch {
  constructor() { this.map = new Map(); }
  add(geo, mat, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], tile = null } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    const m4 = new THREE.Matrix4().compose(
      new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale),
    );
    g.applyMatrix4(m4);
    if (tile) worldUV(g, tile, OX, 0, OZ);
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    }
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
    return g;
  }
  build(parent) {
    for (const [mat, list] of this.map) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      parent.add(mesh);
    }
    this.map.clear();
  }
}

function rodGeo(a, b, r, seg = 10) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r, r, len, seg);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  geo.applyQuaternion(q);
  geo.translate(a.x + dir.x / 2, a.y + dir.y / 2, a.z + dir.z / 2);
  return geo;
}

function arcShape(r0, r1, a0, a1, seg = 40) {
  const s = new THREE.Shape();
  for (let i = 0; i <= seg; i++) {
    const a = a0 + (a1 - a0) * (i / seg);
    if (i === 0) s.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    else s.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
  }
  for (let i = seg; i >= 0; i--) {
    const a = a0 + (a1 - a0) * (i / seg);
    s.lineTo(Math.cos(a) * r0, Math.sin(a) * r0);
  }
  s.closePath();
  return s;
}

function plaqueTexture(text) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#121214'; ctx.fillRect(0, 0, c.width, c.height);
  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, '#f3d79a'); g.addColorStop(0.5, '#c79b52'); g.addColorStop(1, '#8e6a32');
  ctx.fillStyle = g;
  ctx.font = '500 78px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2 + 4);
  ctx.strokeStyle = '#c79b52'; ctx.lineWidth = 3; ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const angleLerp = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
};

// ---------------------------------------------------------------------------
export function buildBunker(scene, { createHuman } = {}) {
  const group = new THREE.Group();
  group.name = 'Sector0';
  group.position.set(OX, 0, OZ);
  const B = new Batch();
  const rand = mulberry32(2024);

  const localCols = [];
  const colliders = [];
  const addCol = (x0, x1, z0, z1) => {
    localCols.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
    colliders.push({ minX: OX + x0 - PR, maxX: OX + x1 + PR, minZ: OZ + z0 - PR, maxZ: OZ + z1 + PR });
  };
  const box = (w, h, d, mat, x, y, z, tile = null, rot = [0, 0, 0]) =>
    B.add(new THREE.BoxGeometry(w, h, d), mat, { pos: [x, y, z], rot, tile });

  // Unique materials -------------------------------------------------------
  const matPlaster = new THREE.MeshStandardMaterial({ color: 0xf1ece4, roughness: 0.7 });
  const matCove = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.85) });
  const matCrystal = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xffe6bf, emissiveIntensity: 1.4, roughness: 0.05, metalness: 0.1,
  });
  const matAmber = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.85, 0.32) });
  const matBottle = new THREE.MeshStandardMaterial({ color: 0x142217, roughness: 0.12, metalness: 0.25, emissive: 0x1d0d03, emissiveIntensity: 0.6 });
  const matBottleRed = new THREE.MeshStandardMaterial({ color: 0x3a0d10, roughness: 0.12, metalness: 0.25, emissive: 0x220604, emissiveIntensity: 0.6 });
  const matEmber = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.75, 0.2) });
  const matFireBox = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 });
  const matPoolTile = new THREE.MeshStandardMaterial({ color: 0x2aa7ad, emissive: 0x0b5b62, emissiveIntensity: 0.55, roughness: 0.35 });
  const matLeaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  const matBark = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.92 });
  const matSoil = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 1 });
  const matScreenRed = new THREE.MeshStandardMaterial({ color: 0x220405, emissive: 0xff1a1a, emissiveIntensity: 1.6, roughness: 0.3 });
  const matLedRed = new THREE.MeshStandardMaterial({ color: 0x300404, emissive: 0xff2020, emissiveIntensity: 2.0 });
  const matSteelGate = new THREE.MeshStandardMaterial({ color: 0x23272d, metalness: 0.85, roughness: 0.32 });
  const matDomeBlack = new THREE.MeshStandardMaterial({ color: 0x121316, metalness: 0.6, roughness: 0.3 });

  // 1. Floor (veined marble, 3 m tiles) with a sunken pool cut-out ----------
  const POOL = { x0: -3.1, x1: 3.1, z0: -4.6, z1: -0.4 };
  {
    const fs = new THREE.Shape();
    fs.moveTo(-W / 2, -D / 2); fs.lineTo(W / 2, -D / 2); fs.lineTo(W / 2, D / 2); fs.lineTo(-W / 2, D / 2); fs.closePath();
    const hole = new THREE.Path();
    // Shape y maps to world -z after rotateX(-PI/2)
    hole.moveTo(POOL.x0, -POOL.z1); hole.lineTo(POOL.x1, -POOL.z1); hole.lineTo(POOL.x1, -POOL.z0); hole.lineTo(POOL.x0, -POOL.z0); hole.closePath();
    fs.holes.push(hole);
    const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.2, bevelEnabled: false });
    fg.rotateX(-Math.PI / 2);
    fg.translate(0, -0.2, 0);
    B.add(fg, M.marble, { tile: 3.0 });
    // Black marble border inlay band around the room
    [[0, -IZ + 0.6, W - 1.2, 0.12], [0, IZ - 0.6, W - 1.2, 0.12], [-IX + 0.6, 0, 0.12, D - 1.2], [IX - 0.6, 0, 0.12, D - 1.2]].forEach(([x, z, w, d]) => {
      box(w, 0.006, d, M.brass, x, 0.003, z);
    });
  }

  // 2. Ceiling with warm light coves -----------------------------------------
  box(W, 0.2, D, matPlaster, 0, H + 0.1, 0);
  [-7.5, 0, 7.5].forEach((cx) => {
    box(1.4, 0.06, D - 5, matCove, cx, H - 0.03, 1.5);
    box(1.6, 0.04, D - 4.8, M.brass, cx, H - 0.065, 1.5);
  });
  box(W - 1, 0.05, 0.9, matCove, 0, H - 0.03, -IZ + 0.6);

  // 3. Fluted walnut walls with brushed brass inlays --------------------------
  box(W, H, WT, M.walnutFluted, 0, H / 2, -D / 2, 2.5);
  box(W, H, WT, M.walnutFluted, 0, H / 2, D / 2, 2.5);
  box(WT, H, D, M.walnutFluted, -W / 2, H / 2, 0, 2.5);
  box(WT, H, D, M.walnutFluted, W / 2, H / 2, 0, 2.5);
  for (let x = -12.5; x <= 12.5; x += 2.5) {
    if (Math.abs(x) > 5.8) box(0.05, H - 0.6, 0.03, M.brass, x, H / 2, -IZ + 0.015);
    if (Math.abs(x) > 2.2) box(0.05, H - 0.6, 0.03, M.brass, x, H / 2, IZ - 0.015);
  }
  for (let z = -10; z <= 10; z += 2.5) {
    if (!(z > -2.5 && z < 4.5)) box(0.03, H - 0.6, 0.05, M.brass, -IX + 0.015, H / 2, z);
    if (!(z > -2.5 && z < 4.5)) box(0.03, H - 0.6, 0.05, M.brass, IX - 0.015, H / 2, z);
  }
  // Skirting (black marble) and brass datum band above the mezzanine
  box(W - 0.7, 0.16, 0.04, M.marbleDark, 0, 0.08, -IZ + 0.02);
  box(W - 0.7, 0.16, 0.04, M.marbleDark, 0, 0.08, IZ - 0.02);
  box(0.04, 0.16, D - 0.7, M.marbleDark, -IX + 0.02, 0.08, 0);
  box(0.04, 0.16, D - 0.7, M.marbleDark, IX - 0.02, 0.08, 0);
  box(W - 0.7, 0.05, 0.04, M.brass, 0, 5.4, -IZ + 0.03);
  box(W - 0.7, 0.05, 0.04, M.brass, 0, 5.4, IZ - 0.03);
  box(0.04, 0.05, D - 0.7, M.brass, -IX + 0.03, 5.4, 0);
  box(0.04, 0.05, D - 0.7, M.brass, IX - 0.03, 5.4, 0);

  // 4. Fluted marble columns with brass capitals ------------------------------
  const COLS = [[-8.5, -5.5], [8.5, -5.5], [-8.5, 5.5], [8.5, 5.5]];
  {
    const colGeo = new THREE.CylinderGeometry(0.42, 0.46, H - 0.9, 64, 1);
    const p = colGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 0.01) continue;
      const a = Math.atan2(z, x);
      const k = 1 - 0.045 * Math.pow(0.5 + 0.5 * Math.cos(a * 20), 2);
      p.setX(i, (x / r) * r * k); p.setZ(i, (z / r) * r * k);
    }
    colGeo.computeVertexNormals();
    COLS.forEach(([cx, cz]) => {
      B.add(colGeo.clone(), M.marble, { pos: [cx, (H - 0.9) / 2 + 0.45, cz] });
      B.add(new THREE.CylinderGeometry(0.5, 0.56, 0.3, 40), M.brass, { pos: [cx, 0.15, cz] });
      B.add(new THREE.CylinderGeometry(0.47, 0.5, 0.12, 40), M.brass, { pos: [cx, 0.36, cz] });
      B.add(new THREE.CylinderGeometry(0.6, 0.44, 0.34, 40), M.brass, { pos: [cx, H - 0.28, cz] });
      B.add(new THREE.CylinderGeometry(0.66, 0.66, 0.1, 40), M.brass, { pos: [cx, H - 0.06, cz] });
      B.add(new THREE.TorusGeometry(0.44, 0.03, 8, 40), M.brass, { pos: [cx, MEZ_Y, cz], rot: [Math.PI / 2, 0, 0] });
      addCol(cx - 0.56, cx + 0.56, cz - 0.56, cz + 0.56);
    });
  }

  // 5. Grand multi-ring brass chandelier with crystal drops ------------------
  const chandelier = new THREE.Group();
  chandelier.position.set(0, 0, 0);
  {
    const crystals = [];
    const drop = new THREE.OctahedronGeometry(0.045, 0);
    const rings = [[2.7, 6.55], [2.05, 6.2], [1.4, 5.85], [0.75, 5.5]];
    B.add(new THREE.CylinderGeometry(0.035, 0.035, H - 5.4, 10), M.brass, { pos: [0, (H + 5.4) / 2, 0] });
    B.add(new THREE.CylinderGeometry(0.4, 0.25, 0.14, 24), M.brass, { pos: [0, H - 0.07, 0] });
    B.add(new THREE.SphereGeometry(0.16, 20, 14), M.brass, { pos: [0, 5.3, 0] });
    rings.forEach(([r, y], ri) => {
      B.add(new THREE.TorusGeometry(r, 0.05, 10, 72), M.brass, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] });
      B.add(new THREE.TorusGeometry(r, 0.018, 6, 72), matCove, { pos: [0, y - 0.05, 0], rot: [Math.PI / 2, 0, 0] });
      // Radial spokes back to the stem
      const spokes = 6 + ri * 2;
      for (let s = 0; s < spokes; s++) {
        const a = (s / spokes) * Math.PI * 2;
        B.add(rodGeo(new THREE.Vector3(0, y + 0.25, 0), new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), 0.012, 6), M.brass);
      }
      const n = Math.round((r * Math.PI * 2) / 0.2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const strand = 1 + Math.floor(rand() * 3);
        for (let k = 0; k < strand; k++) {
          const g = drop.clone();
          g.scale(1, 2.3, 1);
          g.translate(Math.cos(a) * r, y - 0.1 - k * 0.16 - rand() * 0.04, Math.sin(a) * r);
          crystals.push(g);
        }
      }
    });
    // Central cascade
    for (let i = 0; i < 40; i++) {
      const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * 0.5;
      const g = drop.clone(); g.scale(1.2, 2.6, 1.2);
      g.translate(Math.cos(a) * rr, 5.2 - rand() * 0.6, Math.sin(a) * rr);
      crystals.push(g);
    }
    const crystalMesh = new THREE.Mesh(mergeGeometries(crystals, false), matCrystal);
    chandelier.add(crystalMesh);
  }
  group.add(chandelier);

  // 6. Glass mezzanine (N, W, E) at y = 4.0 with brass handrails --------------
  box(W - 0.7, MEZ_T, 4.4, M.marble, 0, MEZ_Y, -IZ + 2.2, 3.0);
  const sideLen = IZ - MEZ_EDGE_Z;
  const sideCz = (IZ + MEZ_EDGE_Z) / 2;
  box(4.2, MEZ_T, sideLen, M.marble, -IX + 2.1, MEZ_Y, sideCz, 3.0);
  box(4.2, MEZ_T, sideLen, M.marble, IX - 2.1, MEZ_Y, sideCz, 3.0);
  // Brass fascia bands
  box(2 * MEZ_EDGE_X, 0.3, 0.04, M.brass, 0, MEZ_Y, MEZ_EDGE_Z + 0.02);
  box(0.04, 0.3, sideLen, M.brass, -MEZ_EDGE_X - 0.02, MEZ_Y, sideCz);
  box(0.04, 0.3, sideLen, M.brass, MEZ_EDGE_X + 0.02, MEZ_Y, sideCz);
  // Soffit downlights
  for (let x = -12; x <= 12; x += 2) B.add(new THREE.CircleGeometry(0.07, 16), matCove, { pos: [x, MEZ_Y - MEZ_T / 2 - 0.005, -9.6], rot: [Math.PI / 2, 0, 0] });
  for (let z = -5; z <= 10; z += 2.5) {
    B.add(new THREE.CircleGeometry(0.07, 16), matCove, { pos: [-11.7, MEZ_Y - MEZ_T / 2 - 0.005, z], rot: [Math.PI / 2, 0, 0] });
    B.add(new THREE.CircleGeometry(0.07, 16), matCove, { pos: [11.7, MEZ_Y - MEZ_T / 2 - 0.005, z], rot: [Math.PI / 2, 0, 0] });
  }
  // Glass balustrades + handrails
  const railY = MEZ_TOP + 1.05;
  const balustrade = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const ry = -Math.atan2(z1 - z0, x1 - x0);
    B.add(new THREE.BoxGeometry(len, 1.0, 0.02), M.glass, { pos: [cx, MEZ_TOP + 0.52, cz], rot: [0, ry, 0] });
    B.add(rodGeo(new THREE.Vector3(x0, railY, z0), new THREE.Vector3(x1, railY, z1), 0.03, 12), M.brass);
    B.add(new THREE.BoxGeometry(len, 0.05, 0.05), M.brass, { pos: [cx, MEZ_TOP + 0.03, cz], rot: [0, ry, 0] });
  };
  balustrade(-MEZ_EDGE_X, MEZ_EDGE_Z, MEZ_EDGE_X, MEZ_EDGE_Z);
  balustrade(-MEZ_EDGE_X, MEZ_EDGE_Z, -MEZ_EDGE_X, IZ - 0.05);
  balustrade(MEZ_EDGE_X, MEZ_EDGE_Z, MEZ_EDGE_X, 10.55);
  // Slim brass-clad posts under the mezzanine corners
  [[-MEZ_EDGE_X, MEZ_EDGE_Z], [MEZ_EDGE_X, MEZ_EDGE_Z]].forEach(([x, z]) => {
    B.add(new THREE.CylinderGeometry(0.09, 0.09, MEZ_Y - MEZ_T / 2, 16), M.brass, { pos: [x, (MEZ_Y - MEZ_T / 2) / 2, z] });
    addCol(x - 0.12, x + 0.12, z - 0.12, z + 0.12);
  });

  // Stair: south wall, rising east from x 4.6 (floor) to the east mezzanine
  {
    const steps = 20, run = (MEZ_EDGE_X - 4.6) / steps, rise = MEZ_TOP / steps;
    const zc = IZ - 0.55;
    for (let i = 0; i < steps; i++) {
      const x = 4.6 + (i + 0.5) * run, y = (i + 1) * rise;
      box(run + 0.02, 0.05, 1.05, M.walnut, x, y - 0.025, zc, 2.5);
      box(run, 0.012, 1.0, matCove, x - run * 0.45, y - 0.06, zc);
    }
    const len = Math.hypot(MEZ_EDGE_X - 4.6, MEZ_TOP);
    const ang = Math.atan2(MEZ_TOP, MEZ_EDGE_X - 4.6);
    B.add(new THREE.BoxGeometry(len, 0.16, 1.05), M.marbleDark, { pos: [4.6 + (MEZ_EDGE_X - 4.6) / 2, MEZ_TOP / 2 - 0.16, zc], rot: [0, 0, ang] });
    // Balusters + sloped brass handrail along the open side
    const zr = zc - 0.55;
    for (let i = 0; i <= steps; i += 4) {
      const x = 4.6 + i * run, y = i * rise;
      B.add(new THREE.CylinderGeometry(0.018, 0.018, 1.0, 8), M.brass, { pos: [x, y + 0.5, zr] });
    }
    B.add(rodGeo(new THREE.Vector3(4.6, 1.0, zr), new THREE.Vector3(MEZ_EDGE_X, MEZ_TOP + 1.0, zr), 0.03, 12), M.brass);
    addCol(4.4, MEZ_EDGE_X + 0.2, IZ - 1.15, IZ);
  }

  // 7. Alpine daylight window (north wall, under the mezzanine) --------------
  {
    const wz = -IZ;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(10.2, 3.2),
      new THREE.MeshBasicMaterial({ map: TEX.alpine, color: new THREE.Color(1.45, 1.45, 1.45), fog: false }),
    );
    screen.position.set(0, 1.95, wz + 0.04);
    group.add(screen);
    box(10.6, 0.14, 0.12, M.brass, 0, 3.6, wz + 0.07);
    box(10.6, 0.14, 0.12, M.brass, 0, 0.3, wz + 0.07);
    [-5.23, -2.55, 0, 2.55, 5.23].forEach((x) => box(0.1, 3.4, 0.12, M.brass, x, 1.95, wz + 0.07));
    box(10.8, 0.06, 0.4, M.marbleDark, 0, 0.24, wz + 0.2);
  }

  // 8. Sunken reflection pool + travertine rim + stepping stones + indoor trees
  const waterNormal = TEX.waterNormal.clone();
  waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.repeat.set(2.5, 1.7);
  waterNormal.needsUpdate = true;
  const matWater = new THREE.MeshStandardMaterial({
    color: 0x1b8f97, emissive: 0x0c5f68, emissiveIntensity: 0.6, normalMap: waterNormal,
    normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.04, metalness: 0.15, envMapIntensity: 1.5,
    transparent: true, opacity: 0.9,
  });
  {
    const pw = POOL.x1 - POOL.x0, pd = POOL.z1 - POOL.z0, pcz = (POOL.z0 + POOL.z1) / 2;
    const depth = 0.55;
    box(pw, 0.04, pd, matPoolTile, 0, -depth, pcz);
    box(pw, depth, 0.04, matPoolTile, 0, -depth / 2, POOL.z0 + 0.02);
    box(pw, depth, 0.04, matPoolTile, 0, -depth / 2, POOL.z1 - 0.02);
    box(0.04, depth, pd, matPoolTile, POOL.x0 + 0.02, -depth / 2, pcz);
    box(0.04, depth, pd, matPoolTile, POOL.x1 - 0.02, -depth / 2, pcz);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), matWater);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.12, pcz);
    group.add(water);
    // Travertine coping
    const c = 0.32;
    box(pw + 2 * c, 0.04, c, M.travertine, 0, 0.02, POOL.z0 - c / 2, 2.5);
    box(pw + 2 * c, 0.04, c, M.travertine, 0, 0.02, POOL.z1 + c / 2, 2.5);
    box(c, 0.04, pd, M.travertine, POOL.x0 - c / 2, 0.02, pcz, 2.5);
    box(c, 0.04, pd, M.travertine, POOL.x1 + c / 2, 0.02, pcz, 2.5);
    [-1.7, -0.55, 0.6, 1.75].forEach((sx, i) => box(0.78, depth + 0.03, 0.78, M.travertine, sx, -depth / 2 + 0.015, pcz + (i % 2 ? 0.25 : -0.25), 2.5));
    addCol(POOL.x0 - c, POOL.x1 + c, POOL.z0 - c, POOL.z1 + c);

    // Planters + sculptural indoor trees
    [[-4.4, pcz], [4.4, pcz]].forEach(([px, pz], ti) => {
      box(1.4, 0.75, 1.4, M.travertine, px, 0.375, pz, 2.5);
      box(1.24, 0.02, 1.24, matSoil, px, 0.74, pz);
      addCol(px - 0.7, px + 0.7, pz - 0.7, pz + 0.7);
      const tr = mulberry32(91 + ti * 17);
      const lean = ti === 0 ? 1 : -1;
      const trunkPts = [
        new THREE.Vector3(px, 0.72, pz),
        new THREE.Vector3(px + lean * 0.12, 1.6, pz + 0.05),
        new THREE.Vector3(px - lean * 0.08, 2.5, pz - 0.06),
        new THREE.Vector3(px + lean * 0.18, 3.3, pz + 0.04),
      ];
      const trunk = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 24, 0.09, 10, false), matBark);
      group.add(trunk);
      const blobs = [];
      const tips = [];
      for (let b = 0; b < 5; b++) {
        const a = (b / 5) * Math.PI * 2 + tr();
        const from = trunkPts[2].clone().lerp(trunkPts[3], tr() * 0.8);
        const to = new THREE.Vector3(px + Math.cos(a) * (0.7 + tr() * 0.5), from.y + 0.5 + tr() * 0.6, pz + Math.sin(a) * (0.7 + tr() * 0.5));
        const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 0.15, 0));
        group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, mid, to]), 10, 0.035, 6, false), matBark));
        tips.push(to);
      }
      tips.push(trunkPts[3].clone().add(new THREE.Vector3(0, 0.6, 0)));
      const col = new THREE.Color();
      tips.forEach((tip, i) => {
        for (let k = 0; k < 3; k++) {
          let g = new THREE.IcosahedronGeometry(0.42 + tr() * 0.28, 2);
          g.deleteAttribute('uv'); g.deleteAttribute('normal');
          g = mergeVertices(g);
          const p = g.attributes.position;
          for (let v = 0; v < p.count; v++) {
            const x = p.getX(v), y = p.getY(v), z = p.getZ(v);
            const n = 1 + 0.22 * Math.sin(x * 9.1 + y * 5.3) * Math.cos(z * 7.7 - y * 3.1) + 0.1 * Math.sin(x * 23 + z * 19);
            p.setXYZ(v, x * n, y * n * 0.62, z * n);
          }
          g.translate(tip.x + (tr() - 0.5) * 0.5, tip.y + (k - 1) * 0.22 + (tr() - 0.5) * 0.2, tip.z + (tr() - 0.5) * 0.5);
          g.computeVertexNormals();
          col.setHSL(0.27 + tr() * 0.06, 0.38 + tr() * 0.15, 0.2 + tr() * 0.1 + k * 0.03);
          const colors = new Float32Array(p.count * 3);
          for (let v = 0; v < p.count; v++) { colors[v * 3] = col.r; colors[v * 3 + 1] = col.g; colors[v * 3 + 2] = col.b; }
          g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
          blobs.push(g);
        }
        if (i > 6) return;
      });
      group.add(new THREE.Mesh(mergeGeometries(blobs, false), matLeaf));
    });
  }

  // 9. Cream velvet curved lounge + black marble table + linear fireplace ---
  const LX = -9.2, LZ = 1.0;
  {
    const a0 = -1.95, a1 = 1.95;
    const seat = new THREE.ExtrudeGeometry(arcShape(1.55, 2.3, a0, a1, 48), { depth: 0.26, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3, curveSegments: 48 });
    seat.rotateX(-Math.PI / 2);
    B.add(seat, M.velvet, { pos: [LX, 0.16, LZ] });
    const back = new THREE.ExtrudeGeometry(arcShape(2.2, 2.5, a0, a1, 48), { depth: 0.5, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 3, curveSegments: 48 });
    back.rotateX(-Math.PI / 2);
    B.add(back, M.velvet, { pos: [LX, 0.36, LZ] });
    const plinth = new THREE.ExtrudeGeometry(arcShape(1.65, 2.4, a0, a1, 48), { depth: 0.12, bevelEnabled: false, curveSegments: 48 });
    plinth.rotateX(-Math.PI / 2);
    B.add(plinth, M.marbleDark, { pos: [LX, 0.0, LZ] });
    // Seat cushion seams
    for (let s = 1; s < 5; s++) {
      const a = a0 + ((a1 - a0) * s) / 5;
      B.add(new THREE.BoxGeometry(0.8, 0.02, 0.02), M.brass, { pos: [LX + Math.cos(a) * 1.92, 0.5, LZ - Math.sin(a) * 1.92], rot: [0, a, 0] });
    }
    // Round black marble coffee table
    B.add(new THREE.CylinderGeometry(0.72, 0.72, 0.06, 48), M.marbleDark, { pos: [LX - 0.1, 0.4, LZ] });
    B.add(new THREE.CylinderGeometry(0.45, 0.5, 0.37, 32), M.brass, { pos: [LX - 0.1, 0.185, LZ] });
    // Glassware + decanter
    const glassProfile = [[0, 0], [0.035, 0], [0.035, 0.005], [0.005, 0.012], [0.004, 0.09], [0.028, 0.1], [0.042, 0.14], [0.038, 0.19], [0.036, 0.2]].map(([x, y]) => new THREE.Vector2(x, y));
    const glassGeo = new THREE.LatheGeometry(glassProfile, 16);
    [[-0.35, 0.2], [0.2, -0.3], [0.3, 0.32]].forEach(([gx, gz]) => B.add(glassGeo.clone(), M.glass, { pos: [LX - 0.1 + gx, 0.43, LZ + gz] }));
    const decProfile = [[0, 0], [0.09, 0], [0.1, 0.05], [0.1, 0.16], [0.05, 0.24], [0.025, 0.3], [0.028, 0.33], [0, 0.33]].map(([x, y]) => new THREE.Vector2(x, y));
    B.add(new THREE.LatheGeometry(decProfile, 20), M.glass, { pos: [LX - 0.2, 0.43, LZ - 0.05] });
    B.add(new THREE.CylinderGeometry(0.085, 0.085, 0.1, 20), matAmber, { pos: [LX - 0.2, 0.5, LZ - 0.05] });
    addCol(LX - 1.0, LX + 2.6, LZ - 2.55, LZ + 2.55);
  }
  // Fireplace on the west wall (book-matched black marble feature wall)
  const flames = [];
  {
    const fx = -IX;
    box(0.04, 3.8, 5.4, M.marbleDark, fx + 0.02, 1.9, LZ, 3.0);
    box(0.7, 1.25, 4.4, M.marbleDark, fx + 0.35, 0.625, LZ, 3.0);
    box(0.02, 0.5, 3.5, matFireBox, fx + 0.71, 0.82, LZ);
    box(0.06, 0.04, 3.4, matEmber, fx + 0.68, 0.6, LZ);
    box(0.74, 0.03, 4.44, M.brass, fx + 0.35, 1.265, LZ);
    box(0.012, 0.52, 3.5, M.glass, fx + 0.73, 0.82, LZ);
    const flameMat = new THREE.MeshBasicMaterial({
      map: TEX.fireGlow, color: 0xffa858, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    for (let i = 0; i < 8; i++) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.5), flameMat);
      f.rotation.y = Math.PI / 2;
      f.position.set(fx + 0.66 - (i % 2) * 0.05, 0.8, LZ - 1.5 + i * 0.43);
      group.add(f);
      flames.push({ mesh: f, phase: rand() * 10 });
    }
    addCol(fx, fx + 0.75, LZ - 2.2, LZ + 2.2);
  }

  // 10. Backlit amber wine wall + bar counter (east) -------------------------
  const BX = 9.5, BZ = 1.0;
  {
    box(1.1, 1.05, 5.2, M.marbleDark, BX, 0.525, BZ, 3.0);
    box(1.3, 0.07, 5.4, M.marble, BX, 1.085, BZ, 3.0);
    box(0.02, 0.06, 5.0, matCove, BX - 0.56, 0.15, BZ);
    box(0.03, 0.9, 5.2, M.brass, BX - 0.56, 0.6, BZ);
    [-1.8, -0.6, 0.6, 1.8].forEach((sz) => {
      B.add(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 12), M.brass, { pos: [BX - 1.0, 0.36, BZ + sz] });
      B.add(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 24), M.brass, { pos: [BX - 1.0, 0.015, BZ + sz] });
      B.add(new THREE.CylinderGeometry(0.22, 0.2, 0.09, 24), M.velvet, { pos: [BX - 1.0, 0.76, BZ + sz] });
    });
    addCol(BX - 1.25, BX + 0.65, BZ - 2.7, BZ + 2.7);

    const wx = IX;
    box(0.06, 3.3, 5.0, matAmber, wx - 0.04, 1.95, BZ);
    box(0.4, 3.5, 0.08, M.brass, wx - 0.2, 1.95, BZ - 2.54);
    box(0.4, 3.5, 0.08, M.brass, wx - 0.2, 1.95, BZ + 2.54);
    const bottleProfile = [[0, 0], [0.036, 0], [0.037, 0.02], [0.037, 0.2], [0.03, 0.235], [0.014, 0.26], [0.012, 0.31], [0.014, 0.32], [0, 0.32]].map(([x, y]) => new THREE.Vector2(x, y));
    const bottleGeo = new THREE.LatheGeometry(bottleProfile, 10);
    const green = [], red = [];
    for (let s = 0; s < 5; s++) {
      const sy = 0.45 + s * 0.62;
      box(0.36, 0.04, 5.0, M.brass, wx - 0.22, sy, BZ);
      for (let z = BZ - 2.4; z <= BZ + 2.4; z += 0.105) {
        if (rand() < 0.08) continue;
        const g = bottleGeo.clone();
        g.translate(wx - 0.22 + (rand() - 0.5) * 0.06, sy + 0.02, z);
        (rand() < 0.45 ? red : green).push(g);
      }
    }
    if (green.length) group.add(new THREE.Mesh(mergeGeometries(green, false), matBottle));
    if (red.length) group.add(new THREE.Mesh(mergeGeometries(red, false), matBottleRed));
    addCol(wx - 0.45, wx, BZ - 2.6, BZ + 2.6);
  }

  // 11. Art gallery on the south wall with picture lights -----------------
  [[-9.4, 2.6, 1.8, 3], [-4.8, 2.6, 1.8, 8], [3.25, 1.6, 2.2, 5]].forEach(([ax, w, h, seed]) => {
    const z = IZ;
    box(w + 0.16, h + 0.16, 0.06, M.brass, ax, 2.4, z - 0.03);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: makeArtTexture(seed), roughness: 0.75 }));
    art.position.set(ax, 2.4, z - 0.065);
    art.rotation.y = Math.PI;
    group.add(art);
    box(w * 0.6, 0.05, 0.14, M.brass, ax, 2.4 + h / 2 + 0.25, z - 0.1);
    box(w * 0.55, 0.01, 0.05, matCove, ax, 2.4 + h / 2 + 0.22, z - 0.14);
  });

  // 12. Locked red biometric exit gate (south wall centre) ------------------
  const gateLeds = [];
  let scanLine = null;
  {
    const z = IZ;
    box(0.22, 3.3, 0.3, matSteelGate, -1.6, 1.65, z - 0.15);
    box(0.22, 3.3, 0.3, matSteelGate, 1.6, 1.65, z - 0.15);
    box(3.42, 0.3, 0.3, matSteelGate, 0, 3.15, z - 0.15);
    box(2.98, 3.0, 0.05, M.glass, 0, 1.5, z - 0.12);
    box(0.04, 3.0, 0.08, M.brass, 0, 1.5, z - 0.12);
    box(2.98, 0.04, 0.06, M.brass, 0, 1.0, z - 0.12);
    const ledGeo = [new THREE.BoxGeometry(0.04, 3.0, 0.02), new THREE.BoxGeometry(0.04, 3.0, 0.02), new THREE.BoxGeometry(3.0, 0.04, 0.02)];
    [[-1.48, 1.5], [1.48, 1.5], [0, 3.0]].forEach(([x, y], i) => {
      const led = new THREE.Mesh(ledGeo[i], matLedRed);
      led.position.set(x, y, z - 0.31);
      group.add(led);
      gateLeds.push(led);
    });
    // Biometric scanner panel beside the gate
    box(0.34, 0.5, 0.06, matSteelGate, 2.15, 1.35, z - 0.03);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.32), matScreenRed);
    screen.position.set(2.15, 1.38, z - 0.065);
    screen.rotation.y = Math.PI;
    group.add(screen);
    scanLine = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.012), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 0.4, 0.4) }));
    scanLine.position.set(2.15, 1.38, z - 0.068);
    scanLine.rotation.y = Math.PI;
    group.add(scanLine);
    // Plaque above
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.5), new THREE.MeshStandardMaterial({ map: plaqueTexture('СЕКТОР 0 · SECTOR 0'), roughness: 0.4, metalness: 0.3 }));
    plaque.position.set(0, 3.75, z - 0.02);
    plaque.rotation.y = Math.PI;
    group.add(plaque);
  }

  // 13. Security camera domes tracking the player ---------------------------
  const domes = [];
  [
    [-11.2, MEZ_Y - MEZ_T / 2, -3], [11.2, MEZ_Y - MEZ_T / 2, 5], [0, MEZ_Y - MEZ_T / 2, -9.0],
    [-5, H, 8.5], [5.5, H, 8.5], [6, H, -3.5],
  ].forEach(([x, y, z]) => {
    B.add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 24), matDomeBlack, { pos: [x, y - 0.02, z] });
    B.add(new THREE.SphereGeometry(0.17, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.glass, { pos: [x, y - 0.04, z] });
    const eye = new THREE.Group();
    eye.position.set(x, y - 0.12, z);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), matDomeBlack);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.06, 14), M.darkGlass);
    lens.rotation.x = Math.PI / 2; lens.position.z = 0.09;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), matLedRed);
    led.position.set(0.05, 0.04, 0.07);
    eye.add(body, lens, led);
    group.add(eye);
    domes.push(eye);
  });

  // 14. Lights (6 point lights, no shadows) ---------------------------------
  const lights = [];
  const addLight = (color, intensity, dist, x, y, z) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    l.castShadow = false;
    l.userData.base = intensity;
    group.add(l);
    lights.push(l);
    return l;
  };
  addLight(0xffdcae, 75, 34, 0, 5.0, 0);
  addLight(0xcfe4ff, 26, 16, 0, 2.2, -9.6);
  const fireLight = addLight(0xff8a3c, 14, 10, -IX + 1.4, 1.0, LZ);
  addLight(0xffa44a, 12, 10, IX - 1.6, 2.2, BZ);
  addLight(0x3fd2d6, 5, 7, 0, 0.25, -2.5);
  addLight(0xffe2b8, 32, 18, 0, 5.6, 8.0);

  B.build(group);

  // 15. Elite guests ---------------------------------------------------------
  const guests = [];
  const specs = [
    { x: -5.7, z: 3.7, partner: [-4.4, 2.7], coat: 0x2a2c31, female: false, floor: true },
    { x: -4.4, z: 2.7, partner: [-5.7, 3.7], coat: 0xe8e2d6, female: true, floor: true },
    { x: 6.2, z: 0.0, partner: [6.7, 1.8], coat: 0xb8925e, female: true, floor: true },
    { x: 6.7, z: 1.8, partner: [6.2, 0.0], coat: 0x2a2c31, female: false, floor: true },
    { x: 3.4, z: 6.4, partner: [0, -2.5], coat: 0xe8e2d6, female: false, floor: true },
    { x: -5.0, z: -8.1, y: MEZ_TOP, coat: 0x2a2c31, female: true, floor: false },
    { x: 4.6, z: -8.1, y: MEZ_TOP, coat: 0xb8925e, female: false, floor: false },
  ];
  if (typeof createHuman === 'function') {
    specs.forEach((s, i) => {
      let h = null;
      try {
        h = createHuman('elite', { seed: 700 + i * 13, coat: s.coat, holdGlass: true, female: s.female });
      } catch (e) {
        console.warn('Sector 0 guest failed to build', e);
      }
      if (!h || !h.root) return;
      h.root.position.set(s.x, s.y || 0, s.z);
      const face = s.partner ? Math.atan2(s.partner[0] - s.x, s.partner[1] - s.z) : 0;
      h.root.rotation.y = face;
      group.add(h.root);
      if (typeof h.setAction === 'function') h.setAction('drink');
      guests.push({ h, floor: s.floor, home: new THREE.Vector3(s.x, s.y || 0, s.z), face, yaw: face, mode: 'relax', calm: 10 });
    });
  }

  scene.add(group);
  setActive(false);

  // Walkable interior bounds (world), with player radius subtracted
  const bounds = { minX: OX - IX + 0.4, maxX: OX + IX - 0.4, minZ: OZ - IZ + 0.4, maxZ: OZ + IZ - 0.4 };
  const spawn = new THREE.Vector3(OX, 0, OZ + IZ - 1.6);
  const gate = new THREE.Vector3(OX, 0, OZ + IZ - 0.2);

  const blocked = (x, z) => {
    if (x < -IX + 0.5 || x > IX - 0.5 || z < -IZ + 0.5 || z > IZ - 0.5) return true;
    for (const c of localCols) {
      if (x > c.minX - 0.3 && x < c.maxX + 0.3 && z > c.minZ - 0.3 && z < c.maxZ + 0.3) return true;
    }
    return false;
  };

  let lastShun = -100;
  const setAct = (h, a) => { if (typeof h.setAction === 'function') { try { h.setAction(a); } catch (e) { /* optional */ } } };

  function update(dt, timeSec, playerPos, onShun) {
    if (!group.userData.active) return;
    const t = timeSec;
    waterNormal.offset.x = (waterNormal.offset.x + dt * 0.012) % 1;
    waterNormal.offset.y = (waterNormal.offset.y + dt * 0.007) % 1;

    // Fireplace flames + flicker
    flames.forEach((f, i) => {
      const s = 0.85 + 0.25 * Math.sin(t * 9 + f.phase) + 0.12 * Math.sin(t * 23 + i * 2.1);
      f.mesh.scale.set(1, s, 1);
      f.mesh.position.y = 0.6 + 0.25 * s;
    });
    fireLight.intensity = fireLight.userData.base * (0.85 + 0.1 * Math.sin(t * 13) + 0.07 * Math.sin(t * 29 + 1));

    // Gate LEDs + scanner pulse
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
    matLedRed.emissiveIntensity = 0.8 + pulse * 2.4;
    matScreenRed.emissiveIntensity = 0.7 + pulse * 1.4;
    if (scanLine) scanLine.position.y = 1.38 + Math.sin(t * 2.4) * 0.14;

    if (!playerPos) return;
    domes.forEach((d) => d.lookAt(playerPos.x, 1.55, playerPos.z));

    const px = playerPos.x - OX, pz = playerPos.z - OZ;
    for (const g of guests) {
      const r = g.h.root;
      let speed = 0;
      let targetYaw = g.yaw;
      if (g.floor) {
        const dx = r.position.x - px, dz = r.position.z - pz;
        const dist = Math.hypot(dx, dz) || 0.001;
        if (dist < 3.4) {
          const nx = dx / dist, nz = dz / dist, sp = 1.25;
          const mx = nx * sp * dt, mz = nz * sp * dt;
          let moved = false;
          if (!blocked(r.position.x + mx, r.position.z)) { r.position.x += mx; moved = true; }
          if (!blocked(r.position.x, r.position.z + mz)) { r.position.z += mz; moved = true; }
          if (moved) speed = sp;
          targetYaw = Math.atan2(nx, nz); // turn their back to the player
          if (g.mode !== 'shun') { g.mode = 'shun'; setAct(g.h, 'idle'); }
          g.calm = 0;
          if (t - lastShun > 4 && typeof onShun === 'function') { lastShun = t; onShun(); }
        } else {
          g.calm += dt;
          if (g.mode === 'shun' && g.calm > 2.5) { g.mode = 'relax'; setAct(g.h, 'drink'); }
          const hx = g.home.x - r.position.x, hz = g.home.z - r.position.z;
          const hd = Math.hypot(hx, hz);
          if (dist > 6.5 && g.calm > 3 && hd > 0.15) {
            const sp = 0.7;
            const mx = (hx / hd) * Math.min(hd, sp * dt), mz = (hz / hd) * Math.min(hd, sp * dt);
            if (!blocked(r.position.x + mx, r.position.z + mz)) { r.position.x += mx; r.position.z += mz; speed = sp; }
            targetYaw = Math.atan2(hx, hz);
          } else if (g.mode === 'relax' && hd <= 0.15) {
            targetYaw = g.face;
          }
        }
      } else {
        // Mezzanine observers watch the player over the glass rail
        targetYaw = Math.atan2(px - r.position.x, pz - r.position.z);
      }
      g.yaw = angleLerp(g.yaw, targetYaw, 1 - Math.exp(-5 * dt));
      r.rotation.y = g.yaw;
      try { g.h.update(dt, speed, t); } catch (e) { /* keep bunker running */ }
    }
  }

  function setActive(on) {
    // Lights stay in the scene (constant light count = no shader recompiles); only intensity changes.
    group.visible = true;
    group.userData.active = !!on;
    lights.forEach((l) => { l.intensity = on ? l.userData.base : 0; });
    group.traverse((o) => { if (o !== group && !o.isLight && o.parent === group) o.visible = !!on; });
  }

  return { group, spawn, bounds, colliders, gate, update, setActive };
}

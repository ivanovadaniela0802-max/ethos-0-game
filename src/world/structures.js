// The three faithful architectural structures + Sector 0 thermal tower and the insulated heat line.
// Proportions follow the original prototype exactly (HOGO 2.15 × 0.80 m, Grid 40 × 13.5 m,
// BDZ UIC-Y coach 24.2 × 2.72 m).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from '../core/merge.js';
import { M } from '../core/materials.js';
import { worldUV, makeSignTexture } from '../core/textures.js';
import { mesh, smooth, clamp } from '../core/util.js';

const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const sub = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

// ===========================================================================
// HOGO 2.0 — unfolding aluminium mobile shelter (2.15 × 0.80 m, 0.80 m high)
// ===========================================================================
export function buildHogo(x, z, rotY, { lights }) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const CL = 0.90, CW = 0.80, WING_L = 0.625, P = 0.04;
  const Y0 = 0.097, Y1 = Y0 + P, bodyH = 0.703;
  const halfL = CL / 2, halfW = CW / 2;

  const matHpl = new THREE.MeshStandardMaterial({ color: 0xd9cfbd, roughness: 0.6 });
  const matMattress = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.92 });
  const matPillow = new THREE.MeshStandardMaterial({ color: 0x84a99c, roughness: 0.9 });
  const matPole = new THREE.MeshStandardMaterial({ color: 0x2c4d45, metalness: 0.6, roughness: 0.35 });
  const matBrake = new THREE.MeshStandardMaterial({ color: 0xd3532e, roughness: 0.55 });
  const matTarp = new THREE.MeshStandardMaterial({
    color: 0x8fa58f, emissive: 0xffa04a, emissiveIntensity: 0.0, transparent: true, opacity: 0.0,
    side: THREE.DoubleSide, roughness: 0.6, depthWrite: false,
  });

  // --- Frame body (rises from the folded cart) ---
  const frame = new THREE.Group();
  g.add(frame);
  const alu = [];
  [-halfL + P / 2, halfL - P / 2].forEach((cx) => [-halfW + P / 2, halfW - P / 2].forEach((cz) => {
    alu.push(new RoundedBoxGeometry(P, bodyH, P, 2, 0.006).translate(cx, Y0 + bodyH / 2, cz));
  }));
  [-halfW + P / 2, halfW - P / 2].forEach((cz) => {
    alu.push(new RoundedBoxGeometry(CL, P, P, 2, 0.006).translate(0, Y0 + P / 2, cz));
    alu.push(new RoundedBoxGeometry(CL, P, P, 2, 0.006).translate(0, Y0 + bodyH - P / 2, cz));
  });
  [-halfL + P / 2, halfL - P / 2].forEach((cx) => alu.push(new RoundedBoxGeometry(P, P, CW, 2, 0.006).translate(cx, Y0 + bodyH - P / 2, 0)));
  alu.push(box(CL - 2 * P, bodyH - 2 * P, 0.012, 0, Y0 + bodyH / 2, -halfW + P / 2)); // back wall sheet
  const handle = new THREE.TorusGeometry(0.09, 0.012, 8, 20, Math.PI).rotateX(Math.PI / 2).translate(-halfL - 0.0, Y0 + bodyH - 0.05, 0).rotateZ(0);
  alu.push(handle);
  frame.add(mesh(mergeGeometries(alu), M.aluminium));

  // Caster wheels (4 × Ø75 mm) with forks and red brake pedals
  const wheelG = [], forkG = [], pedalG = [];
  [[-halfL + 0.11, -halfW + 0.09], [halfL - 0.11, -halfW + 0.09], [-halfL + 0.11, halfW - 0.09], [halfL - 0.11, halfW - 0.09]].forEach(([wx, wz]) => {
    wheelG.push(new THREE.CylinderGeometry(0.0375, 0.0375, 0.026, 20).rotateX(Math.PI / 2).translate(wx, 0.0375, wz));
    forkG.push(box(0.072, 0.008, 0.062, wx, Y0 - 0.004, wz));
    forkG.push(box(0.006, 0.05, 0.04, wx - 0.017, 0.06, wz));
    forkG.push(box(0.006, 0.05, 0.04, wx + 0.017, 0.06, wz));
    pedalG.push(box(0.04, 0.01, 0.025, wx + 0.035, 0.055, wz));
  });
  g.add(mesh(mergeGeometries(wheelG), M.rubber));
  g.add(mesh(mergeGeometries(forkG), M.steel));
  g.add(mesh(mergeGeometries(pedalG), matBrake));

  // Centre bed panel + mattress
  frame.add(mesh(box(CL, P, CW, 0, Y0 + P / 2, 0), matHpl));

  // --- Wings: unfold from vertical to flat (pivot at body edge) ---
  const wingProfileY = (s) => 0.645 * Math.pow(Math.max(0, 1 - Math.pow(s, 2.2)), 0.52);
  const wings = [];
  [-1, 1].forEach((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * halfL, Y1, 0);
    g.add(pivot);
    const bed = mesh(box(WING_L, P, CW, side * WING_L / 2, -P / 2, 0), matHpl);
    pivot.add(bed);
    // Level handle-legs at the wing ends
    const legX = side * (WING_L - 0.075);
    const legG = [];
    [-halfW + 0.08, halfW - 0.08].forEach((lz) => legG.push(box(0.03, Y1, 0.03, legX, -Y1 / 2, lz)));
    legG.push(new THREE.CylinderGeometry(0.014, 0.014, CW - 0.12, 10).rotateX(Math.PI / 2).translate(legX, -Y1 + 0.016, 0));
    pivot.add(mesh(mergeGeometries(legG), M.blackPlastic));
    // Curved Vango poles
    const poleG = [];
    [-0.375, 0.375].forEach((pz) => {
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const s = i / 16;
        pts.push(new THREE.Vector3(side * 0.615 * s, wingProfileY(s), pz));
      }
      poleG.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0085, 8, false));
    });
    const mx = side * 0.615 * 0.5, topY = wingProfileY(0.5);
    poleG.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(mx, 0, -0.375), new THREE.Vector3(mx, topY, -0.33),
      new THREE.Vector3(mx, topY + 0.02, 0), new THREE.Vector3(mx, topY, 0.33), new THREE.Vector3(mx, 0, 0.375),
    ]), 20, 0.0085, 8, false));
    const poles = mesh(mergeGeometries(poleG), matPole);
    pivot.add(poles);
    // Tarp shell over the wing
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    for (let i = 0; i <= 16; i++) {
      const s = i / 16;
      shape.lineTo(side * 0.645 * s, wingProfileY(s) + 0.03);
    }
    shape.lineTo(side * 0.645, 0);
    const tarpGeo = new THREE.ExtrudeGeometry(shape, { depth: CW + 0.03, bevelEnabled: false, curveSegments: 16 });
    tarpGeo.translate(0, 0, -(CW + 0.03) / 2);
    const tarp = mesh(tarpGeo, matTarp, 0, 0, 0, { cast: false, receive: false });
    tarp.renderOrder = 2;
    pivot.add(tarp);
    wings.push({ pivot, side, poles });
  });
  // Centre tarp roof
  const centerTarp = mesh(new RoundedBoxGeometry(CL + 0.02, 0.03, CW + 0.05, 2, 0.01), matTarp, 0, Y0 + bodyH + 0.03, 0, { cast: false });
  centerTarp.renderOrder = 2;
  frame.add(centerTarp);

  const bedding = new THREE.Group();
  bedding.add(mesh(new RoundedBoxGeometry(2.04, 0.07, 0.72, 3, 0.03), matMattress, 0, Y1 + 0.035, 0));
  bedding.add(mesh(new RoundedBoxGeometry(0.30, 0.09, 0.50, 3, 0.04), matPillow, -0.84, Y1 + 0.11, 0));
  const blanket = mesh(new RoundedBoxGeometry(1.1, 0.04, 0.74, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0x6b3b2e, roughness: 0.95 }), 0.35, Y1 + 0.09, 0);
  bedding.add(blanket);
  g.add(bedding);

  const lantern = mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffd08a, emissiveIntensity: 0 }), 0.2, Y0 + bodyH - 0.1, 0.1, { cast: false });
  g.add(lantern);

  g.updateMatrixWorld(true);
  const lightPos = new THREE.Vector3(0, Y1 + 0.5, 0.25).applyMatrix4(g.matrixWorld);
  const light = lights.add({ pos: lightPos, color: 0xffb060, intensity: 0, distance: 9, decay: 1.6, priority: 2 });

  function setBuild(t) {
    g.visible = t > 0.001;
    frame.scale.y = Math.max(0.02, smooth(sub(t, 0.0, 0.3)));
    wings.forEach(({ pivot, side }) => { pivot.rotation.z = side * (Math.PI / 2) * (1 - smooth(sub(t, 0.3, 0.6))); });
    wings.forEach(({ poles }) => { poles.visible = t > 0.55; });
    bedding.visible = t > 0.6;
    const tarpT = smooth(sub(t, 0.6, 0.85));
    matTarp.opacity = 0.64 * tarpT;
    const glow = smooth(sub(t, 0.8, 1.0));
    matTarp.emissiveIntensity = 0.55 * glow;
    lantern.material.emissiveIntensity = 3 * glow;
    light.intensity = 3.2 * glow;
  }
  setBuild(0);
  return { group: g, setBuild, light, center: new THREE.Vector3(x, 0, z) };
}

// ===========================================================================
// THE PARASITE GRID — Banishora, Slivnitsa 173. 5-storey unfinished concrete skeleton (40 × 13.5 m)
// ===========================================================================
export function buildParasiteGrid(x, z, { lights }) {
  const root = new THREE.Group();
  root.position.set(x, 0, z);

  const FLOORS = 5, FH = 3.0, SLAB_T = 0.20;
  const X_GRID = [-16, -12, -8, -4, 0, 4, 8, 12, 16];
  const Z_ROWS = [-6.55, -1.8, 3.2];
  const CORE_HOLES = [
    { x1: -11.7, x2: -10.0, z1: -6.25, z2: -4.15 },
    { x1: -9.7, x2: -6.3, z1: -6.25, z2: -2.55 },
    { x1: 6.3, x2: 9.7, z1: -6.25, z2: -2.55 },
    { x1: 10.0, x2: 11.7, z1: -6.25, z2: -4.15 },
  ];
  // Symmetrical zigzag southern overhang (local +Z faces Blvd. Slivnitsa)
  const SOUTH_EDGE = [
    [-20.0, 5.2], [-16.2, 5.8], [-11.5, 6.5], [-5.2, 5.6], [-2.0, 4.4],
    [2.0, 4.4], [5.2, 5.6], [11.5, 6.5], [16.2, 5.8], [20.0, 5.2],
  ];

  function slabGeo(withHoles) {
    const pts = [[-20.0, 6.8], [20.0, 6.8], ...SOUTH_EDGE.slice().reverse().map(([px, pz]) => [px, -pz])];
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    if (withHoles) {
      CORE_HOLES.forEach((h) => {
        const hole = new THREE.Path();
        hole.moveTo(h.x1, -h.z1); hole.lineTo(h.x1, -h.z2); hole.lineTo(h.x2, -h.z2); hole.lineTo(h.x2, -h.z1);
        hole.closePath();
        shape.holes.push(hole);
      });
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: SLAB_T, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    return geo;
  }

  const slabs = [], cols = [], cores = [], stairs = [], rebar = [];
  for (let f = 0; f <= FLOORS; f++) {
    const fy = f * FH;
    slabs.push(slabGeo(f > 0).translate(0, fy, 0));
    if (f === FLOORS) break;
    const cy = fy + SLAB_T + (FH - SLAB_T) / 2;
    X_GRID.forEach((cx) => Z_ROWS.forEach((cz, zi) => {
      if (zi === 0 && (Math.abs(cx + 8) < 0.5 || Math.abs(cx - 8) < 0.5)) return;
      cols.push(box(0.25, FH - SLAB_T, 0.50, cx, cy, cz));
    }));
    [-19.85, 19.85].forEach((sx) => {
      cores.push(box(0.30, FH - SLAB_T, 4.8, sx, cy, -4.2));
      cores.push(box(0.30, FH - SLAB_T, 4.8, sx, cy, 2.5));
    });
    [-1, 1].forEach((side) => {
      cores.push(box(5.6, FH - SLAB_T, 0.22, side * 9.0, cy, -6.3));
      cores.push(box(0.22, FH - SLAB_T, 3.8, side * 9.88, cy, -4.4));
      cores.push(box(0.22, FH - SLAB_T, 3.8, side * 6.22, cy, -4.4));
      cores.push(box(0.22, FH - SLAB_T, 2.2, side * 11.71, cy, -5.2));
      // Open stair flights (stepped) in the stair core
      for (let s = 0; s < 9; s++) {
        stairs.push(box(1.3, 0.17, 0.28, side * 8.05 - 0.7 * side, fy + SLAB_T + 0.17 * (s + 0.5), -2.75 - s * 0.28));
        stairs.push(box(1.3, 0.17, 0.28, side * 8.05 + 0.7 * side, fy + SLAB_T + 1.53 + 0.17 * (s + 0.5), -5.25 + s * 0.28));
      }
      stairs.push(box(3.2, 0.16, 1.1, side * 8.05, fy + SLAB_T + 1.45, -5.75));
    });
  }
  // Rebar starter bars sticking out of the roof columns (unfinished look)
  X_GRID.forEach((cx) => Z_ROWS.forEach((cz) => {
    for (let k = 0; k < 4; k++) {
      const h = 0.6 + ((cx * 7 + cz * 3 + k) % 5) * 0.12;
      rebar.push(new THREE.CylinderGeometry(0.008, 0.008, h, 5).translate(cx + (k % 2 ? 0.08 : -0.08), FLOORS * FH + SLAB_T + h / 2, cz + (k < 2 ? 0.18 : -0.18)));
    }
  }));

  const slabGeoAll = worldUV(mergeGeometries(slabs));
  root.add(mesh(slabGeoAll, M.formwork));
  root.add(mesh(worldUV(mergeGeometries(cols)), M.formwork));
  root.add(mesh(worldUV(mergeGeometries(cores)), M.concrete));
  root.add(mesh(worldUV(mergeGeometries(stairs)), M.concrete));
  root.add(mesh(mergeGeometries(rebar), M.rust, 0, 0, 0, { cast: false }));

  // --- Living modules, revealed floor-by-floor on activation ---
  const matMint = new THREE.MeshStandardMaterial({ color: 0x86c7b6, roughness: 0.7 });
  const matSand = new THREE.MeshStandardMaterial({ color: 0xcdb99b, roughness: 0.75 });
  const matOchre = new THREE.MeshStandardMaterial({ color: 0xc6b979, roughness: 0.7 });
  const matFrame = new THREE.MeshStandardMaterial({ color: 0x24282d, roughness: 0.5, metalness: 0.4 });
  const matDoor = new THREE.MeshStandardMaterial({ color: 0xe5ddd0, roughness: 0.6 });
  const floors = [];
  for (let f = 0; f < FLOORS; f++) {
    const grp = new THREE.Group();
    grp.visible = false;
    root.add(grp);
    const winMat = M.warmWindow.clone();
    winMat.emissiveIntensity = 0;
    floors.push({ group: grp, winMat, light: null, colliders: [] });
  }

  function addCapsule(f, cx, cz, w, d, wallMat, faceSouth = true) {
    const fy = f * FH + SLAB_T;
    const fl = floors[f];
    const body = [], frameG = [], doorG = [], winG = [];
    body.push(new RoundedBoxGeometry(w, 2.55, d, 2, 0.04).translate(cx, fy + 1.275, cz));
    [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]].forEach(([px, pz]) => frameG.push(box(0.1, 2.6, 0.1, cx + px, fy + 1.3, cz + pz)));
    const fz = cz + (faceSouth ? d / 2 + 0.02 : -d / 2 - 0.02);
    frameG.push(box(0.92, 2.06, 0.08, cx + w * 0.22, fy + 1.03, fz));
    doorG.push(box(0.8, 1.96, 0.1, cx + w * 0.22, fy + 0.99, fz));
    frameG.push(box(1.12, 1.12, 0.08, cx - w * 0.22, fy + 1.5, fz));
    winG.push(box(1.0, 1.0, 0.11, cx - w * 0.22, fy + 1.5, fz));
    fl.group.add(mesh(mergeGeometries(body), wallMat));
    fl.group.add(mesh(mergeGeometries(frameG), matFrame, 0, 0, 0, { cast: false }));
    fl.group.add(mesh(mergeGeometries(doorG), matDoor, 0, 0, 0, { cast: false }));
    fl.group.add(mesh(mergeGeometries(winG), fl.winMat, 0, 0, 0, { cast: false }));
    if (f === 0) fl.colliders.push({ cx: x + cx, cz: z + cz, w, d });
  }

  for (let f = 0; f < FLOORS; f++) {
    // Twin sanitary blocks on every floor (with service risers)
    addCapsule(f, -17.95, -4.2, 2.0, 4.0, matMint);
    addCapsule(f, -14.0, -4.2, 2.0, 4.0, matMint);
    // Steel railings on the zigzag edge
    if (f > 0) {
      const railG = [];
      const fy = f * FH + SLAB_T;
      for (let i = 0; i < SOUTH_EDGE.length - 1; i++) {
        const [x1, z1] = SOUTH_EDGE[i], [x2, z2] = SOUTH_EDGE[i + 1];
        const len = Math.hypot(x2 - x1, z2 - z1);
        const ang = -Math.atan2(z2 - z1, x2 - x1);
        [1.02, 0.55, 0.1].forEach((hy, k) => {
          const r = new THREE.CylinderGeometry(k === 0 ? 0.025 : 0.015, k === 0 ? 0.025 : 0.015, len, 8).rotateZ(Math.PI / 2).rotateY(ang).translate((x1 + x2) / 2, fy + hy, (z1 + z2) / 2);
          railG.push(r);
        });
        const n = Math.ceil(len / 1.2);
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          railG.push(box(0.03, 1.02, 0.03, x1 + (x2 - x1) * t, fy + 0.51, z1 + (z2 - z1) * t));
        }
      }
      floors[f].group.add(mesh(mergeGeometries(railG), M.steelDark, 0, 0, 0, { cast: false }));
    }
  }
  // 4×4 and 4×2 living capsules (warm windows)
  addCapsule(0, -1.9, -4.2, 4.0, 4.0, matOchre);
  addCapsule(0, 15.9, 0.7, 4.0, 4.0, matOchre);
  addCapsule(1, -18.0, 0.7, 4.0, 2.0, matSand); addCapsule(1, -6.0, 0.7, 4.0, 4.0, matSand); addCapsule(1, 15.9, 0.7, 4.0, 4.0, matOchre);
  addCapsule(2, -10.0, 0.7, 4.0, 4.0, matSand); addCapsule(2, 2.0, 0.7, 4.0, 2.0, matSand); addCapsule(2, 14.0, 0.7, 4.0, 4.0, matSand);
  addCapsule(3, -18.0, 0.7, 4.0, 2.0, matSand); addCapsule(3, -10.0, 0.7, 4.0, 4.0, matSand); addCapsule(3, 6.0, 0.7, 4.0, 4.0, matOchre);
  addCapsule(4, -14.0, 0.7, 4.0, 4.0, matSand); addCapsule(4, -2.0, 0.7, 4.0, 2.0, matSand); addCapsule(4, 12.0, 0.7, 4.0, 4.0, matOchre);
  // Blue service risers
  const riser = mergeGeometries([-17.95, -14.0].map((rx) => new THREE.CylinderGeometry(0.1, 0.1, FLOORS * FH, 12).translate(rx, FLOORS * FH / 2, -6.42)));
  floors[0].group.add(mesh(riser, new THREE.MeshStandardMaterial({ color: 0x2b7a8c, metalness: 0.4, roughness: 0.4 })));

  root.updateMatrixWorld(true);
  floors.forEach((fl, f) => {
    const p = new THREE.Vector3(f % 2 ? 8 : -8, f * FH + 2.2, 3.5).applyMatrix4(root.matrixWorld);
    fl.light = lights.add({ pos: p, color: 0xffb262, intensity: 0, distance: 18, decay: 1.5, priority: 1.5 });
  });

  /** t in 0..1 lights the building floor by floor. */
  function setLit(t) {
    floors.forEach((fl, f) => {
      const ft = smooth(sub(t, f / FLOORS * 0.85, f / FLOORS * 0.85 + 0.3));
      fl.group.visible = ft > 0.01;
      fl.group.scale.set(1, 0.6 + 0.4 * ft, 1);
      fl.group.position.y = f * FH * (1 - (0.6 + 0.4 * ft));
      fl.winMat.emissiveIntensity = 1.7 * ft;
      fl.light.intensity = 3.0 * ft;
    });
  }
  setLit(0);

  // Ground-floor footprint used for colliders by the layout
  const columnColliders = [];
  X_GRID.forEach((cx) => Z_ROWS.forEach((cz, zi) => {
    if (zi === 0 && (Math.abs(cx + 8) < 0.5 || Math.abs(cx - 8) < 0.5)) return;
    columnColliders.push({ cx: x + cx, cz: z + cz, w: 0.25, d: 0.5 });
  }));
  const coreColliders = [
    { cx: x - 19.85, cz: z - 1, w: 0.3, d: 12 }, { cx: x + 19.85, cz: z - 1, w: 0.3, d: 12 },
    { cx: x - 9.0, cz: z - 4.4, w: 5.8, d: 4.0 }, { cx: x + 9.0, cz: z - 4.4, w: 5.8, d: 4.0 },
  ];
  return {
    root, setLit, floors,
    capsuleColliders: floors[0].colliders,
    columnColliders, coreColliders,
    footprint: { minX: x - 20, maxX: x + 20, minZ: z - 6.8, maxZ: z + 4.4 },
    slabTop: SLAB_T,
  };
}

// ===========================================================================
// BDZ UIC-Y coach — Hadzhi Dimitar dead-end track (24.2 × 2.72 m)
// ===========================================================================
function makeLiveryTexture() {
  const W = 2048, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  // Body bands (top → bottom in canvas = top → bottom of wall)
  ctx.fillStyle = '#1f4688'; ctx.fillRect(0, 0, W, H * 0.18);
  ctx.fillStyle = '#d6dbe0'; ctx.fillRect(0, H * 0.18, W, H * 0.46);
  ctx.fillStyle = '#b23226'; ctx.fillRect(0, H * 0.64, W, H * 0.06);
  ctx.fillStyle = '#1f4688'; ctx.fillRect(0, H * 0.70, W, H * 0.30);
  // Weathering: rust streaks under windows, grime at the bottom, faded patches
  let s = 1;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 520; i++) {
    const x = r() * W, y = H * (0.3 + r() * 0.6), len = 6 + r() * 60;
    ctx.fillStyle = `rgba(${90 + r() * 40},${50 + r() * 20},${30},${0.05 + r() * 0.12})`;
    ctx.fillRect(x, y, 1 + r() * 2.5, len);
  }
  const grime = ctx.createLinearGradient(0, H * 0.75, 0, H);
  grime.addColorStop(0, 'rgba(30,24,18,0)'); grime.addColorStop(1, 'rgba(30,24,18,0.55)');
  ctx.fillStyle = grime; ctx.fillRect(0, H * 0.75, W, H * 0.25);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(255,255,255,${r() * 0.05})`;
    ctx.fillRect(r() * W, r() * H, 40 + r() * 160, 10 + r() * 40);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeWagonDecal() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = '#e9edf2';
  ctx.font = '700 64px Arial, sans-serif';
  ctx.fillText('БДЖ', 30, 84);
  ctx.font = '500 34px Arial, sans-serif';
  ctx.fillText('52 52 20-70 117-4  B', 560, 78);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildBDZWagon(x, z, { lights }) {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  const L = 24.20, W = 2.72, WALL_H = 2.55, FLOOR_Y = 1.15;

  // Ballast bed (trapezoid profile) + concrete sleepers + steel rails + buffer stop
  const prof = new THREE.Shape();
  prof.moveTo(-2.6, 0); prof.lineTo(2.6, 0); prof.lineTo(1.75, 0.32); prof.lineTo(-1.75, 0.32); prof.closePath();
  const ballastGeo = new THREE.ExtrudeGeometry(prof, { depth: 38, bevelEnabled: false });
  ballastGeo.rotateY(Math.PI / 2).translate(-19, 0, 0);
  root.add(mesh(worldUV(ballastGeo, 1.6), M.ballast, 0, 0, 0, { cast: false }));
  const sleepers = [];
  for (let sx = -18.5; sx <= 18.5; sx += 0.62) sleepers.push(box(0.24, 0.16, 2.5, sx, 0.36, 0));
  root.add(mesh(worldUV(mergeGeometries(sleepers)), M.concreteDark, 0, 0, 0, { cast: false }));
  const railShape = new THREE.Shape();
  railShape.moveTo(-0.075, 0); railShape.lineTo(0.075, 0); railShape.lineTo(0.075, 0.012); railShape.lineTo(0.009, 0.03);
  railShape.lineTo(0.009, 0.13); railShape.lineTo(0.036, 0.14); railShape.lineTo(0.036, 0.172); railShape.lineTo(-0.036, 0.172);
  railShape.lineTo(-0.036, 0.14); railShape.lineTo(-0.009, 0.13); railShape.lineTo(-0.009, 0.03); railShape.lineTo(-0.075, 0.012); railShape.closePath();
  const rails = [-0.7175, 0.7175].map((rz) => new THREE.ExtrudeGeometry(railShape, { depth: 38, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-19, 0.44, rz));
  root.add(mesh(mergeGeometries(rails), new THREE.MeshStandardMaterial({ color: 0x5b5048, metalness: 0.85, roughness: 0.45 }), 0, 0, 0, { cast: false }));
  const stop = [];
  stop.push(box(0.5, 1.1, 2.6, 18.6, 0.85, 0));
  [-0.86, 0.86].forEach((bz) => stop.push(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 16).rotateZ(Math.PI / 2).translate(18.3, 1.05, bz)));
  root.add(mesh(mergeGeometries(stop), M.paintRed));

  // Bogies
  const under = [], wheels = [];
  [-8.55, 8.55].forEach((bx) => {
    [-1.25, 1.25].forEach((ax) => {
      under.push(new THREE.CylinderGeometry(0.08, 0.08, 1.7, 10).rotateX(Math.PI / 2).translate(bx + ax, 0.92, 0));
      [-0.7175, 0.7175].forEach((wz) => {
        wheels.push(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 28).rotateX(Math.PI / 2).translate(bx + ax, 0.92, wz));
        wheels.push(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 28).rotateX(Math.PI / 2).translate(bx + ax, 0.92, wz + (wz > 0 ? -0.07 : 0.07)));
      });
    });
    [-0.98, 0.98].forEach((sz) => {
      under.push(new RoundedBoxGeometry(3.6, 0.36, 0.18, 2, 0.04).translate(bx, 1.0, sz));
      [-0.6, 0.6].forEach((sx) => under.push(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 12).translate(bx + sx, 1.28, sz)));
    });
    under.push(box(2.6, 0.18, 2.2, bx, 1.38, 0));
  });
  root.add(mesh(mergeGeometries(wheels), M.steel));
  root.add(mesh(mergeGeometries(under), M.steelDark));

  // Chassis, equipment boxes, buffers, gangways
  const chassis = [box(L - 0.3, 0.3, W - 0.2, 0, FLOOR_Y - 0.08, 0), box(6.0, 0.55, 1.8, 0, FLOOR_Y - 0.5, 0), box(2.0, 0.45, 1.4, -4.6, FLOOR_Y - 0.45, 0)];
  [-1, 1].forEach((end) => {
    const ex = end * (L / 2);
    [-0.88, 0.88].forEach((bz) => {
      chassis.push(new THREE.CylinderGeometry(0.08, 0.1, 0.5, 14).rotateZ(Math.PI / 2).translate(ex + end * 0.25, FLOOR_Y + 0.02, bz));
      chassis.push(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20).rotateZ(Math.PI / 2).translate(ex + end * 0.52, FLOOR_Y + 0.02, bz));
    });
    chassis.push(new RoundedBoxGeometry(0.34, 2.1, 1.2, 3, 0.08).translate(ex + end * 0.17, FLOOR_Y + 1.2, 0));
  });
  root.add(mesh(mergeGeometries(chassis), M.steelDark));

  // Body shell with weathered livery
  const bodyMat = new THREE.MeshStandardMaterial({ map: makeLiveryTexture(), roughness: 0.62, metalness: 0.2 });
  root.add(mesh(new RoundedBoxGeometry(L, WALL_H, W, 3, 0.06).translate(0, FLOOR_Y + WALL_H / 2, 0), bodyMat));
  // Curved roof (extruded arc)
  const roofShape = new THREE.Shape();
  const seg = 20;
  roofShape.moveTo(-W / 2, 0);
  for (let i = 0; i <= seg; i++) {
    const a = Math.PI - (i / seg) * Math.PI;
    roofShape.lineTo(Math.cos(a) * W / 2, Math.sin(a) * 0.42);
  }
  roofShape.lineTo(W / 2, -0.02); roofShape.lineTo(-W / 2, -0.02); roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: L - 0.1, bevelEnabled: false, curveSegments: 20 });
  roofGeo.rotateY(Math.PI / 2).translate(-(L - 0.1) / 2, FLOOR_Y + WALL_H, 0);
  root.add(mesh(roofGeo, new THREE.MeshStandardMaterial({ color: 0x6d7277, roughness: 0.78, metalness: 0.35 })));
  // Roof vents + snow on roof
  const vents = [];
  for (let vx = -9.5; vx <= 9.5; vx += 2.375) vents.push(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 14).translate(vx, FLOOR_Y + WALL_H + 0.5, 0));
  root.add(mesh(mergeGeometries(vents), M.steelDark, 0, 0, 0, { cast: false }));
  const snowRoof = new THREE.CylinderGeometry(1, 1, L - 0.4, 24, 1, false, -Math.PI * 0.32, Math.PI * 0.64).rotateZ(Math.PI / 2).rotateX(0);
  snowRoof.scale(1, 0.45, W / 2 * 0.92).translate(0, FLOOR_Y + WALL_H - 0.02, 0);
  root.add(mesh(snowRoof, M.snow, 0, 0, 0, { cast: false }));

  // Windows, doors, decals on both sides
  const frameG = [], glassG = [], doorG = [];
  const compMats = [];
  const compartments = [];
  [-1, 1].forEach((side) => {
    const sz = side * (W / 2 + 0.005);
    for (let i = 0; i < 10; i++) {
      const wx = -9.3 + i * 2.07;
      frameG.push(new RoundedBoxGeometry(1.2, 0.98, 0.05, 2, 0.04).translate(wx, FLOOR_Y + 1.55, sz));
      glassG.push(box(1.06, 0.84, 0.06, wx, FLOOR_Y + 1.55, sz + side * 0.006));
    }
    [-11.3, 11.3].forEach((dx) => {
      frameG.push(new RoundedBoxGeometry(0.98, 2.1, 0.05, 2, 0.03).translate(dx, FLOOR_Y + 1.12, sz));
      doorG.push(box(0.84, 1.98, 0.06, dx, FLOOR_Y + 1.1, sz + side * 0.006));
      glassG.push(box(0.42, 0.62, 0.07, dx, FLOOR_Y + 1.65, sz + side * 0.01));
      frameG.push(box(0.9, 0.06, 0.26, dx, FLOOR_Y - 0.32, sz + side * 0.12));
      frameG.push(box(0.9, 0.06, 0.26, dx, FLOOR_Y - 0.7, sz + side * 0.12));
    });
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.75), new THREE.MeshStandardMaterial({ map: makeWagonDecal(), transparent: true, roughness: 0.7 }));
    decal.position.set(side * -1.5, FLOOR_Y + 0.55, side * (W / 2 + 0.02));
    decal.rotation.y = side > 0 ? 0 : Math.PI;
    root.add(decal);
  });
  root.add(mesh(mergeGeometries(frameG), M.steelDark, 0, 0, 0, { cast: false }));
  root.add(mesh(mergeGeometries(glassG), M.darkGlass, 0, 0, 0, { cast: false }));
  root.add(mesh(mergeGeometries(doorG), new THREE.MeshStandardMaterial({ color: 0xc9ced3, roughness: 0.6, metalness: 0.2 }), 0, 0, 0, { cast: false }));

  // Lit compartment panes (one per compartment, both sides) — light up in sequence when cranked
  for (let i = 0; i < 10; i++) {
    const wx = -9.3 + i * 2.07;
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a120a, emissive: 0xffb25a, emissiveIntensity: 0, roughness: 0.3 });
    compMats.push(mat);
    const g = mergeGeometries([-1, 1].map((side) => box(1.04, 0.82, 0.02, wx, FLOOR_Y + 1.55, side * (W / 2 + 0.04))));
    const m = mesh(g, mat, 0, 0, 0, { cast: false, receive: false });
    m.visible = false;
    root.add(m);
    compartments.push(m);
  }

  root.updateMatrixWorld(true);
  const lightA = lights.add({ pos: new THREE.Vector3(-6, 2.6, 3.4).applyMatrix4(root.matrixWorld), color: 0xffa452, intensity: 0, distance: 16, decay: 1.5, priority: 1.5 });
  const lightB = lights.add({ pos: new THREE.Vector3(6, 2.6, 3.4).applyMatrix4(root.matrixWorld), color: 0xffa452, intensity: 0, distance: 16, decay: 1.5, priority: 1.5 });

  function setLit(t) {
    compartments.forEach((m, i) => {
      const ct = smooth(sub(t, i / 10 * 0.9, i / 10 * 0.9 + 0.12));
      m.visible = ct > 0.01;
      compMats[i].emissiveIntensity = 1.8 * ct;
    });
    lightA.intensity = 3.0 * smooth(sub(t, 0.1, 0.55));
    lightB.intensity = 3.0 * smooth(sub(t, 0.5, 1.0));
  }
  setLit(0);

  return {
    root, setLit,
    collider: { cx: x, cz: z, w: L + 1.2, d: W + 0.2 },
    stopCollider: { cx: x + 18.6, cz: z, w: 0.6, d: 2.6 },
    valveWorld: new THREE.Vector3(x + L / 2 + 1.3, 0, z + 2.2),
  };
}

// ===========================================================================
// Insulated red heat line on steel stanchions, rising into ∩-gantries over roads (as in Sofia)
// ===========================================================================
export function buildHeatPipe(points, { elevatedRanges = [] } = {}) {
  const group = new THREE.Group();
  const path = new THREE.CurvePath();
  const R = 0.6;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    if (i === 0) {
      // first segment start
    }
    const dirIn = new THREE.Vector3().subVectors(b, a).normalize();
    const segStart = i === 0 ? a.clone() : a.clone().addScaledVector(dirIn, R);
    const isLast = i === points.length - 2;
    const segEnd = isLast ? b.clone() : b.clone().addScaledVector(dirIn, -R);
    path.add(new THREE.LineCurve3(segStart, segEnd));
    if (!isLast) {
      const c = points[i + 2];
      const dirOut = new THREE.Vector3().subVectors(c, b).normalize();
      path.add(new THREE.QuadraticBezierCurve3(segEnd, b.clone(), b.clone().addScaledVector(dirOut, R)));
    }
  }
  const total = path.getLength();
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0xb8342a, roughness: 0.55, metalness: 0.25 });
  group.add(mesh(new THREE.TubeGeometry(path, Math.ceil(total * 2.5), 0.17, 14, false), pipeMat));

  // Cladding bands every 1.5 m (instanced)
  const bandGeo = new THREE.TorusGeometry(0.175, 0.012, 6, 18);
  const nBands = Math.floor(total / 1.5);
  const bands = new THREE.InstancedMesh(bandGeo, M.aluminium, nBands);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < nBands; i++) {
    const u = (i + 0.5) / nBands;
    const p = path.getPointAt(u), tan = path.getTangentAt(u);
    q.setFromUnitVectors(up, tan);
    m4.compose(p, q, new THREE.Vector3(1, 1, 1));
    bands.setMatrixAt(i, m4);
  }
  group.add(bands);

  // Supports: ground stanchions on low runs, tall portal frames on elevated runs
  const posts = [], feet = [];
  const step = 4.2;
  for (let d = 1.0; d < total - 0.5; d += step) {
    const u = d / total;
    const p = path.getPointAt(u), tan = path.getTangentAt(u);
    if (Math.abs(tan.y) > 0.3) continue; // skip risers
    const inElevated = elevatedRanges.some((r) => r.test(p));
    if (inElevated) continue;
    const h = p.y - 0.17;
    posts.push(box(0.12, h, 0.12, p.x, h / 2, p.z));
    posts.push(box(Math.abs(tan.x) > 0.5 ? 0.14 : 0.5, 0.08, Math.abs(tan.x) > 0.5 ? 0.5 : 0.14, p.x, h, p.z));
    feet.push(box(0.5, 0.2, 0.5, p.x, 0.1, p.z));
  }
  elevatedRanges.forEach((r) => r.supports.forEach((s) => {
    // ∩ portal: two legs beside the pipe and a cross-beam under it
    const h = s.y - 0.17, off = 0.45;
    const alongX = r.alongX;
    [-off, off].forEach((o) => {
      const px = alongX ? s.x : s.x + o, pz = alongX ? s.z + o : s.z;
      posts.push(box(0.16, h + 0.2, 0.16, px, (h + 0.2) / 2 + (s.base || 0), pz));
      feet.push(box(0.55, 0.25, 0.55, px, 0.125 + (s.base || 0), pz));
    });
    posts.push(box(alongX ? 0.18 : 1.1, 0.16, alongX ? 1.1 : 0.18, s.x, h + (s.base || 0) * 0, s.z));
  }));
  if (posts.length) group.add(mesh(mergeGeometries(posts), M.steelDark));
  if (feet.length) group.add(mesh(worldUV(mergeGeometries(feet)), M.concrete, 0, 0, 0, { cast: false }));
  return { group, path };
}

// ===========================================================================
// Sector 0 thermal tower + blast gate (x = 54, z = 28)
// ===========================================================================
export function buildSector0Tower(x, z, { lights }) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const shaft = worldUV(new RoundedBoxGeometry(9, 17, 9, 2, 0.15).translate(0, 8.5, 0));
  g.add(mesh(shaft, M.concrete));
  // Recessed louvre band glowing with waste heat
  const louvres = [];
  for (let i = 0; i < 9; i++) {
    [-1, 1].forEach((s) => {
      louvres.push(box(8.4, 0.08, 0.3, 0, 12.6 + i * 0.16, s * 4.52).rotateX(0));
      louvres.push(box(0.3, 0.08, 8.4, s * 4.52, 12.6 + i * 0.16, 0));
    });
  }
  g.add(mesh(mergeGeometries(louvres), M.steelDark, 0, 0, 0, { cast: false }));
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x120804, emissive: 0xff7a1e, emissiveIntensity: 1.2 });
  g.add(mesh(box(9.02, 1.5, 9.02, 0, 13.25, 0), glowMat, 0, 0, 0, { cast: false }));
  // Roof plant + exhaust stacks
  const roof = [box(3, 1.2, 3, -1.5, 17.6, -1.5), new THREE.CylinderGeometry(0.5, 0.55, 3, 20).translate(2, 18.5, 2), new THREE.CylinderGeometry(0.4, 0.45, 2.4, 20).translate(2.4, 18.2, -2)];
  g.add(mesh(mergeGeometries(roof), M.steelDark));

  // Portal block protruding west with the blast gate
  g.add(mesh(worldUV(new RoundedBoxGeometry(4.6, 4.2, 5.4, 2, 0.08).translate(-6.6, 2.1, 0)), M.concreteDark));
  const inner = mesh(box(0.2, 3.1, 3.0, -8.75, 1.55, 0), new THREE.MeshBasicMaterial({ color: 0xf4f8ff }), 0, 0, 0, { cast: false });
  g.add(inner);
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.4, metalness: 0.85 });
  const door = new THREE.Group();
  door.add(mesh(new RoundedBoxGeometry(0.34, 3.2, 3.1, 2, 0.04), doorMat));
  const ribs = [];
  for (let i = -1; i <= 1; i++) ribs.push(box(0.06, 3.0, 0.12, -0.2, 0, i * 1.0));
  for (let i = -1; i <= 1; i++) ribs.push(box(0.06, 0.1, 2.9, -0.2, i * 1.0, 0));
  door.add(mesh(mergeGeometries(ribs), M.steelDark));
  door.position.set(-8.95, 1.6, 0);
  g.add(door);
  // Hazard stripes + sign
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.62), new THREE.MeshStandardMaterial({ map: makeSignTexture('СЕКТОР 0', { bg: '#e8ecef', fg: '#11161c' }), emissive: 0xffffff, emissiveIntensity: 0.15 }));
  sign.position.set(-8.92, 3.75, 0); sign.rotation.y = -Math.PI / 2;
  g.add(sign);
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2a1a, emissiveIntensity: 2 });
  const led = mesh(box(0.06, 0.2, 0.2, -8.92, 2.4, 1.85), ledMat, 0, 0, 0, { cast: false });
  g.add(led);

  g.updateMatrixWorld(true);
  const gateLight = lights.add({ pos: new THREE.Vector3(-10.5, 2.4, 0).applyMatrix4(g.matrixWorld), color: 0xe8f0ff, intensity: 0, distance: 18, decay: 1.4, priority: 2 });
  const towerLight = lights.add({ pos: new THREE.Vector3(-6, 13, 0).applyMatrix4(g.matrixWorld), color: 0xff8a3a, intensity: 2.0, distance: 20, decay: 1.6, priority: 0.6 });

  let openT = 0;
  function update(dt, open) {
    openT = clamp(openT + (open ? dt * 0.45 : -dt), 0, 1);
    const e = smooth(openT);
    door.position.y = 1.6 + e * 3.1;
    gateLight.intensity = 3.6 * e;
    inner.visible = e > 0.02;
    ledMat.emissive.setHex(e > 0.5 ? 0x46ff8a : 0xff2a1a);
  }
  update(0, false);
  return {
    group: g, update,
    exhaustWorld: [new THREE.Vector3(x + 2, 20.2, z + 2), new THREE.Vector3(x + 2.4, 19.6, z - 2)],
    colliders: [{ cx: x, cz: z, w: 9, d: 9 }, { cx: x - 6.6, cz: z, w: 4.6, d: 5.4 }],
    gateWorld: new THREE.Vector3(x - 10.6, 0, z),
    towerLight,
  };
}

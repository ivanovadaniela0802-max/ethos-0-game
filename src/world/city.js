// Stochna Gara district layout (150 m × 150 m). −Z = north (Banishora, Hadzhi Dimitar rail yard),
// +Z = south (start area, HOGO nook, Sector 0 tower). Builds everything static, registers lights,
// colliders, FX emitters, and returns references to all gameplay objects.
import * as THREE from 'three';
import { mergeGeometries } from '../core/merge.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M } from '../core/materials.js';
import { TEX, worldUV } from '../core/textures.js';
import { mesh, mulberry32 } from '../core/util.js';
import * as P from './props.js';
import { buildHogo, buildParasiteGrid, buildBDZWagon, buildHeatPipe, buildSector0Tower } from './structures.js';

export const BOUNDS = { minX: -72, maxX: 72, minZ: -72, maxZ: 72 };
export const CANAL = { z1: 3.0, z2: 9.0, water: -1.6, bed: -2.4 };
export const ROADS = {
  SN: { z: -3, w: 7.6 }, SS: { z: 18, w: 7.6 },
  WS: { x: -22, w: 9 }, ES: { x: 22, w: 11 },
};
export const BRIDGES = [
  { x: -22, w: 12 },
  { x: 22, w: 14 },
];
export const ROUNDABOUT = { x: 22, z: 18, rIsland: 4.6, rOuter: 9.5 };

const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export function buildCity(ctx) {
  const { scene, lights, fx, createHuman } = ctx;
  const staticRoot = new THREE.Group();
  staticRoot.name = 'cityStatic';
  const dyn = new THREE.Group();
  dyn.name = 'cityDynamic';
  scene.add(staticRoot, dyn);

  const W = {
    staticRoot, dyn,
    colliders: [], circles: [],
    map: { roads: [], buildings: [], canal: CANAL, bridges: BRIDGES, rails: [], roundabout: ROUNDABOUT },
    vents: [], barrels: [], dumpsters: [], thermosSets: [], parts: {}, markers: [],
    survivorsAtFire: [], updaters: [], ice: [], walkers: [],
  };
  const addBox = (cx, cz, w, d) => W.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
  const addCircle = (x, z, r) => W.circles.push({ x, z, r });
  const place = (obj, x, z, rotY = 0, parent = staticRoot, y = 0) => {
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    parent.add(obj);
    return obj;
  };

  // =========================================================================
  // 1. Ground: snow terrain split around the carved canal, wet asphalt roads, sidewalks, curbs
  // =========================================================================
  const ground = (x1, x2, z1, z2, y, mat, tile) => {
    const g = new THREE.PlaneGeometry(x2 - x1, z2 - z1).rotateX(-Math.PI / 2).translate((x1 + x2) / 2, y, (z1 + z2) / 2);
    worldUV(g, tile);
    const m = mesh(g, mat, 0, 0, 0, { cast: false, receive: true });
    staticRoot.add(m);
    return m;
  };
  const EXT = 130; // terrain extends past the walkable bounds into the fog
  ground(-EXT, EXT, -EXT, CANAL.z1 - 0.25, 0, M.snow);
  ground(-EXT, EXT, CANAL.z2 + 0.25, EXT, 0, M.snow);

  const roadMat = M.asphalt;
  const slushStrip = (x1, x2, z1, z2) => ground(x1, x2, z1, z2, 0.018, M.slush);
  // East–west boulevards
  [ROADS.SN, ROADS.SS].forEach((r) => {
    ground(-EXT, EXT, r.z - r.w / 2, r.z + r.w / 2, 0.012, roadMat);
    slushStrip(-EXT, EXT, r.z - r.w / 2, r.z - r.w / 2 + 0.55);
    slushStrip(-EXT, EXT, r.z + r.w / 2 - 0.55, r.z + r.w / 2);
    W.map.roads.push({ x1: -EXT, x2: EXT, z1: r.z - r.w / 2, z2: r.z + r.w / 2 });
  });
  // North–south streets (skip the canal; bridges carry them)
  [ROADS.WS, ROADS.ES].forEach((r) => {
    [[-EXT, ROADS.SN.z - ROADS.SN.w / 2], [ROADS.SN.z + ROADS.SN.w / 2, CANAL.z1 - 0.25], [CANAL.z2 + 0.25, ROADS.SS.z - ROADS.SS.w / 2], [ROADS.SS.z + ROADS.SS.w / 2, EXT]].forEach(([z1, z2]) => {
      ground(r.x - r.w / 2, r.x + r.w / 2, z1, z2, 0.014, roadMat);
      slushStrip(r.x - r.w / 2, r.x - r.w / 2 + 0.5, z1, z2);
      slushStrip(r.x + r.w / 2 - 0.5, r.x + r.w / 2, z1, z2);
    });
    W.map.roads.push({ x1: r.x - r.w / 2, x2: r.x + r.w / 2, z1: -EXT, z2: EXT });
  });

  // Lane markings (worn, faded) along boulevards
  {
    const dashes = [];
    [ROADS.SN.z, ROADS.SS.z].forEach((z) => {
      for (let x = -74; x < 74; x += 6) {
        if (Math.abs(x - ROADS.WS.x) < 6 || Math.abs(x - ROADS.ES.x) < 11) continue;
        dashes.push(new THREE.PlaneGeometry(2.6, 0.12).rotateX(-Math.PI / 2).translate(x, 0.02, z));
      }
    });
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xb9b8ae, roughness: 0.7, transparent: true, opacity: 0.55 });
    dashMat.userData.batchable = true;
    staticRoot.add(mesh(mergeGeometries(dashes), dashMat, 0, 0, 0, { cast: false }));
    // Zebra crossings at the bridges
    const zebra = [];
    BRIDGES.forEach((b) => {
      for (let i = -4; i <= 4; i++) zebra.push(new THREE.PlaneGeometry(0.5, 3.2).rotateX(-Math.PI / 2).translate(b.x + i * 1.0, 0.021, ROADS.SN.z + 0.0));
    });
    staticRoot.add(mesh(mergeGeometries(zebra), dashMat, 0, 0, 0, { cast: false }));
  }

  // Sidewalks with granite curbs (raised 12 cm)
  const curbG = [], walkG = [];
  const sidewalk = (x1, x2, z1, z2) => {
    const g = box(x2 - x1, 0.12, z2 - z1, (x1 + x2) / 2, 0.06, (z1 + z2) / 2);
    walkG.push(g);
  };
  const curbX = (x1, x2, z) => curbG.push(box(x2 - x1, 0.16, 0.22, (x1 + x2) / 2, 0.08, z));
  const curbZ = (z1, z2, x) => curbG.push(box(0.22, 0.16, z2 - z1, x, 0.08, (z1 + z2) / 2));
  const ewSegments = (zA, zB) => {
    // Sidewalk strip between zA..zB along the whole width, broken at NS streets
    const xs = [[-EXT, ROADS.WS.x - ROADS.WS.w / 2], [ROADS.WS.x + ROADS.WS.w / 2, ROADS.ES.x - ROADS.ES.w / 2], [ROADS.ES.x + ROADS.ES.w / 2, EXT]];
    xs.forEach(([x1, x2]) => sidewalk(x1, x2, zA, zB));
  };
  ewSegments(ROADS.SN.z - ROADS.SN.w / 2 - 3.0, ROADS.SN.z - ROADS.SN.w / 2); // north side of SN
  ewSegments(ROADS.SN.z + ROADS.SN.w / 2, CANAL.z1 - 0.25); // canal promenade north
  ewSegments(ROADS.SS.z + ROADS.SS.w / 2, ROADS.SS.z + ROADS.SS.w / 2 + 2.8); // south side of SS
  [ROADS.SN.z - ROADS.SN.w / 2, ROADS.SN.z + ROADS.SN.w / 2, ROADS.SS.z - ROADS.SS.w / 2, ROADS.SS.z + ROADS.SS.w / 2].forEach((z) => {
    [[-EXT, ROADS.WS.x - ROADS.WS.w / 2], [ROADS.WS.x + ROADS.WS.w / 2, ROADS.ES.x - ROADS.ES.w / 2], [ROADS.ES.x + ROADS.ES.w / 2, EXT]].forEach(([x1, x2]) => curbX(x1, x2, z));
  });
  [ROADS.WS, ROADS.ES].forEach((r) => {
    [[-EXT, ROADS.SN.z - ROADS.SN.w / 2], [ROADS.SS.z + ROADS.SS.w / 2, EXT]].forEach(([z1, z2]) => {
      curbZ(z1, z2, r.x - r.w / 2); curbZ(z1, z2, r.x + r.w / 2);
      sidewalk(r.x - r.w / 2 - 2.4, r.x - r.w / 2, z1, z2);
      sidewalk(r.x + r.w / 2, r.x + r.w / 2 + 2.4, z1, z2);
    });
  });
  staticRoot.add(mesh(worldUV(mergeGeometries(walkG)), M.pavers, 0, 0, 0, { cast: false }));
  staticRoot.add(mesh(worldUV(mergeGeometries(curbG)), M.concrete, 0, 0, 0, { cast: false }));

  // =========================================================================
  // 2. Vladayska river canal — carved 1.6 m below street level
  // =========================================================================
  {
    const cz = (CANAL.z1 + CANAL.z2) / 2;
    const walls = [], coping = [], wetBand = [];
    // Retaining walls (inner faces visible), coping stones on top
    [CANAL.z1, CANAL.z2].forEach((z) => {
      walls.push(box(2 * EXT, -CANAL.bed + 0.12, 0.5, 0, (CANAL.bed + 0.12) / 2, z));
      coping.push(box(2 * EXT, 0.14, 0.7, 0, 0.12, z));
      const s = z < cz ? 1 : -1;
      wetBand.push(new THREE.PlaneGeometry(2 * EXT, 0.55).translate(0, CANAL.water + 0.2, z + s * 0.252).rotateY(0));
    });
    staticRoot.add(mesh(worldUV(mergeGeometries(walls)), M.concreteWet));
    staticRoot.add(mesh(worldUV(mergeGeometries(coping)), M.concrete, 0, 0, 0, { cast: false }));
    const wetMat = new THREE.MeshStandardMaterial({ color: 0x14181b, roughness: 0.25, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
    staticRoot.add(mesh(mergeGeometries(wetBand), wetMat, 0, 0, 0, { cast: false, receive: false }));
    // Bed
    ground(-EXT, EXT, CANAL.z1, CANAL.z2, CANAL.bed, M.concreteDark);

    // Dark reflective rippling water
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x071219, roughness: 0.06, metalness: 0.0, normalMap: TEX.waterNormal,
      normalScale: new THREE.Vector2(0.45, 0.45), envMapIntensity: 1.6,
    });
    const waterGeo = new THREE.PlaneGeometry(2 * EXT, CANAL.z2 - CANAL.z1 - 0.5).rotateX(-Math.PI / 2).translate(0, CANAL.water, cz);
    worldUV(waterGeo, 6);
    const water = mesh(waterGeo, waterMat, 0, 0, 0, { cast: false, receive: true });
    water.userData.noBatch = true;
    dyn.add(water);
    W.updaters.push((dt, t) => {
      TEX.waterNormal.offset.set(t * 0.035, Math.sin(t * 0.2) * 0.02);
    });

    // Drifting ice floes (irregular, slightly thick)
    const rand = mulberry32(99);
    for (let i = 0; i < 26; i++) {
      const shape = new THREE.Shape();
      const n = 9, r0 = 0.35 + rand() * 0.7;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, r = r0 * (0.7 + rand() * 0.5);
        const px = Math.cos(a) * r * 1.4, py = Math.sin(a) * r;
        if (k === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
      }
      shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.04, bevelSegments: 2 }).rotateX(-Math.PI / 2);
      const m = mesh(g, M.ice, 0, 0, 0, { cast: false });
      m.userData.noBatch = true;
      m.position.set(-75 + rand() * 150, CANAL.water + 0.01, CANAL.z1 + 0.9 + rand() * (CANAL.z2 - CANAL.z1 - 1.8));
      m.rotation.y = rand() * Math.PI;
      dyn.add(m);
      W.ice.push({ m, speed: 0.25 + rand() * 0.3, phase: rand() * 6 });
    }
    W.updaters.push((dt, t) => {
      for (const f of W.ice) {
        f.m.position.x += f.speed * dt;
        if (f.m.position.x > 75) f.m.position.x -= 150;
        f.m.rotation.y += Math.sin(t * 0.3 + f.phase) * 0.02 * dt;
        f.m.position.y = CANAL.water + 0.01 + Math.sin(t * 1.3 + f.phase) * 0.008;
      }
    });

    // Snow-dusted steel railings along both banks (gaps at the bridges)
    const railG = [], snowG = [];
    const segs = [[-EXT, BRIDGES[0].x - BRIDGES[0].w / 2], [BRIDGES[0].x + BRIDGES[0].w / 2, BRIDGES[1].x - BRIDGES[1].w / 2], [BRIDGES[1].x + BRIDGES[1].w / 2, EXT]];
    [CANAL.z1, CANAL.z2].forEach((z) => segs.forEach(([x1, x2]) => {
      const len = x2 - x1, cx = (x1 + x2) / 2;
      railG.push(new THREE.CylinderGeometry(0.03, 0.03, len, 8).rotateZ(Math.PI / 2).translate(cx, 1.1, z));
      railG.push(new THREE.CylinderGeometry(0.018, 0.018, len, 6).rotateZ(Math.PI / 2).translate(cx, 0.62, z));
      snowG.push(new RoundedBoxGeometry(len, 0.03, 0.07, 1, 0.012).translate(cx, 1.14, z));
      for (let x = x1 + 1; x < x2; x += 2.2) railG.push(box(0.045, 1.0, 0.045, x, 0.65, z));
    }));
    staticRoot.add(mesh(mergeGeometries(railG), M.steelDark, 0, 0, 0, { cast: false }));
    staticRoot.add(mesh(mergeGeometries(snowG), M.snow, 0, 0, 0, { cast: false }));
  }

  // Two masonry-arch bridges carrying the streets over the canal
  BRIDGES.forEach((b) => {
    const span = CANAL.z2 - CANAL.z1 - 0.5; // clear span between wall faces
    const z0 = CANAL.z1 + 0.25, rise = 1.25, spring = CANAL.water - 0.2;
    // Side elevation: solid body with an elliptical arch opening
    const s = new THREE.Shape();
    s.moveTo(CANAL.z1 - 0.4, CANAL.bed); s.lineTo(CANAL.z2 + 0.4, CANAL.bed); s.lineTo(CANAL.z2 + 0.4, 0.0); s.lineTo(CANAL.z1 - 0.4, 0.0); s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(z0, CANAL.bed - 0.01);
    hole.lineTo(z0, spring);
    for (let i = 0; i <= 24; i++) {
      const a = Math.PI - (i / 24) * Math.PI;
      hole.lineTo(z0 + span / 2 + Math.cos(a) * span / 2, spring + Math.sin(a) * rise);
    }
    hole.lineTo(z0 + span, CANAL.bed - 0.01);
    hole.closePath();
    s.holes.push(hole);
    const body = new THREE.ExtrudeGeometry(s, { depth: b.w, bevelEnabled: false, curveSegments: 24 });
    body.rotateY(-Math.PI / 2).translate(b.x + b.w / 2, 0, 0);
    staticRoot.add(mesh(worldUV(body), M.concreteWet));
    // Brick voussoir ring on both faces
    const ring = new THREE.Shape();
    const ringPts = [];
    for (let i = 0; i <= 24; i++) {
      const a = Math.PI - (i / 24) * Math.PI;
      ringPts.push([z0 + span / 2 + Math.cos(a) * (span / 2 + 0.45), spring + Math.sin(a) * (rise + 0.45)]);
    }
    ring.moveTo(ringPts[0][0], ringPts[0][1]);
    ringPts.forEach(([u, v]) => ring.lineTo(u, v));
    for (let i = 24; i >= 0; i--) {
      const a = Math.PI - (i / 24) * Math.PI;
      ring.lineTo(z0 + span / 2 + Math.cos(a) * span / 2, spring + Math.sin(a) * rise);
    }
    ring.closePath();
    const ringGeos = [-1, 1].map((side) => new THREE.ExtrudeGeometry(ring, { depth: 0.08, bevelEnabled: false, curveSegments: 24 }).rotateY(-Math.PI / 2).translate(b.x + side * (b.w / 2 + 0.04) + 0.04, 0, 0));
    staticRoot.add(mesh(worldUV(mergeGeometries(ringGeos), 1.2), M.brick, 0, 0, 0, { cast: false }));
    // Deck: road surface + raised sidewalks + parapet with snow-dusted railings
    const roadW = b.w - 3.0;
    staticRoot.add(mesh(worldUV(new THREE.PlaneGeometry(roadW, CANAL.z2 - CANAL.z1 + 0.5).rotateX(-Math.PI / 2).translate(b.x, 0.014, (CANAL.z1 + CANAL.z2) / 2)), roadMat, 0, 0, 0, { cast: false }));
    const deck = [], rails = [], snow = [];
    [-1, 1].forEach((side) => {
      const sx = b.x + side * (b.w / 2 - 0.75);
      deck.push(box(1.5, 0.14, CANAL.z2 - CANAL.z1 + 0.5, sx, 0.07, (CANAL.z1 + CANAL.z2) / 2));
      const px = b.x + side * (b.w / 2 - 0.12);
      deck.push(box(0.36, 0.55, CANAL.z2 - CANAL.z1 + 0.9, px, 0.4, (CANAL.z1 + CANAL.z2) / 2));
      rails.push(new THREE.CylinderGeometry(0.035, 0.035, CANAL.z2 - CANAL.z1 + 0.9, 8).rotateX(Math.PI / 2).translate(px, 1.15, (CANAL.z1 + CANAL.z2) / 2));
      for (let z = CANAL.z1 - 0.2; z <= CANAL.z2 + 0.25; z += 0.5) rails.push(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 6).translate(px, 0.9, z));
      snow.push(new RoundedBoxGeometry(0.4, 0.05, CANAL.z2 - CANAL.z1 + 0.9, 1, 0.02).translate(px, 0.69, (CANAL.z1 + CANAL.z2) / 2));
      snow.push(new RoundedBoxGeometry(0.08, 0.035, CANAL.z2 - CANAL.z1 + 0.9, 1, 0.015).translate(px, 1.19, (CANAL.z1 + CANAL.z2) / 2));
    });
    staticRoot.add(mesh(worldUV(mergeGeometries(deck)), M.concrete));
    staticRoot.add(mesh(mergeGeometries(rails), M.steelDark, 0, 0, 0, { cast: false }));
    staticRoot.add(mesh(mergeGeometries(snow), M.snow, 0, 0, 0, { cast: false }));
  });

  // =========================================================================
  // 3. Stochna Gara roundabout
  // =========================================================================
  {
    const R = ROUNDABOUT;
    const disk = new THREE.CircleGeometry(R.rOuter, 64).rotateX(-Math.PI / 2).translate(R.x, 0.016, R.z);
    staticRoot.add(mesh(worldUV(disk), roadMat, 0, 0, 0, { cast: false }));
    const curb = new THREE.LatheGeometry([new THREE.Vector2(R.rIsland + 0.25, 0), new THREE.Vector2(R.rIsland + 0.25, 0.14), new THREE.Vector2(R.rIsland + 0.18, 0.2), new THREE.Vector2(R.rIsland, 0.2)], 64).translate(R.x, 0, R.z);
    staticRoot.add(mesh(worldUV(curb, 1.2), M.concrete));
    const island = new THREE.CircleGeometry(R.rIsland, 48).rotateX(-Math.PI / 2);
    const pos = island.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      pos.setY(i, 0.2 + Math.max(0, 1 - r / R.rIsland) * 0.35);
    }
    island.computeVertexNormals();
    island.translate(R.x, 0, R.z);
    staticRoot.add(mesh(worldUV(island), M.snow, 0, 0, 0, { cast: false }));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const jb = P.createJerseyBarrier().group;
      place(jb, R.x + Math.cos(a) * (R.rIsland - 0.7), R.z + Math.sin(a) * (R.rIsland - 0.7), -a + Math.PI / 2, staticRoot, 0.2);
    }
    // Overhead streetlamp mast with a ring of sodium luminaires
    const mast = [new THREE.CylinderGeometry(0.14, 0.26, 13, 16).translate(0, 6.5, 0), new THREE.TorusGeometry(1.2, 0.06, 8, 32).rotateX(Math.PI / 2).translate(0, 12.6, 0)];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      mast.push(box(1.2, 0.08, 0.08, Math.cos(a) * 0.6, 12.6, Math.sin(a) * 0.6).rotateY(0));
    }
    const mastMesh = mesh(mergeGeometries(mast.map((g) => g.index ? g.toNonIndexed() : g)), M.steelDark);
    place(mastMesh, R.x, R.z);
    const heads = [];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      heads.push(new RoundedBoxGeometry(0.7, 0.16, 0.34, 2, 0.05).translate(R.x + Math.cos(a) * 1.25, 12.5, R.z + Math.sin(a) * 1.25));
    }
    staticRoot.add(mesh(mergeGeometries(heads), M.sodium, 0, 0, 0, { cast: false }));
    lights.add({ pos: new THREE.Vector3(R.x, 12.2, R.z), color: 0xffa955, intensity: 60, distance: 30, decay: 1.5, priority: 1.4 });
    addCircle(R.x, R.z, R.rIsland + 0.2);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.lampGlow, color: 0xffb36a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
    glow.position.set(R.x, 12.4, R.z); glow.scale.set(6, 6, 6);
    dyn.add(glow);
    W.map.roundabout = R;
  }

  // =========================================================================
  // 4. Buildings — Sofia panel blocks, brick tenements, boarded shopfronts, balconies, roof clutter
  // =========================================================================
  const winLitMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0c, emissive: 0xffaa55, emissiveIntensity: 1.15, roughness: 0.3 });
  const winDimMat = new THREE.MeshStandardMaterial({ color: 0x14100c, emissive: 0x6a88a8, emissiveIntensity: 0.25, roughness: 0.3 });
  const plywood = new THREE.MeshStandardMaterial({ map: TEX.formwork.map, color: 0xb59670, roughness: 0.9 });
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x3e4247, roughness: 0.9 });

  function building({ cx, cz, w, d, h, style = 'panel', shops = [], balconies = false, seed = 1, sign = null }) {
    const rand = mulberry32(seed * 7919);
    const wallMat = style === 'brick' ? M.brick : style === 'dark' ? M.concreteDark : M.concrete;
    staticRoot.add(mesh(worldUV(box(w, h, d, cx, h / 2, cz)), wallMat));
    // Roof: snow cap + parapet
    const roofG = [box(w + 0.3, 0.5, 0.3, cx, h + 0.25, cz - d / 2), box(w + 0.3, 0.5, 0.3, cx, h + 0.25, cz + d / 2), box(0.3, 0.5, d, cx - w / 2, h + 0.25, cz), box(0.3, 0.5, d, cx + w / 2, h + 0.25, cz)];
    staticRoot.add(mesh(worldUV(mergeGeometries(roofG)), M.concreteDark, 0, 0, 0, { cast: false }));
    staticRoot.add(mesh(worldUV(box(w - 0.3, 0.12, d - 0.3, cx, h + 0.06, cz)), M.snow, 0, 0, 0, { cast: false }));
    for (let i = 0; i < 2 + Math.floor(rand() * 3); i++) {
      place(P.createChimney().group, cx + (rand() - 0.5) * (w - 2), cz + (rand() - 0.5) * (d - 2), rand() * 3, staticRoot, h);
    }
    if (rand() > 0.3) place(P.createAntenna().group, cx + (rand() - 0.5) * (w - 3), cz + (rand() - 0.5) * (d - 3), rand() * 3, staticRoot, h);

    // Facades: 'n','s','e','w' — window grid, frames, sills, panel seams
    const frames = [], sills = [], lit = [], dark = [], dim = [], boards = [], seams = [];
    const FH = 3.0, startFloor = 1;
    const sides = [
      { n: 's', len: w, nx: 0, nz: 1, ox: cx, oz: cz + d / 2 },
      { n: 'n', len: w, nx: 0, nz: -1, ox: cx, oz: cz - d / 2 },
      { n: 'e', len: d, nx: 1, nz: 0, ox: cx + w / 2, oz: cz },
      { n: 'w', len: d, nx: -1, nz: 0, ox: cx - w / 2, oz: cz },
    ];
    for (const s of sides) {
      const cols = Math.max(1, Math.floor((s.len - 1.5) / 3.2));
      const step = s.len / cols;
      const tx = -s.nz, tz = s.nx; // tangent along the facade
      const at = (u, y, outward, g) => {
        // rotate geometry so its +Z faces the facade normal
        const ang = Math.atan2(s.nx, s.nz);
        g.rotateY(ang).translate(s.ox + tx * u + s.nx * outward, y, s.oz + tz * u + s.nz * outward);
        return g;
      };
      const isShop = shops.includes(s.n);
      for (let f = startFloor; f < Math.floor(h / FH); f++) {
        const y = f * FH + 1.55;
        for (let c = 0; c < cols; c++) {
          const u = -s.len / 2 + step * (c + 0.5);
          frames.push(at(u, y, 0.03, box(1.5, 1.7, 0.08)));
          sills.push(at(u, y - 0.92, 0.09, box(1.7, 0.08, 0.2)));
          const r = rand();
          const pane = at(u, y, 0.075, new THREE.PlaneGeometry(1.32, 1.52));
          if (r < 0.06) lit.push(pane); else if (r < 0.14) dim.push(pane); else if (r < 0.22) boards.push(pane); else dark.push(pane);
          if (balconies && s.n === 's' && f > 1 && c % 2 === 0 && rand() > 0.35) {
            const bal = P.createBalcony(2.8).group;
            bal.rotation.y = Math.atan2(s.nx, s.nz);
            bal.position.set(s.ox + tx * u, f * FH, s.oz + tz * u);
            staticRoot.add(bal);
          }
        }
        if (style === 'panel') seams.push(at(0, f * FH, 0.012, new THREE.PlaneGeometry(s.len, 0.05)));
      }
      if (style === 'panel') {
        for (let c = 0; c <= cols; c++) seams.push(at(-s.len / 2 + step * c, h / 2, 0.012, new THREE.PlaneGeometry(0.05, h)));
      }
      // Ground floor: boarded shopfronts with roller shutters on street sides
      if (isShop) {
        const shopW = 4.6;
        const n = Math.max(1, Math.floor(s.len / shopW));
        for (let k = 0; k < n; k++) {
          const u = -s.len / 2 + (s.len / n) * (k + 0.5);
          const sf = P.createShopfront(s.len / n - 0.3, 3.0).group;
          sf.rotation.y = Math.atan2(s.nx, s.nz);
          sf.position.set(s.ox + tx * u + s.nx * 0.01, 0, s.oz + tz * u + s.nz * 0.01);
          staticRoot.add(sf);
        }
      } else {
        for (let c = 0; c < cols; c += 2) {
          const u = -s.len / 2 + step * (c + 0.5);
          frames.push(at(u, 1.6, 0.03, box(1.4, 1.2, 0.08)));
          const pane = at(u, 1.6, 0.075, new THREE.PlaneGeometry(1.25, 1.05));
          (rand() < 0.5 ? boards : dark).push(pane);
        }
      }
    }
    const add = (arr, mat, cast = false) => arr.length && staticRoot.add(mesh(mergeGeometries(arr), mat, 0, 0, 0, { cast, receive: false }));
    add(frames, M.concreteDark);
    add(sills, M.concrete);
    add(lit, winLitMat);
    add(dim, winDimMat);
    add(dark, M.darkGlass);
    add(boards, plywood);
    add(seams, seamMat);
    if (sign) {
      const sp = P.createSignPost(sign).group;
      place(sp, cx + w / 2 + 1.0, cz + d / 2 + 1.0, 0.3);
    }
    addBox(cx, cz, w, d);
    W.map.buildings.push({ x: cx, z: cz, w, d, kind: style });
    // Snow drifts piled against the walls
    for (let i = 0; i < 3; i++) {
      const dr = P.createSnowDrift(seed * 10 + i, 2.5 + rand() * 2, 1.2 + rand()).group;
      const side = sides[Math.floor(rand() * 4)];
      const u = (rand() - 0.5) * (side.len - 3);
      dr.position.set(side.ox - side.nz * u + side.nx * 0.6, 0, side.oz + side.nx * u + side.nz * 0.6);
      dr.rotation.y = Math.atan2(side.nx, side.nz);
      staticRoot.add(dr);
    }
  }

  // South side
  building({ cx: -54, cz: 33, w: 4, d: 18, h: 15, style: 'brick', seed: 1 });
  building({ cx: -45, cz: 26.2, w: 14, d: 3.2, h: 15, style: 'brick', seed: 2, shops: ['s'] });
  building({ cx: -45, cz: 40.4, w: 14, d: 3.2, h: 15, style: 'brick', seed: 3 });
  building({ cx: -62, cz: 54, w: 16, d: 16, h: 24, style: 'panel', balconies: true, seed: 4 });
  building({ cx: -36, cz: 56, w: 16, d: 14, h: 18, style: 'brick', seed: 5, shops: ['e'] });
  building({ cx: -5, cz: 55, w: 20, d: 14, h: 27, style: 'panel', balconies: true, seed: 6, shops: ['n'] });
  building({ cx: 37, cz: 41, w: 12, d: 8, h: 14, style: 'dark', seed: 7, shops: ['w'], sign: 'СТОЧНА ГАРА' });
  building({ cx: 38, cz: 58, w: 16, d: 12, h: 22, style: 'panel', balconies: true, seed: 8 });
  building({ cx: 63, cz: 52, w: 14, d: 18, h: 29, style: 'dark', seed: 9 });
  building({ cx: -63, cz: 33, w: 14, d: 18, h: 20, style: 'panel', balconies: true, seed: 10 });
  // North side
  building({ cx: -3, cz: -28, w: 20, d: 14, h: 26, style: 'panel', balconies: true, seed: 11, shops: ['s', 'w'], sign: 'Ж.К. БАНИШОРА' });
  building({ cx: -4, cz: -56, w: 20, d: 14, h: 24, style: 'brick', seed: 12 });
  building({ cx: -50, cz: -58, w: 18, d: 12, h: 28, style: 'panel', balconies: true, seed: 13 });
  building({ cx: 40, cz: -24, w: 14, d: 12, h: 18, style: 'brick', seed: 14, shops: ['s', 'w'], sign: 'НПЗ ХАДЖИ ДИМИТЪР' });
  building({ cx: 58, cz: -22, w: 11, d: 18, h: 15, style: 'dark', seed: 15, shops: ['s'] });
  building({ cx: 8, cz: -24, w: 4, d: 8, h: 3.2, style: 'dark', seed: 16 }); // kiosk / transformer

  // Distant skyline silhouettes inside the fog (cheap, unlit-feel)
  {
    const rand = mulberry32(5150);
    const sil = [], silLit = [];
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      const r = 92 + rand() * 30;
      const w = 12 + rand() * 18, h = 14 + rand() * 34, d = 10 + rand() * 14;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      sil.push(box(w, h, d, x, h / 2, z).rotateY(0));
      for (let k = 0; k < 6; k++) {
        const wy = 3 + rand() * (h - 4);
        const px = x + (rand() - 0.5) * w * 0.8;
        const g = new THREE.PlaneGeometry(1.3, 1.5);
        const faceToCenter = Math.atan2(-x, -z);
        g.rotateY(faceToCenter).translate(px - Math.sin(faceToCenter) * -0.0 + (-x / r) * (d / 2 + 0.05), wy, z + (-z / r) * (d / 2 + 0.05));
        silLit.push(g);
      }
    }
    staticRoot.add(mesh(worldUV(mergeGeometries(sil)), M.concreteDark, 0, 0, 0, { cast: false, receive: false }));
    staticRoot.add(mesh(mergeGeometries(silLit), winLitMat, 0, 0, 0, { cast: false, receive: false }));
  }

  // Low corrugated-steel garages in the start courtyard
  {
    const gar = [];
    for (let i = 0; i < 6; i++) gar.push(box(3.0, 2.5, 6, -13 + i * 3.1, 1.25, 42));
    staticRoot.add(mesh(worldUV(mergeGeometries(gar), 2.5), M.corrugated));
    const roofs = [];
    for (let i = 0; i < 6; i++) roofs.push(new RoundedBoxGeometry(3.05, 0.14, 6.2, 1, 0.04).translate(-13 + i * 3.1, 2.55, 42));
    staticRoot.add(mesh(mergeGeometries(roofs), M.snow, 0, 0, 0, { cast: false }));
    const doors = [];
    for (let i = 0; i < 6; i++) doors.push(new THREE.PlaneGeometry(2.5, 2.1).translate(-13 + i * 3.1, 1.08, 45.02));
    staticRoot.add(mesh(worldUV(mergeGeometries(doors)), M.rust, 0, 0, 0, { cast: false }));
    addBox(-13 + 2.5 * 3.1, 42, 6 * 3.1, 6);
    W.map.buildings.push({ x: -13 + 2.5 * 3.1, z: 42, w: 18.6, d: 6, kind: 'garage' });
  }

  // =========================================================================
  // 5. Street furniture: sodium lamps, trolleybus wires, cars, trees, benches, signs, clutter
  // =========================================================================
  const poolMat = new THREE.MeshBasicMaterial({ map: TEX.lampGlow, color: 0xff9a40, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  poolMat.userData.batchable = true;
  const poolGeos = [];
  function lamp(x, z, rotY) {
    const L = P.createStreetLamp({ lit: true });
    place(L.group, x, z, rotY);
    L.group.updateMatrixWorld(true);
    const wp = L.lampLocal.clone().applyMatrix4(L.group.matrixWorld);
    lights.add({ pos: wp, color: 0xffa24a, intensity: 38, distance: 17, decay: 1.5, priority: 1 });
    poolGeos.push(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(wp.x, 0.03, wp.z));
    addCircle(x, z, 0.25);
  }
  for (let x = -66; x <= 66; x += 22) {
    if (Math.abs(x - ROADS.WS.x) > 6 && Math.abs(x - ROADS.ES.x) > 7) {
      lamp(x, ROADS.SN.z - ROADS.SN.w / 2 - 0.6, 0);
      lamp(x + 11, ROADS.SS.z + ROADS.SS.w / 2 + 0.6, Math.PI);
    }
  }
  [-60, -38, 34, 56].forEach((z) => {
    lamp(ROADS.WS.x - ROADS.WS.w / 2 - 0.6, z, Math.PI / 2);
    lamp(ROADS.ES.x + ROADS.ES.w / 2 + 0.6, z + 6, -Math.PI / 2);
  });
  lamp(-34, 11.6, Math.PI); lamp(4, 11.6, Math.PI); lamp(44, 11.6, Math.PI);
  staticRoot.add(mesh(mergeGeometries(poolGeos), poolMat, 0, 0, 0, { cast: false, receive: false }));

  // Trolleybus catenary along Blvd. Slivnitsa (north carriageway pair of poles + span wires)
  {
    const wireMat = new THREE.LineBasicMaterial({ color: 0x15181c, transparent: true, opacity: 0.85 });
    const wires = new THREE.Group();
    const zA = ROADS.SN.z - ROADS.SN.w / 2 - 0.35, zB = ROADS.SN.z + ROADS.SN.w / 2 + 0.35;
    const poleXs = [];
    for (let x = -70; x <= 70; x += 26) poleXs.push(x);
    const attach = [];
    poleXs.forEach((x) => {
      const pa = P.createTrolleyPole(); place(pa.group, x + 3, zA, 0);
      const pb = P.createTrolleyPole(); place(pb.group, x + 3, zB, Math.PI);
      pa.group.updateMatrixWorld(true); pb.group.updateMatrixWorld(true);
      const a = pa.wireLocal.clone().applyMatrix4(pa.group.matrixWorld);
      const b = pb.wireLocal.clone().applyMatrix4(pb.group.matrixWorld);
      attach.push({ x: x + 3, a, b });
      // span wire (sags slightly)
      const pts = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * 0.35;
        pts.push(p);
      }
      wires.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
      addCircle(x + 3, zA, 0.2); addCircle(x + 3, zB, 0.2);
    });
    // Running contact wires (two per direction) with catenary sag between spans
    [-2.3, -1.7, 1.7, 2.3].forEach((off) => {
      const pts = [];
      for (let k = 0; k < attach.length - 1; k++) {
        const x1 = attach[k].x, x2 = attach[k + 1].x;
        const y0 = (attach[k].a.y + attach[k].b.y) / 2 - 0.35;
        for (let i = 0; i < 20; i++) {
          const t = i / 20;
          pts.push(new THREE.Vector3(x1 + (x2 - x1) * t, y0 - Math.sin(t * Math.PI) * 0.28, ROADS.SN.z + off));
        }
      }
      wires.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
    });
    dyn.add(wires);
  }

  // Parked snow-covered sedans and vans
  const carColors = [0x3b444f, 0x5c3a33, 0x6d7276, 0x2d3a4a, 0x7a7466, 0x404040];
  [
    [-48, ROADS.SS.z + ROADS.SS.w / 2 - 1.1, 0, 'sedan'], [-36, ROADS.SS.z + ROADS.SS.w / 2 - 1.1, Math.PI, 'van'],
    [-6, ROADS.SS.z + ROADS.SS.w / 2 - 1.1, 0.03, 'sedan'], [6, ROADS.SS.z + ROADS.SS.w / 2 - 1.1, Math.PI, 'sedan'],
    [44, ROADS.SS.z + ROADS.SS.w / 2 - 1.1, 0, 'van'], [-58, ROADS.SN.z - ROADS.SN.w / 2 + 1.1, 0, 'sedan'],
    [-8, ROADS.SN.z - ROADS.SN.w / 2 + 1.1, Math.PI, 'van'], [48, ROADS.SN.z - ROADS.SN.w / 2 + 1.1, 0.04, 'sedan'],
    [ROADS.ES.x + ROADS.ES.w / 2 - 1.1, -40, Math.PI / 2, 'sedan'], [ROADS.WS.x - ROADS.WS.w / 2 + 1.1, 36, -Math.PI / 2, 'sedan'],
    [4, 32, 0.4, 'sedan'],
  ].forEach(([x, z, r, type], i) => {
    const car = P.createParkedCar(type, carColors[i % carColors.length]).group;
    place(car, x, z, r);
    const L = type === 'van' ? 4.9 : 4.4, Wd = type === 'van' ? 1.95 : 1.75;
    const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
    addBox(x, z, L * c + Wd * s, L * s + Wd * c);
  });

  // Bare winter trees along the canal promenade and sidewalks
  [[-58, 12], [-44, 12.5], [-6, 12.2], [6, 12.8], [36, 12.4], [56, 12.6], [-66, -10.5], [-40, -10.4], [12, -10.6], [34, -10.4], [-30, 24.5], [-10, 25], [10, 24.8], [52, 25.2], [-30, 64], [12, 66]].forEach(([x, z], i) => {
    const t = P.createWinterTree(i + 3, 0.85 + (i % 4) * 0.08).group;
    place(t, x, z, i * 1.3);
    addCircle(x, z, 0.35);
  });

  // Hostile benches with metal armrests
  [[-50, 11.2, 0], [-14, 11.2, 0], [30, 11.2, 0], [-30, -10.8, Math.PI], [4, -10.8, Math.PI]].forEach(([x, z, r]) => {
    place(P.createHostileBench().group, x, z, r);
    addBox(x, z, 1.9, 0.7);
  });

  // Sofia Cyrillic street signs
  place(P.createSignPost('БУЛ. СЛИВНИЦА').group, ROADS.WS.x + ROADS.WS.w / 2 + 1.2, ROADS.SS.z + ROADS.SS.w / 2 + 1.0, 0.2);
  place(P.createSignPost('СТОЧНА ГАРА').group, ROADS.ES.x + ROADS.ES.w / 2 + 1.6, ROADS.SS.z + ROADS.SS.w / 2 + 1.2, -0.4);
  place(P.createSignPost('БУЛ. СЛИВНИЦА').group, ROADS.ES.x - ROADS.ES.w / 2 - 1.2, ROADS.SN.z - ROADS.SN.w / 2 - 1.0, Math.PI - 0.2);
  place(P.createSignPost('Ж.К. БАНИШОРА').group, ROADS.WS.x - ROADS.WS.w / 2 - 1.2, ROADS.SN.z - ROADS.SN.w / 2 - 1.4, Math.PI + 0.3);
  place(P.createSignPost('НПЗ ХАДЖИ ДИМИТЪР').group, ROADS.ES.x + ROADS.ES.w / 2 + 1.4, ROADS.SN.z - ROADS.SN.w / 2 - 1.6, Math.PI - 0.5);

  // Street clutter, pallets, cardboard, snow drifts at curbs
  [[-16, 30], [-34, 46], [14, 36], [-36, -14], [16, -16], [30, -34], [-62, -18], [62, -34], [-8, 14], [40, 14]].forEach(([x, z], i) => {
    place(P.createClutter(i + 11).group, x, z, i * 0.9);
  });
  [[-28, 46], [46, 30], [-66, -40], [26, -46]].forEach(([x, z], i) => place(P.createPallet().group, x, z, i));
  [[-40, 22.4, 6], [-2, 22.6, 5], [30, 22.5, 4], [-50, -11, 5], [20, -11.2, 4], [60, -11, 6], [-56, 64, 7], [26, 64, 6]].forEach(([x, z, w], i) => {
    place(P.createSnowDrift(200 + i, w, 1.4).group, x, z, 0);
  });

  // =========================================================================
  // 6. Warm ventilation grates (the only heat at street level)
  // =========================================================================
  [[-6, 34], [-14, -14], [30, -14], [34, 30], [-36, 14]].forEach(([x, z]) => {
    const v = P.createVentGrate();
    place(v.group, x, z, 0, dyn);
    v.group.updateMatrixWorld(true);
    const sp = v.steamLocal.clone().applyMatrix4(v.group.matrixWorld);
    fx.addEmitter({ kind: 'steam', pos: sp, rate: 5.5, sizeScale: 1.1 });
    lights.add({ pos: sp.clone().add(new THREE.Vector3(0, 0.9, 0)), color: 0xff8a34, intensity: 7, distance: 7, decay: 1.6, priority: 1.1 });
    W.vents.push({ x, z, r: 2.6 });
  });

  // =========================================================================
  // 7. Fire barrels (lit & cold) + survivors warming hands at them
  // =========================================================================
  const barrelSpots = [
    { x: -39.5, z: 30.0, lit: true, people: 0 }, // HOGO nook (Kamen stands here later)
    { x: -10, z: 31.5, lit: true, people: 1 },
    { x: -31, z: 11.8, lit: true, people: 1 },
    { x: 27, z: 31, lit: true, people: 1 },
    { x: -42, z: -18, lit: true, people: 2 },
    { x: 36, z: -42, lit: true, people: 1 },
    { x: 12, z: 11.6, lit: false, people: 0, mira: true }, // beside Mira, east bridge
    { x: -60, z: -22, lit: false, people: 1 },
    { x: 8, z: -15, lit: false, people: 1 },
    { x: 62, z: -40, lit: false, people: 1 },
    { x: -2, z: 46.5, lit: false, people: 1 },
  ];
  barrelSpots.forEach((s, i) => {
    const b = P.createOilBarrel({ lit: s.lit });
    place(b.group, s.x, s.z, i * 0.7, dyn);
    b.group.updateMatrixWorld(true);
    // Detach the barrel's own light; its flickering intensity drives a pooled virtual light.
    if (b.light && b.light.parent) b.light.parent.remove(b.light);
    const fp = b.fireLocal.clone().applyMatrix4(b.group.matrixWorld);
    const vlight = lights.add({ pos: fp.clone().add(new THREE.Vector3(0, 0.5, 0)), color: 0xff7a2e, intensity: s.lit ? 16 : 0, distance: 11, decay: 1.6, priority: 1.6, flicker: 0.35 });
    const flame = fx.addEmitter({ kind: 'flame', pos: fp.clone().add(new THREE.Vector3(0, 0.05, 0)), rate: 22, active: s.lit, sizeScale: 1.0 });
    const smoke = fx.addEmitter({ kind: 'smoke', pos: fp.clone().add(new THREE.Vector3(0, 0.5, 0)), rate: 2.6, active: s.lit });
    const sparks = fx.addEmitter({ kind: 'spark', pos: fp.clone().add(new THREE.Vector3(0, 0.15, 0)), rate: 3.5, active: s.lit });
    const people = [];
    for (let k = 0; k < s.people; k++) {
      const h = createHuman('survivor', { seed: 40 + i * 3 + k, female: (i + k) % 3 === 0 });
      const a = (k / Math.max(1, s.people)) * Math.PI * 2 + i;
      h.root.position.set(s.x + Math.cos(a) * 1.05, 0, s.z + Math.sin(a) * 1.05);
      h.root.rotation.y = Math.atan2(s.x - h.root.position.x, s.z - h.root.position.z);
      h.root.visible = s.lit;
      if (h.setAction) h.setAction('warmHands');
      dyn.add(h.root);
      people.push(h);
    }
    const barrel = {
      ...s, obj: b, light: vlight, flame, smoke, sparks, people, firePos: fp,
      setLit(on) {
        barrel.lit = on;
        b.setLit(on);
        flame.active = smoke.active = sparks.active = on;
        vlight.intensity = on ? 16 : 0;
        people.forEach((p) => { p.root.visible = on; });
      },
    };
    W.barrels.push(barrel);
    addCircle(s.x, s.z, 0.45);
  });
  W.updaters.push((dt, t) => {
    for (const b of W.barrels) {
      b.obj.update(dt, t);
      if (b.lit && b.obj.light) b.light.intensity = 10 + b.obj.light.intensity * 4;
    }
  });

  // =========================================================================
  // 8. Scavenging: dumpsters + alley crates, thermos & ration crates
  // =========================================================================
  [[-36.5, 36, -Math.PI / 2], [-14, 26.6, 0], [10, 38, 0.1], [-30, -13.6, Math.PI], [12, -13.4, Math.PI], [34, -34, 0.3], [-34, -42, 0], [48, 26, Math.PI / 2]].forEach(([x, z, r], i) => {
    const d = P.createDumpster();
    place(d.group, x, z, r, dyn);
    const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
    addBox(x, z, 1.4 * c + 1.1 * s, 1.4 * s + 1.1 * c);
    W.dumpsters.push({ id: 'd' + i, x, z, kind: 'dumpster', searched: false, refillAt: 0, group: d.group });
  });
  [[-38, 44.5, 0], [6, 46.5, 0.4], [-64, -16, 1.2], [68, -32, 0.2], [-24, -40, 0.6]].forEach(([x, z, r], i) => {
    const c = P.createAlleyCrates(i + 70);
    place(c.group, x, z, r, dyn);
    addCircle(x, z, 0.8);
    W.dumpsters.push({ id: 'c' + i, x, z, kind: 'crates', searched: false, refillAt: 0, group: c.group });
  });
  [[-14.5, 29.5, 0.3], [-41, 36.2, 2.6], [8.5, -17, 1.0], [-56, -17.5, 0.5], [44, -38, -0.6], [26, 13, 0]].forEach(([x, z, r], i) => {
    const t = P.createThermosSet();
    place(t.group, x, z, r, dyn);
    t.group.updateMatrixWorld(true);
    const sp = t.steamLocal.clone().applyMatrix4(t.group.matrixWorld);
    const em = fx.addEmitter({ kind: 'breath', pos: sp, rate: 3, sizeScale: 0.9 });
    addCircle(x, z, 0.4);
    W.thermosSets.push({ id: 't' + i, x, z, taken: false, consumable: t.consumable, emitter: em });
  });

  // =========================================================================
  // 9. Mission parts (placed naturally on pallets, by curbs, beside dumpsters)
  // =========================================================================
  const part = (id, mission, fn, x, z, r, key) => {
    const p = fn();
    place(p.group, x, z, r, dyn);
    p.group.visible = mission === 1;
    W.parts[id] = { id, mission, x, z, key, group: p.group, collected: false };
  };
  part('alu', 1, P.createAluBeamsPallet, 8.5, 46.6, 0.15, 'itemAlu');
  part('wheels', 1, P.createCasterCrate, -33.5, 12.6, 0.4, 'itemWheels');
  part('tarp', 1, P.createRolledTarp, 12.5, 31.5, -0.6, 'itemTarp');
  part('panels', 2, P.createWallPanels, -9.5, -12.6, Math.PI, 'itemPanels');
  part('heater', 2, P.createHeaterKit, -29.6, -20, Math.PI / 2, 'itemHeater');
  part('valve', 3, P.createSteamValve, 38, -58, 0.5, 'itemValve');
  part('cable', 3, P.createCableCoil, 57, -42.5, 0.2, 'itemCable');

  // =========================================================================
  // 10. The three structures, Sector 0 tower and the heat line
  // =========================================================================
  W.hogo = buildHogo(-45.5, 33.0, 0, { lights });
  dyn.add(W.hogo.group);
  W.hogoSpot = new THREE.Vector3(-44.2, 0, 33.0);
  W.map.hogo = { x: -45.5, z: 33 };

  W.grid = buildParasiteGrid(-50, -30, { lights });
  dyn.add(W.grid.root);
  W.grid.columnColliders.forEach((c) => addBox(c.cx, c.cz, c.w, c.d));
  W.grid.coreColliders.forEach((c) => addBox(c.cx, c.cz, c.w, c.d));
  W.gridSpot = new THREE.Vector3(-50, 0, -20.5);
  W.soupSpot = new THREE.Vector3(-47, 0, -25.4);
  W.map.grid = { x: -50, z: -30, w: 40, d: 13.5 };
  {
    // Soup kitchen table under the first slab (hidden until the skeleton wakes)
    const k = new THREE.Group();
    k.add(mesh(new RoundedBoxGeometry(1.8, 0.06, 0.8, 2, 0.02), M.woodPallet, 0, 0.86, 0));
    k.add(mesh(mergeGeometries([[-0.8, -0.32], [0.8, -0.32], [-0.8, 0.32], [0.8, 0.32]].map(([lx, lz]) => box(0.05, 0.84, 0.05, lx, 0.42, lz))), M.steelDark));
    const pot = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.24, 0), new THREE.Vector2(0.26, 0.02), new THREE.Vector2(0.26, 0.32), new THREE.Vector2(0.28, 0.33)], 28);
    k.add(mesh(pot, M.brushedSteel, -0.3, 0.89, 0));
    k.add(mesh(new THREE.CircleGeometry(0.25, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a4a22, roughness: 0.35 }), -0.3, 1.18, 0));
    const bowls = [];
    for (let i = 0; i < 4; i++) bowls.push(new THREE.SphereGeometry(0.07, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(0.25 + i * 0.15, 0.96, 0.1));
    k.add(mesh(mergeGeometries(bowls), new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.4, side: THREE.DoubleSide })));
    k.position.copy(W.soupSpot).add(new THREE.Vector3(0, 0.2, -0.7));
    k.visible = false;
    dyn.add(k);
    W.soupKitchen = k;
    W.soupSteam = fx.addEmitter({ kind: 'steam', pos: k.position.clone().add(new THREE.Vector3(-0.3, 1.25, 0)), rate: 3, active: false, sizeScale: 0.35 });
  }

  W.wagon = buildBDZWagon(48, -50, { lights });
  dyn.add(W.wagon.root);
  addBox(W.wagon.collider.cx, W.wagon.collider.cz, W.wagon.collider.w, W.wagon.collider.d);
  addBox(W.wagon.stopCollider.cx, W.wagon.stopCollider.cz, W.wagon.stopCollider.w, W.wagon.stopCollider.d);
  W.map.rails.push({ x1: 29, x2: 67, z: -50 }, { x1: 29, x2: 72, z: -61 });
  W.map.wagon = { x: 48, z: -50, w: 24.2, d: 2.72 };
  // Second (empty) siding + depot shed + yard fence
  {
    const sl = [], rl = [];
    for (let x = 29; x <= 72; x += 0.62) sl.push(box(0.24, 0.14, 2.5, x, 0.07, -61));
    [-0.7175, 0.7175].forEach((o) => rl.push(box(43, 0.15, 0.07, 50.5, 0.2, -61 + o)));
    staticRoot.add(mesh(worldUV(mergeGeometries(sl)), M.concreteDark, 0, 0, 0, { cast: false }));
    staticRoot.add(mesh(mergeGeometries(rl), M.rust, 0, 0, 0, { cast: false }));
    ground(29, 72, -63.5, -58.5, 0.02, M.ballast, 1.6);
    staticRoot.add(mesh(worldUV(box(14, 6, 8, 62, 3, -68)), M.corrugated));
    staticRoot.add(mesh(new RoundedBoxGeometry(14.4, 0.2, 8.4, 1, 0.06).translate(62, 6.1, -68), M.snow, 0, 0, 0, { cast: false }));
    addBox(62, -68, 14, 8);
    W.map.buildings.push({ x: 62, z: -68, w: 14, d: 8, kind: 'depot' });
    // Rusted corrugated fence along z = -38 with a gap for the yard entrance
    const fence = [];
    [[30, 34], [41, 72]].forEach(([x1, x2]) => {
      fence.push(box(x2 - x1, 2.2, 0.06, (x1 + x2) / 2, 1.1, -38));
      addBox((x1 + x2) / 2, -38, x2 - x1, 0.4);
    });
    fence.push(box(0.06, 2.2, 30, 30, 1.1, -53));
    addBox(30, -53, 0.4, 30);
    staticRoot.add(mesh(worldUV(mergeGeometries(fence)), M.corrugated));
    const posts = [];
    for (let x = 30; x <= 72; x += 3) if (x < 34 || x > 41) posts.push(box(0.08, 2.4, 0.08, x, 1.2, -38.1));
    staticRoot.add(mesh(mergeGeometries(posts), M.steelDark, 0, 0, 0, { cast: false }));
  }
  W.valveSpot = new THREE.Vector3(61.9, 0, -47.6);
  {
    // Valve stand (pipe stub on a concrete block) where the collected handwheel valve is fitted
    const st = new THREE.Group();
    st.add(mesh(worldUV(box(0.8, 0.5, 0.8, 0, 0.25, 0)), M.concrete));
    st.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.7, 20).translate(0, 0.85, 0), new THREE.MeshStandardMaterial({ color: 0xb8342a, roughness: 0.55 })));
    st.position.copy(W.valveSpot);
    dyn.add(st);
    addCircle(W.valveSpot.x, W.valveSpot.z, 0.55);
    const v = P.createSteamValve();
    v.group.position.copy(W.valveSpot).add(new THREE.Vector3(0, 0.0, 0));
    v.group.visible = false;
    dyn.add(v.group);
    W.valveInstalled = v.group;
    // Find the handwheel inside the valve group for cranking animation
    let wheel = null;
    v.group.traverse((o) => { if (!wheel && o.name && /wheel/i.test(o.name)) wheel = o; });
    W.valveWheel = wheel || v.group;
    W.valveSteam = fx.addEmitter({ kind: 'steam', pos: W.valveSpot.clone().add(new THREE.Vector3(0.3, 1.3, 0)), rate: 0, active: false, sizeScale: 0.6 });
  }

  W.tower = buildSector0Tower(54, 28, { lights });
  dyn.add(W.tower.group);
  W.tower.colliders.forEach((c) => addBox(c.cx, c.cz, c.w, c.d));
  W.tower.exhaustWorld.forEach((p) => fx.addEmitter({ kind: 'steam', pos: p, rate: 3, sizeScale: 3.2, alwaysOn: true }));
  W.map.tower = { x: 54, z: 28 };

  // Heat line: wagon → along the yard → ∩-gantry over Slivnitsa & the canal → into the tower
  {
    const y0 = 0.75, yH = 5.6, px = 66.5;
    const pts = [
      new THREE.Vector3(60.6, 1.05, -50), new THREE.Vector3(px, 1.05, -50), new THREE.Vector3(px, y0, -49),
      new THREE.Vector3(px, y0, -9.2), new THREE.Vector3(px, yH, -9.2), new THREE.Vector3(px, yH, 23.6),
      new THREE.Vector3(px, y0, 23.6), new THREE.Vector3(px, y0, 28), new THREE.Vector3(58.7, y0, 28),
    ];
    // drop duplicate-ish kinks: keep a clean orthogonal route
    const route = [pts[0], new THREE.Vector3(px, 1.05, -50), new THREE.Vector3(px, 1.05, -9.2), new THREE.Vector3(px, yH, -9.2), new THREE.Vector3(px, yH, 23.6), new THREE.Vector3(px, y0, 23.6), new THREE.Vector3(px, y0, 28), new THREE.Vector3(58.7, y0, 28)];
    const supportsZ = [-6.4, 2.6, 9.4, 13.6, 22.2];
    const pipe = buildHeatPipe(route, {
      elevatedRanges: [{
        test: (p) => p.y > 2,
        alongX: false,
        supports: supportsZ.map((z) => ({ x: px, z, y: yH, base: z > CANAL.z1 - 0.3 && z < CANAL.z2 + 0.3 ? 0 : 0 })),
      }],
    });
    dyn.add(pipe.group);
    W.heatPipe = pipe;
    pipe.group.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xb8342a) W.heatPipeMat = o.material; });
    void pts;
    supportsZ.forEach((z) => { addCircle(px - 0.45, z, 0.25); addCircle(px + 0.45, z, 0.25); });
    W.map.pipe = route.map((p) => ({ x: p.x, z: p.z }));
  }

  // =========================================================================
  // 11. NPCs: Kamen (appears at HOGO), Mira (east bridge)
  // =========================================================================
  W.kamen = createHuman('kamen', { seed: 7 });
  W.kamen.root.position.set(-38.6, 0, 31.2);
  W.kamen.root.rotation.y = Math.atan2(-39.5 + 38.6, 30.0 - 31.2);
  W.kamen.root.visible = false;
  if (W.kamen.setAction) W.kamen.setAction('warmHands');
  dyn.add(W.kamen.root);
  W.mira = createHuman('mira', { seed: 9, female: true });
  W.mira.root.position.set(13.2, 0, 12.6);
  W.mira.root.rotation.y = -2.4;
  dyn.add(W.mira.root);
  W.miraBarrel = W.barrels.find((b) => b.mira);

  // Survivors who show up in the Skeleton and at the wagon once they come alive
  W.gridPeople = [];
  [[-46, 0.2, -25.4, 0.3], [-44.6, 0.2, -24.6, -2.2], [-58, 3.2, -25.4, 0.0], [-38, 6.2, -25.1, 0.4], [-52, 9.2, -24.4, -0.2], [-60, 12.2, -25.6, 0.2]].forEach(([x, y, z, r], i) => {
    const h = createHuman('survivor', { seed: 120 + i, female: i % 2 === 1 });
    h.root.position.set(x, y, z); h.root.rotation.y = r; h.root.visible = false;
    dyn.add(h.root);
    W.gridPeople.push(h);
  });
  W.wagonPeople = [];
  [[44, -47, 0.4], [47.5, -46.8, -0.6], [56, -47.2, 0.2]].forEach(([x, z, r], i) => {
    const h = createHuman('survivor', { seed: 160 + i, female: i === 1 });
    h.root.position.set(x, 0, z); h.root.rotation.y = r; h.root.visible = false;
    dyn.add(h.root);
    W.wagonPeople.push(h);
  });

  // Ending B: survivors walking across both bridges toward the three lit structures
  const paths = [
    [[-22.5, 40], [-22.5, 6], [-24, -12], [-45, -20]],
    [[-21, 52], [-21, 6], [-22, -10], [-50, -21]],
    [[21, 40], [20.5, 6], [24, -20], [36, -40], [46, -46]],
    [[23.5, 50], [23.5, 6], [25, -22], [38, -41], [50, -47]],
    [[-23, -40], [-23, 6], [-24, 20], [-38, 31]],
    [[20, -30], [20.5, 6], [16, 20], [-30, 22], [-39, 32]],
    [[-21.5, 60], [-21.5, 6], [-23, -14], [-55, -21]],
    [[22, 62], [22, 6], [24.5, -18], [40, -44]],
  ];
  paths.forEach((pp, i) => {
    const h = createHuman('survivor', { seed: 300 + i, female: i % 3 === 1 });
    h.root.visible = false;
    dyn.add(h.root);
    const curve = pp.map(([x, z]) => new THREE.Vector3(x, 0, z));
    let len = 0;
    for (let k = 0; k < curve.length - 1; k++) len += curve[k].distanceTo(curve[k + 1]);
    W.walkers.push({ h, path: curve, len, s: (i * 7.3) % (len * 0.4), speed: 1.25 + (i % 3) * 0.12 });
  });

  // =========================================================================
  // 12. Drones (realistic quadcopters with red scan spot)
  // =========================================================================
  W.drones = [];
  const droneMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.35, metalness: 0.6 });
  const rotorMat = new THREE.MeshBasicMaterial({ color: 0x0d0f12, transparent: true, opacity: 0.45, depthWrite: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending });
  const scanMat = new THREE.MeshBasicMaterial({ map: TEX.lampGlow, color: 0xff2a20, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending });
  [
    { pts: [[-46, 18], [6, 18], [6, 26], [-46, 26]], speed: 3.4 },
    { pts: [[-40, -12], [6, -12], [6, -18], [-40, -18]], speed: 3.6 },
    { pts: [[28, -12], [62, -12], [62, -34], [28, -34]], speed: 3.8 },
  ].forEach((d, i) => {
    const g = new THREE.Group();
    const body = [new RoundedBoxGeometry(0.34, 0.1, 0.22, 2, 0.04), new THREE.SphereGeometry(0.06, 12, 8).translate(0, -0.07, 0.08)];
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
      body.push(box(0.36, 0.025, 0.03).rotateY(Math.atan2(sz, sx)).translate(sx * 0.14, 0.02, sz * 0.12));
      body.push(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 10).translate(sx * 0.27, 0.04, sz * 0.24));
    });
    g.add(mesh(mergeGeometries(body.map((x) => x.index ? x.toNonIndexed() : x)), droneMat));
    const rotors = [];
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
      const r = mesh(new THREE.CircleGeometry(0.13, 20).rotateX(-Math.PI / 2), rotorMat, sx * 0.27, 0.07, sz * 0.24, { cast: false });
      g.add(r); rotors.push(r);
    });
    const led = mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3020 }), 0, -0.08, 0.1, { cast: false });
    g.add(led);
    g.position.set(d.pts[0][0], 6.5, d.pts[0][1]);
    dyn.add(g);
    const spot = mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), scanMat.clone(), 0, 0.05, 0, { cast: false, receive: false });
    dyn.add(spot);
    const ring = mesh(new THREE.RingGeometry(0.94, 1.0, 48).rotateX(-Math.PI / 2), ringMat.clone(), 0, 0.06, 0, { cast: false, receive: false });
    dyn.add(ring);
    const vl = lights.add({ pos: g.position.clone(), color: 0xff2a1c, intensity: 6, distance: 8, decay: 1.5, priority: 1.2 });
    W.drones.push({ g, rotors, led, spot, ring, light: vl, wps: d.pts.map(([x, z]) => new THREE.Vector3(x, 6.5, z)), wp: 1, speed: d.speed, scanR: 4.6, phase: i * 2.1 });
  });

  return W;
}

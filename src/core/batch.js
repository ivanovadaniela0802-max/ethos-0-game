// Static batching: merge every static mesh under `root` that shares a material (and shadow flags)
// into one mesh per 40 m spatial cell. Cuts city draw calls by an order of magnitude while keeping
// coarse frustum culling. Only call on hierarchies that never move or toggle visibility.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CELL = 40;

function normalise(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  for (const name of Object.keys(g.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') g.deleteAttribute(name);
  }
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

export function staticBatch(root, scene) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const remove = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) return;
    if (o.userData.noBatch || !o.visible) return;
    let hidden = false;
    for (let p = o.parent; p; p = p.parent) if (!p.visible) hidden = true;
    if (hidden) return;
    const mat = o.material;
    if (mat.transparent && mat.opacity < 0.99 && !mat.userData.batchable) return;
    const hasColor = !!o.geometry.attributes.color;
    const wp = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const key = `${mat.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${hasColor ? 1 : 0}|${Math.floor(wp.x / CELL)},${Math.floor(wp.z / CELL)}|${o.renderOrder}`;
    let b = buckets.get(key);
    if (!b) { b = { mat, cast: o.castShadow, receive: o.receiveShadow, geos: [], renderOrder: o.renderOrder }; buckets.set(key, b); }
    const g = normalise(o.geometry);
    g.applyMatrix4(o.matrixWorld);
    b.geos.push(g);
    remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  const out = new THREE.Group();
  out.name = 'staticBatch';
  let calls = 0;
  for (const b of buckets.values()) {
    const merged = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const m = new THREE.Mesh(merged, b.mat);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    m.renderOrder = b.renderOrder;
    m.matrixAutoUpdate = false;
    out.add(m);
    calls++;
    b.geos.forEach((g) => g !== merged && g.dispose());
  }
  scene.add(out);
  return { group: out, drawCalls: calls, merged: remove.length };
}

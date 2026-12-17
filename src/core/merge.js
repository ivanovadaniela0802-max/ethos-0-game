// Tolerant wrapper around BufferGeometryUtils.mergeGeometries: mixes indexed / non-indexed
// geometry and parts with differing attribute sets (adds zero UVs, computes missing normals,
// drops attributes not shared by every part) so procedural builders can merge freely.
import * as THREE from 'three';
import { mergeGeometries as rawMerge } from 'three/addons/utils/BufferGeometryUtils.js';

export function mergeGeometries(geos, useGroups = false) {
  const list = geos.filter(Boolean);
  if (!list.length) return null;
  const anyNonIndexed = list.some((g) => !g.index);
  const prepared = list.map((g) => {
    let x = anyNonIndexed && g.index ? g.toNonIndexed() : g;
    if (!x.attributes.normal) x.computeVertexNormals();
    if (!x.attributes.uv) x.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2));
    return x;
  });
  const common = Object.keys(prepared[0].attributes).filter((n) => prepared.every((g) => g.attributes[n] && g.attributes[n].itemSize === prepared[0].attributes[n].itemSize));
  for (const g of prepared) {
    for (const n of Object.keys(g.attributes)) if (!common.includes(n)) g.deleteAttribute(n);
    g.morphAttributes = {};
  }
  return rawMerge(prepared, useGroups);
}
export { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

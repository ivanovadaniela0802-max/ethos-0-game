// Shared PBR material library. Every textured material samples world-scale UVs (worldUV) so one
// repeat = 2.5 m. Import { M } after initMaterials() has run.
import * as THREE from 'three';
import { TEX } from './textures.js';

export const M = {};

function pbr(set, opts = {}) {
  const t = TEX[set];
  const mat = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap || null,
    roughnessMap: t.armMap || null,
    aoMap: t.armMap || null,
    aoMapIntensity: 0.8,
    roughness: 1,
    metalness: 0,
    ...opts,
  });
  return mat;
}

function snowBlend(mat, k, col) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D( map, vMapUv );
        float lum = dot(sampledDiffuseColor.rgb, vec3(0.333));
        sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(${col.map((c) => c.toFixed(3)).join(',')}) * (0.82 + 0.3 * lum), ${k.toFixed(3)});
        diffuseColor *= sampledDiffuseColor;
      #endif`);
  };
  mat.customProgramCacheKey = () => `snow${k}`;
}

export function initMaterials() {
  // --- Ground & street ---------------------------------------------------
  // Wet dark winter asphalt: low roughness multiplier keeps sodium highlights on the wet film.
  M.asphalt = pbr('asphalt', { color: 0x6c7076, roughness: 0.52, normalScale: new THREE.Vector2(1.1, 1.1), envMapIntensity: 1.0 });
  M.asphaltDry = pbr('asphalt', { color: 0x7d8086, roughness: 0.85 });
  // The photo set is patchy snow over mud; blend its albedo toward compacted snow so the ground
  // reads as a continuous snow cover while keeping the photo's micro-detail and normals.
  M.snow = pbr('snow', { color: 0xe4ebf2, roughness: 1.0, normalScale: new THREE.Vector2(0.6, 0.6) });
  snowBlend(M.snow, 0.62, [0.8, 0.84, 0.88]);
  M.slush = pbr('snow', { color: 0x9aa3ac, roughness: 0.7, normalScale: new THREE.Vector2(0.55, 0.55) });
  snowBlend(M.slush, 0.35, [0.55, 0.57, 0.6]);
  M.pavers = pbr('pavers', { color: 0x8b8c8e, roughness: 0.8 });
  M.ballast = pbr('ballast', { color: 0x9a9690, roughness: 1.0, normalScale: new THREE.Vector2(1.4, 1.4) });

  // --- Built fabric ------------------------------------------------------
  M.concrete = pbr('concrete', { color: 0x9aa0a6, roughness: 1.0 });
  M.concreteDark = pbr('concrete', { color: 0x5d636a, roughness: 1.0 });
  M.concreteWet = pbr('concrete', { color: 0x6a7076, roughness: 0.6 });
  M.formwork = pbr('formwork', { color: 0xa8a9a6, roughness: 1.0 });
  M.brick = pbr('brick', { color: 0xb6a59c, roughness: 1.0 });
  M.corrugated = pbr('corrugated', { color: 0xb0a49a, roughness: 0.9, metalness: 0.35 });
  M.shutter = pbr('shutter', { color: 0x9ba2a8, roughness: 0.8, metalness: 0.45 });
  M.rust = pbr('rust', { color: 0xa88f80, roughness: 0.95, metalness: 0.4 });
  M.travertine = pbr('travertine', { color: 0xe3dbcd, roughness: 0.55 });

  // --- Luxury ------------------------------------------------------------
  M.marble = new THREE.MeshStandardMaterial({ map: TEX.marble.map, roughness: 0.1, metalness: 0.0, envMapIntensity: 1.15 });
  M.marbleDark = new THREE.MeshStandardMaterial({ map: TEX.marbleDark.map, roughness: 0.08, metalness: 0.0, envMapIntensity: 1.2 });
  M.walnut = pbr('walnut', { color: 0x7a5a44, roughness: 0.55, aoMap: null });
  M.walnutFluted = new THREE.MeshStandardMaterial({
    map: TEX.walnut.map, color: 0x6f513c, normalMap: TEX.fluteNormal, normalScale: new THREE.Vector2(1.6, 1.6),
    roughnessMap: TEX.walnut.armMap, roughness: 0.6,
  });
  M.brass = new THREE.MeshStandardMaterial({ color: 0xc9a465, metalness: 1.0, roughness: 0.28, envMapIntensity: 1.3 });
  M.velvet = new THREE.MeshStandardMaterial({ color: 0xeee6d6, roughness: 0.95 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0xd8ecf2, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });

  // --- Generic metals & finishes ----------------------------------------
  M.steelDark = new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.5, metalness: 0.8 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x8d949b, roughness: 0.38, metalness: 0.9 });
  M.brushedSteel = new THREE.MeshStandardMaterial({ color: 0xc7ccd1, roughness: 0.26, metalness: 1.0, envMapIntensity: 1.2 });
  M.aluminium = new THREE.MeshStandardMaterial({ color: 0xcfd5da, roughness: 0.32, metalness: 0.95 });
  M.blackPlastic = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.55, metalness: 0.0 });
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.9 });
  M.paintRed = new THREE.MeshStandardMaterial({ color: 0xa3241b, roughness: 0.5, metalness: 0.3 });
  M.woodPallet = pbr('formwork', { color: 0xc4a37a, roughness: 0.9, normalMap: null });
  M.cardboard = new THREE.MeshStandardMaterial({ color: 0x8d6d4a, roughness: 0.95 });
  M.ice = new THREE.MeshStandardMaterial({ color: 0xcfe0ec, roughness: 0.25, metalness: 0.0, transparent: true, opacity: 0.88 });

  // --- Emissive ----------------------------------------------------------
  M.warmWindow = new THREE.MeshStandardMaterial({ color: 0x2a1a0c, emissive: 0xffb25a, emissiveIntensity: 1.6, roughness: 0.3 });
  M.darkGlass = new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.08, metalness: 0.6, envMapIntensity: 1.2 });
  M.sodium = new THREE.MeshBasicMaterial({ color: 0xffc47a });
  return M;
}

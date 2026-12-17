// Texture library: real 1K Poly Haven PBR sets (albedo + normal + ARM) from /public/textures,
// plus high-resolution procedural maps (veined marble, fluted wood normals, smoke sprites, water).
// Every tiling surface uses world-scale UVs: one texture repeat = 2.5 m × 2.5 m (see worldUV()).
import * as THREE from 'three';
import { mulberry32 } from './util.js';

export const TILE_METERS = 2.5;
export const TEX = {};
let maxAniso = 8;

export const loadingManager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(loadingManager);

const SETS = [
  'asphalt', 'snow', 'formwork', 'concrete', 'brick', 'corrugated',
  'ballast', 'travertine', 'walnut', 'pavers', 'shutter', 'rust',
];

// ---------------------------------------------------------------------------
// Tileable value-noise FBM (used for procedural maps and fallbacks)
// ---------------------------------------------------------------------------
function makeNoise(seed, period) {
  const rand = mulberry32(seed);
  const size = period;
  const grid = new Float32Array(size * size);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const at = (x, y) => grid[((y % size + size) % size) * size + ((x % size + size) % size)];
  return function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

/** Tileable FBM sampler over [0,1)² with integer base frequency. */
function makeFBM(seed, baseFreq = 4, octaves = 5) {
  const layers = [];
  for (let o = 0; o < octaves; o++) {
    const f = baseFreq * (1 << o);
    layers.push({ f, n: makeNoise(seed + o * 97, f), amp: Math.pow(0.5, o) });
  }
  const norm = layers.reduce((s, l) => s + l.amp, 0);
  return (u, v) => {
    let s = 0;
    for (const l of layers) s += l.n(u * l.f, v * l.f) * l.amp;
    return s / norm;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function finishTex(tex, { srgb = false, repeat = true } = {}) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  if (tex.image) tex.needsUpdate = true;
  return tex;
}

/** Fallback FBM map if a photo texture cannot be fetched (offline). */
function fallbackCanvas(kind) {
  const N = 1024;
  const c = canvas(N, N);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  const fbm = makeFBM(kind.length * 13 + 7, 8, 6);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const n = fbm(x / N, y / N);
      const i = (y * N + x) * 4;
      const g = 60 + n * 90;
      img.data[i] = g; img.data[i + 1] = g; img.data[i + 2] = g + 6; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function loadMap(url, srgb, kind) {
  const tex = loader.load(url, undefined, undefined, () => {
    // Offline fallback: high-res FBM noise in place of the photo map.
    tex.image = fallbackCanvas(kind);
    tex.needsUpdate = true;
  });
  return finishTex(tex, { srgb });
}

// ---------------------------------------------------------------------------
// Procedural: polished veined Carrara marble (1024², tileable)
// ---------------------------------------------------------------------------
function makeMarble(dark = false) {
  const N = dark ? 512 : 1024;
  const c = canvas(N, N);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  const warp = makeFBM(dark ? 311 : 211, 3, 6);
  const fine = makeFBM(dark ? 977 : 877, 16, 3);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      const w = warp(u, v);
      // Diagonal vein field, periodic so the map tiles.
      const t1 = Math.sin(Math.PI * 2 * (u * 2 + v * 1) + w * 9.0);
      const t2 = Math.sin(Math.PI * 2 * (u * 1 - v * 3) + w * 13.0 + 1.7);
      const vein1 = Math.pow(1 - Math.min(1, Math.abs(t1) / 0.07), 2.2);
      const vein2 = Math.pow(1 - Math.min(1, Math.abs(t2) / 0.035), 2.0) * 0.6;
      const cloud = fine(u, v);
      const i = (y * N + x) * 4;
      if (!dark) {
        let r = 236 - cloud * 18, g = 233 - cloud * 18, b = 226 - cloud * 16;
        const vein = Math.max(vein1, vein2);
        r -= vein * 92; g -= vein * 95; b -= vein * 90;
        // Faint warm gold mineral bleed beside main veins.
        const halo = Math.pow(1 - Math.min(1, Math.abs(t1) / 0.22), 3) * 14;
        r += halo * 0.6; g += halo * 0.35;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b;
      } else {
        // Nero Marquina: black with thin white veins.
        const vein = Math.max(vein1 * 0.9, vein2);
        const base = 20 + cloud * 14;
        img.data[i] = base + vein * 170; img.data[i + 1] = base + vein * 168; img.data[i + 2] = base + 4 + vein * 165;
      }
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishTex(new THREE.CanvasTexture(c), { srgb: true });
}

// Vertical fluting normal map (40 flutes per 2.5 m tile ≈ 6 cm reeds).
function makeFluteNormal() {
  const W = 1024, H = 8, FLUTES = 40;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const p = (x / W) * FLUTES;
    const f = p - Math.floor(p); // 0..1 across one flute
    const s = (f - 0.5) * 2; // -1..1
    // Convex reed cross-section: slope of a semicircle, flattened near the groove.
    const slope = Math.abs(s) > 0.92 ? 0 : -s / Math.sqrt(Math.max(0.02, 1 - s * s)) * 0.55;
    const nx = slope / Math.sqrt(1 + slope * slope);
    const nz = 1 / Math.sqrt(1 + slope * slope);
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = 128;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishTex(new THREE.CanvasTexture(c));
}

// Tileable water ripple normal map from FBM height.
function makeWaterNormal() {
  const N = 512;
  const fbm = makeFBM(4242, 6, 5);
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = fbm(x / N, y / N);
  const c = canvas(N, N);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  const k = 5.5;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const l = h[y * N + ((x - 1 + N) % N)], r = h[y * N + ((x + 1) % N)];
      const d = h[((y - 1 + N) % N) * N + x], u = h[((y + 1) % N) * N + x];
      let nx = (l - r) * k, ny = (d - u) * k, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const i = (y * N + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishTex(new THREE.CanvasTexture(c));
}

// Soft 256² wispy cloud sprite for steam, smoke and breath.
function makeWispSprite(seed) {
  const N = 256;
  const c = canvas(N, N);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  const fbm = makeFBM(seed, 3, 5);
  const fbm2 = makeFBM(seed + 50, 6, 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x / N - 0.5, dy = y / N - 0.5;
      const r = Math.hypot(dx, dy) * 2; // 0 at centre, 1 at edge
      const n = fbm(x / N, y / N) * 0.65 + fbm2(x / N, y / N) * 0.35;
      const falloff = Math.max(0, 1 - Math.pow(r + (n - 0.5) * 0.55, 1.6));
      const a = Math.pow(falloff, 1.5) * (0.35 + n * 0.85);
      const i = (y * N + x) * 4;
      img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255;
      img.data[i + 3] = Math.min(255, a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishTex(new THREE.CanvasTexture(c), { srgb: true, repeat: false });
}

function makeRadialSprite(stops, size = 128) {
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finishTex(new THREE.CanvasTexture(c), { srgb: true, repeat: false });
}

/** Painted alpine panorama shown in the Sector 0 daylight window. */
function makeAlpineScreen() {
  const W = 1024, H = 384;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#7fb6e6'); sky.addColorStop(0.55, '#cfe6f6'); sky.addColorStop(1, '#f4f1e8');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const rand = mulberry32(77);
  const ridge = (baseY, amp, col, snowCap) => {
    ctx.beginPath(); ctx.moveTo(0, H);
    const pts = [];
    for (let x = 0; x <= W; x += 8) {
      const y = baseY - Math.abs(Math.sin(x * 0.006 + baseY) * amp) - Math.sin(x * 0.023) * amp * 0.25 - rand() * 6;
      pts.push([x, y]); ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    if (snowCap) {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      pts.forEach(([x, y]) => ctx.fillRect(x, y, 8, 10 + rand() * 14));
    }
  };
  ridge(230, 140, '#8a9bb0', true);
  ridge(290, 90, '#5d7086', true);
  ridge(340, 40, '#3e5a46', false);
  ctx.fillStyle = '#2f4a37';
  for (let i = 0; i < 90; i++) {
    const x = rand() * W, y = 330 + rand() * 50, s = 10 + rand() * 18;
    ctx.beginPath(); ctx.moveTo(x, y - s * 2); ctx.lineTo(x - s * 0.5, y); ctx.lineTo(x + s * 0.5, y); ctx.fill();
  }
  const sun = ctx.createRadialGradient(780, 70, 0, 780, 70, 120);
  sun.addColorStop(0, 'rgba(255,250,225,0.95)'); sun.addColorStop(1, 'rgba(255,250,225,0)');
  ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);
  return finishTex(new THREE.CanvasTexture(c), { srgb: true, repeat: false });
}

/** Sofia street-sign plate: deep-blue enamel with white Cyrillic lettering. */
export function makeSignTexture(text, { bg = '#1d3a6b', fg = '#f3f5f7', w = 1024, h = 256 } = {}) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = fg; ctx.lineWidth = 10; ctx.strokeRect(18, 18, w - 36, h - 36);
  // Grime and weathering
  const rand = mulberry32(text.length * 31);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(20,16,10,${rand() * 0.12})`;
    ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 18, 1 + rand() * 6);
  }
  ctx.fillStyle = fg;
  let size = 120;
  ctx.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`;
  while (ctx.measureText(text).width > w - 110 && size > 40) {
    size -= 4; ctx.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`;
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 6);
  return finishTex(new THREE.CanvasTexture(c), { srgb: true, repeat: false });
}

/** Simple painted canvas for gallery art in Sector 0. */
export function makeArtTexture(seed) {
  const W = 512, H = 340;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const rand = mulberry32(seed);
  const palettes = [
    ['#e9e2d3', '#1f2a36', '#b5543c', '#d6a85c'],
    ['#efe9de', '#2b4c5e', '#7f9aa3', '#1b1b1b'],
  ];
  const p = palettes[seed % palettes.length];
  ctx.fillStyle = p[0]; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = p[1 + Math.floor(rand() * 3)];
    ctx.globalAlpha = 0.65 + rand() * 0.35;
    if (rand() > 0.5) {
      ctx.beginPath(); ctx.arc(rand() * W, rand() * H, 30 + rand() * 110, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillRect(rand() * W * 0.8, rand() * H * 0.8, 40 + rand() * 220, 8 + rand() * 120);
    }
  }
  ctx.globalAlpha = 1;
  return finishTex(new THREE.CanvasTexture(c), { srgb: true, repeat: false });
}

export function initTextures(renderer) {
  maxAniso = renderer.capabilities.getMaxAnisotropy();
  for (const name of SETS) {
    TEX[name] = {
      map: loadMap(`/textures/${name}_diff.jpg`, true, name),
      normalMap: loadMap(`/textures/${name}_nor.jpg`, false, name + 'n'),
      armMap: loadMap(`/textures/${name}_arm.jpg`, false, name + 'a'),
    };
  }
  TEX.marble = { map: makeMarble(false) };
  TEX.marbleDark = { map: makeMarble(true) };
  TEX.fluteNormal = makeFluteNormal();
  TEX.waterNormal = makeWaterNormal();
  TEX.wisp = [makeWispSprite(11), makeWispSprite(29), makeWispSprite(53)];
  TEX.fireGlow = makeRadialSprite([[0, 'rgba(255,236,190,1)'], [0.25, 'rgba(255,160,60,0.85)'], [0.6, 'rgba(220,70,15,0.25)'], [1, 'rgba(120,20,0,0)']]);
  TEX.spark = makeRadialSprite([[0, 'rgba(255,250,220,1)'], [0.3, 'rgba(255,190,90,0.9)'], [1, 'rgba(255,90,10,0)']], 32);
  TEX.flake = makeRadialSprite([[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(240,246,255,0.7)'], [1, 'rgba(240,246,255,0)']], 32);
  TEX.lampGlow = makeRadialSprite([[0, 'rgba(255,214,150,0.9)'], [0.3, 'rgba(255,170,80,0.35)'], [1, 'rgba(255,140,50,0)']]);
  TEX.alpine = makeAlpineScreen();
  return TEX;
}

/**
 * Rewrite a geometry's UVs with box (tri-planar style) projection in metres so that one
 * texture repeat always equals `tile` metres, regardless of mesh size. Call after the
 * geometry is in its final metric size (rotate/translate the geometry, not the mesh scale).
 */
export function worldUV(geo, tile = TILE_METERS, ox = 0, oy = 0, oz = 0) {
  const pos = geo.attributes.position;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + ox, y = pos.getY(i) + oy, z = pos.getZ(i) + oz;
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = -z; }
    else if (ax >= az) { u = nor.getX(i) > 0 ? -z : z; v = y; }
    else { u = nor.getZ(i) > 0 ? x : -x; v = y; }
    uv[i * 2] = u / tile;
    uv[i * 2 + 1] = v / tile;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

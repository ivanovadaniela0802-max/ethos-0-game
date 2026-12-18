// ETHOS 0 — entry point and game loop.
// Renderer + post (PCF shadows, PMREM reflections, ACES, desktop bloom / mobile direct fast-path),
// intro flyover, survival stats, scavenging, branching dialogues, three missions with achievements & both endings.
import '../style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { T, getLang, setLang, onLang } from '../i18n.js';
import { Input } from '../input.js';
import { initTextures, loadingManager } from '../core/textures.js';
import { initMaterials } from '../core/materials.js';
import { LightManager } from '../core/lights.js';
import { staticBatch } from '../core/batch.js';
import { clamp, damp, lerp, smooth, isTouchDevice } from '../core/util.js';
import { SpriteFX, createSnow } from '../fx/particles.js';
import { createHuman } from '../characters/human.js';
import { buildCity, BOUNDS, CANAL, BRIDGES } from '../world/city.js';
import { buildBunker } from '../world/bunker.js';
import { audio } from '../audio/audio.js';
import { HUD } from './hud.js';

const $ = (id) => document.getElementById(id);
const DEBUG = /[?&]debug\b/.test(location.search);
const TOUCH = isTouchDevice();
if (TOUCH) document.body.classList.add('touch');

// Unlock Web Audio on the very first user gesture anywhere on the page
['pointerdown', 'touchstart', 'keydown'].forEach((ev) => {
  window.addEventListener(ev, () => audio.unlock(), { once: true, passive: true });
});

// =============================================================================
// Renderer, scene, camera, post-processing
// =============================================================================
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !TOUCH, powerPreference: 'high-performance', stencil: false });
renderer.info.autoReset = false;
const PR = Math.min(window.devicePixelRatio || 1, TOUCH ? 1.1 : 1.5);
renderer.setPixelRatio(PR);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
if (TOUCH) {
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const FOG_CITY = 0x0c121a;
scene.fog = new THREE.FogExp2(FOG_CITY, 0.021);
scene.background = new THREE.Color(FOG_CITY);

const camera = new THREE.PerspectiveCamera(TOUCH ? 72 : 68, window.innerWidth / window.innerHeight, 0.05, 420);
camera.rotation.order = 'YXZ';
scene.add(camera);

// Phones use direct ACES hardware rendering (2-3x faster on mobile GPUs); desktop uses EffectComposer + Bloom
const usePost = !TOUCH;
let composer = null;
let bloom = null;
if (usePost) {
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(PR);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.46, 0.52, 0.86);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

initTextures(renderer);
initMaterials();

// Environment maps: a dim night city (sodium glow on the horizon) and a warm interior for Sector 0
const pmrem = new THREE.PMREMGenerator(renderer);
const skyVS = 'varying vec3 vP; void main(){ vP = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }';
const skyFS = `varying vec3 vP; uniform float uBright;
  float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  void main(){
    vec3 d = normalize(vP); float h = d.y;
    vec3 zen = vec3(0.010, 0.016, 0.028), hor = vec3(0.075, 0.062, 0.058), glow = vec3(0.16, 0.085, 0.04);
    vec3 c = mix(hor, zen, pow(clamp(h, 0.0, 1.0), 0.45));
    c += glow * pow(1.0 - clamp(abs(h), 0.0, 1.0), 10.0) * 0.9;
    vec2 uv = d.xz / max(0.15, h + 0.35) * 2.2;
    float cl = n2(uv) * 0.6 + n2(uv * 2.3) * 0.3 + n2(uv * 5.1) * 0.1;
    c += vec3(0.05, 0.045, 0.05) * smoothstep(0.45, 0.95, cl) * smoothstep(0.0, 0.3, h);
    vec3 moonDir = normalize(vec3(-0.45, 0.55, -0.7));
    float m = max(0.0, dot(d, moonDir));
    c += vec3(0.25, 0.3, 0.38) * pow(m, 60.0) * 0.6 + vec3(0.08, 0.1, 0.14) * pow(m, 6.0) * 0.5;
    if (h < 0.0) c = mix(hor * 0.6, vec3(0.012), clamp(-h * 3.0, 0.0, 1.0));
    gl_FragColor = vec4(c * uBright, 1.0);
  }`;
const skyMat = new THREE.ShaderMaterial({ vertexShader: skyVS, fragmentShader: skyFS, uniforms: { uBright: { value: 1 } }, side: THREE.BackSide, depthWrite: false, fog: false });
const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 16), skyMat);
sky.renderOrder = -10;
sky.frustumCulled = false;
scene.add(sky);

function makeCityEnv() {
  const s = new THREE.Scene();
  const m = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 14), new THREE.ShaderMaterial({ vertexShader: skyVS.replace('p.xyww', 'p'), fragmentShader: skyFS, uniforms: { uBright: { value: 2.2 } }, side: THREE.BackSide }));
  s.add(m);
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.8, 1.1) });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), lampMat);
    p.position.set(Math.cos(a) * 30, 6 + (i % 3) * 3, Math.sin(a) * 30);
    s.add(p);
  }
  const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.8, 0.35) });
  for (let i = 0; i < 24; i++) {
    const a = Math.random() * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.6), winMat);
    p.position.set(Math.cos(a) * 40, 4 + Math.random() * 18, Math.sin(a) * 40);
    p.lookAt(0, p.position.y, 0);
    s.add(p);
  }
  return pmrem.fromScene(s, 0.02).texture;
}
const envCity = makeCityEnv();
const envBunker = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envCity;
scene.environmentIntensity = 0.55;

// Lights: soft night hemisphere + cold moonlight with shadows that follow the player
const hemi = new THREE.HemisphereLight(0x46587a, 0x1d1712, 0.55);
scene.add(hemi);
const moon = new THREE.DirectionalLight(0xa9bddf, 0.62);
moon.castShadow = true;
moon.shadow.mapSize.set(TOUCH ? 512 : 2048, TOUCH ? 512 : 2048);
const SC = TOUCH ? 24 : 30;
Object.assign(moon.shadow.camera, { left: -SC, right: SC, top: SC, bottom: -SC, near: 1, far: 130 });
moon.shadow.bias = -0.0005;
moon.shadow.normalBias = 0.035;
moon.shadow.radius = TOUCH ? 1 : 3;
scene.add(moon, moon.target);
const MOON_DIR = new THREE.Vector3(-0.45, 0.85, -0.55).normalize();

// Personal flashlight (always in the scene, intensity toggled -> no shader recompiles)
const flash = new THREE.SpotLight(0xfff0d8, 0, 30, 0.42, 0.5, 1.4);
flash.position.set(0.18, -0.12, 0);
flash.target.position.set(0, -0.6, -6);
camera.add(flash, flash.target);

const lights = new LightManager(scene, TOUCH ? 6 : 12);
const fx = new SpriteFX(scene, { budget: TOUCH ? 120 : 340 });
const snow = createSnow(scene, TOUCH ? 600 : 2000);

// =============================================================================
// World
// =============================================================================
const W = buildCity({ scene, lights, fx, createHuman });
const batch = staticBatch(W.staticRoot, scene);
const bunker = buildBunker(scene, { createHuman });
const hud = new HUD(W.map);
const input = new Input(canvas, { onFirstGesture: () => audio.unlock() });
if (DEBUG) console.info('[ETHOS 0] static batch', batch);

// Remember initial state for full resets
W.barrels.forEach((b) => { b.lit0 = b.lit; });
const MIRA_HOME = W.mira.root.position.clone();
const MIRA_YAW = W.mira.root.rotation.y;

// Player character (procedural civilian, 1.75 m)
const playerModel = createHuman('player', { seed: 3 });
scene.add(playerModel.root);
playerModel.root.visible = false;
if (DEBUG) console.info('[ETHOS 0] player height', playerModel.height, 'measured', playerModel.measuredHeight.toFixed(3));

// Visible 3D emerald beacon for the Sector 0 Gate during the final decision stage
const gateBeacon = (() => {
  const g = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x4ade80, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.15, 14, 18, 1, true), beamMat);
  beam.position.y = 7;
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x4ade80, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.55, 32), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  g.add(beam, ring);
  g.position.set(W.tower.gateWorld.x, 0, W.tower.gateWorld.z);
  g.visible = false;
  g.userData = { beamMat, ring };
  scene.add(g);
  return g;
})();

// Diegetic proximity markers
const markerTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,190,110,0.95)'; g.lineWidth = 7;
  g.beginPath(); g.arc(64, 64, 40, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(255,200,130,0.95)'; g.beginPath(); g.arc(64, 64, 11, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const markers = [];
for (let i = 0; i < 6; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, transparent: true, depthWrite: false, depthTest: true, fog: false, opacity: 0 }));
  s.scale.setScalar(0.34); s.visible = false; s.renderOrder = 8;
  scene.add(s); markers.push(s);
}

// Screen frost texture
(() => {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(N / 2, N / 2, N * 0.22, N / 2, N / 2, N * 0.72);
  grd.addColorStop(0, 'rgba(200,225,255,0)'); grd.addColorStop(0.6, 'rgba(200,225,255,0.18)'); grd.addColorStop(1, 'rgba(225,240,255,0.75)');
  g.fillStyle = grd; g.fillRect(0, 0, N, N);
  g.strokeStyle = 'rgba(235,245,255,0.35)'; g.lineWidth = 1;
  for (let i = 0; i < 220; i++) {
    const a = Math.random() * Math.PI * 2, r = N * (0.36 + Math.random() * 0.2);
    let x = N * 0.5 + Math.cos(a) * r, y = N * 0.5 + Math.sin(a) * r;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += Math.cos(a + (Math.random() - 0.5) * 1.6) * 9; y += Math.sin(a + (Math.random() - 0.5) * 1.6) * 9; g.lineTo(x, y); }
    g.stroke();
  }
  $('fx-frost').style.backgroundImage = `url(${c.toDataURL()})`;
})();

// =============================================================================
// Game state
// =============================================================================
const START = { x: -33, z: 33.5, yaw: Math.PI / 2 };
const PARTS = { 1: ['alu', 'wheels', 'tarp'], 2: ['panels', 'heater'], 3: ['valve', 'cable'] };
const player = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, vel: new THREE.Vector3(), push: new THREE.Vector3(), speed: 0, bob: 0, lastBobSin: 0, modelYaw: 0, breathT: 0 };
let G = null;
let state = 'title'; // title | intro | play | ending
let modal = null; // tutorial | dialogue | choice | freeze | ending
let thirdPerson = false;
let flashOn = false;
let elapsed = 0;

function newGame() {
  G = {
    mission: 1, stage: 'collect',
    stats: { warmth: 82, energy: 85, dignity: 60, respect: 10 },
    inv: { thermos: 0, kindling: 0, layers: 0 },
    perk1: false, perk2: false, perk3: false,
    hogoT: 0, gridT: 0, crank: 0, crankTick: 0,
    gateOpen: false, routeMarked: false, miraHelped: false,
    searches: 0, soupReady: 0, droneCd: 0, alert: 0,
    world: 'city', ending: null, endT: 0, seenEnding: G ? G.seenEnding : {},
    cine: null, hold: { id: null, t: 0 }, resting: 0, warming: 0, achievements: 0,
  };
  player.pos.set(START.x, 0, START.z); player.yaw = START.yaw; player.pitch = -0.04;
  player.vel.set(0, 0, 0); player.push.set(0, 0, 0); player.modelYaw = START.yaw + Math.PI;

  W.hogo.setBuild(0); W.grid.setLit(0); W.wagon.setLit(0);
  W.soupKitchen.visible = false; W.soupSteam.active = false;
  W.gridPeople.forEach((h) => { h.root.visible = false; });
  W.wagonPeople.forEach((h) => { h.root.visible = false; });
  W.walkers.forEach((w, i) => { w.h.root.visible = false; w.s = (i * 7.3) % (w.len * 0.4); });
  W.kamen.root.visible = false;
  W.mira.root.visible = true; W.mira.root.position.copy(MIRA_HOME); W.mira.root.rotation.y = MIRA_YAW; W.mira.setAction('cold');
  Object.values(W.parts).forEach((p) => { p.collected = false; p.group.visible = p.mission === 1; });
  W.thermosSets.forEach((s) => { s.taken = false; s.consumable.visible = true; s.emitter.active = true; });
  W.dumpsters.forEach((d) => { d.searched = false; d.refillAt = 0; });
  W.barrels.forEach((b) => b.setLit(b.lit0));
  W.valveInstalled.visible = false; W.valveSteam.active = false; W.valveInstalled.position.y = 1.2; G.crank = 0;
  gateBeacon.visible = false;
  if (W.heatPipeMat) { W.heatPipeMat.emissive = W.heatPipeMat.emissive || new THREE.Color(); W.heatPipeMat.emissive.setHex(0x000000); }
  for (let i = 0; i < 20; i++) W.tower.update(1, false);
  setWorld('city');
  refreshMission();
  hud.el.badge.classList.add('hidden');
  if (TOUCH) renderer.shadowMap.needsUpdate = true;
}

// =============================================================================
// UI text, language, buttons
// =============================================================================
function applyText() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const v = T(el.dataset.i18n);
    if (typeof v === 'string') el.textContent = v;
  });
  $('title-lang').textContent = getLang() === 'bg' ? 'BG · en' : 'bg · EN';
  $('btn-lang').textContent = getLang() === 'bg' ? 'EN' : 'BG';
  $('btn-start').textContent = loaded ? T('btnStart') : T('btnLoading');
  updateSoundLabels();
  hud.relabel();
  $('bunker-badge').textContent = T('bunkerBadge');
  if (G) refreshMission();
  if (modal === 'tutorial') renderTutorial();
  if (modal === 'dialogue' && dlg) renderDialogue();
  if (modal === 'ending') renderEnding();
  if (state === 'intro') $('intro-text').textContent = T('introSlides')[intro.slide] || '';
  $('btn-cam').title = thirdPerson ? T('cam1st') : T('cam3rd');
}
function updateSoundLabels() {
  $('title-sound').textContent = audio.muted ? T('soundOff') : T('soundOn');
  $('btn-sound').textContent = audio.muted ? '🔇' : '🔊';
}
onLang(applyText);
const toggleLang = () => { setLang(getLang() === 'bg' ? 'en' : 'bg'); audio.uiClick(); };
$('title-lang').addEventListener('click', toggleLang);
$('btn-lang').addEventListener('click', toggleLang);
const toggleSound = () => { audio.unlock(); audio.toggleMute(); updateSoundLabels(); };
$('title-sound').addEventListener('click', toggleSound);
$('btn-sound').addEventListener('click', toggleSound);
$('btn-cam').addEventListener('click', () => toggleCam());
$('btn-flash').addEventListener('click', () => toggleFlash());
$('btn-drink').addEventListener('click', (e) => { e.preventDefault(); drinkThermos(); });
['btn-cam', 'btn-flash', 'btn-sound', 'btn-lang', 'btn-drink'].forEach((id) => $(id).addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true }));

function toggleCam() { thirdPerson = !thirdPerson; $('btn-cam').classList.toggle('on', thirdPerson); $('btn-cam').title = thirdPerson ? T('cam1st') : T('cam3rd'); audio.uiClick(); }
function toggleFlash() { flashOn = !flashOn; $('btn-flash').classList.toggle('on', flashOn); audio.uiClick(); }

// Fast non-blocking load: enable Start as soon as core assets arrive or after 1.2 s max
let loaded = false;
const setLoaded = () => {
  if (loaded) return;
  loaded = true;
  window.__ethosReady = true;
  $('load-bar').querySelector('i').style.width = '100%';
  const b = $('btn-start'); b.disabled = false; b.textContent = T('btnStart');
  try {
    if (renderer.compileAsync) renderer.compileAsync(scene, camera).catch(() => {});
  } catch { /* optional shader warm-up */ }
};
loadingManager.onProgress = (_u, l, t) => { $('load-bar').querySelector('i').style.width = `${Math.round((l / Math.max(1, t)) * 100)}%`; };
loadingManager.onLoad = setLoaded;
loadingManager.onError = (url) => { console.warn('[ETHOS 0] asset failed, using fallback:', url); };
setTimeout(setLoaded, 1200);

$('btn-start').addEventListener('click', () => {
  if (!loaded) return;
  audio.unlock();
  // Prime audio beds immediately so there is zero multi-second sound delay
  audio.update(0.1, { scene: 'intro', fire: 0.15, steam: 0.15, drone: 0, wind: 0.75, indoor: false, speed: 0 });
  audio.uiClick();
  $('title').classList.add('hidden');
  newGame();
  startIntro();
});

// =============================================================================
// Intro flyover (~16 s, 4 subtitles, skippable)
// =============================================================================
const intro = {
  t: 0, dur: 16, slide: -1,
  cam: new THREE.CatmullRomCurve3([[46, 26, 47], [38, 18, 31], [24, 11, 16], [-2, 9, 1], [-30, 12, -8], [-52, 10, 6], [-40, 5, 30], [-33.4, 1.64, 33.5]].map((p) => new THREE.Vector3(...p))),
  look: new THREE.CatmullRomCurve3([[54, 12, 28], [30, 3, 8], [4, 1, 2], [-30, 3, -14], [-50, 6, -30], [-46, 2, 26], [-44, 1.2, 33], [-40, 1.5, 33.5]].map((p) => new THREE.Vector3(...p))),
};
function startIntro() {
  state = 'intro';
  intro.t = 0; intro.slide = -1;
  playerModel.root.visible = false;
  $('intro').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('intro-text').textContent = '';
}
function endIntro() {
  if (state !== 'intro') return;
  $('intro').classList.add('hidden');
  state = 'play';
  player.yaw = START.yaw; player.pitch = -0.04;
  $('hud').classList.remove('hidden');
  openTutorial();
}
$('btn-skip').addEventListener('click', () => { audio.uiClick(); endIntro(); });
$('btn-skip').addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
function updateIntro(dt) {
  intro.t += dt;
  const u = clamp(intro.t / intro.dur, 0, 1);
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  const k = lerp(u, e, 0.6);
  camera.position.copy(intro.cam.getPointAt(k));
  camera.lookAt(intro.look.getPointAt(k));
  const slide = Math.min(3, Math.floor(intro.t / 4));
  if (slide !== intro.slide) {
    intro.slide = slide;
    const el = $('intro-text');
    el.classList.add('out');
    setTimeout(() => { el.textContent = T('introSlides')[slide]; el.classList.remove('out'); }, 380);
  }
  $('intro-progress').querySelector('i').style.width = `${u * 100}%`;
  if (intro.t >= intro.dur + 0.4) endIntro();
}

// =============================================================================
// Tutorial, dialogue, choice, freeze and ending modals
// =============================================================================
function renderTutorial() {
  const touch = TOUCH || input.touchMode;
  $('tut-title').textContent = T(touch ? 'tutMobileTitle' : 'tutDesktopTitle');
  const rows = $('tut-rows'); rows.innerHTML = '';
  for (const [k, d] of T(touch ? 'tutMobile' : 'tutDesktop')) {
    const r = document.createElement('div'); r.className = 'tut-row';
    const kb = document.createElement('kbd'); kb.textContent = k;
    const sp = document.createElement('span'); sp.textContent = d;
    r.append(kb, sp); rows.appendChild(r);
  }
  const legTitle = document.querySelector('[data-i18n="legendTitle"]');
  if (legTitle) legTitle.textContent = T('legendTitle');
  hud.renderLegend();
}
function openTutorial() { modal = 'tutorial'; renderTutorial(); $('tutorial').classList.remove('hidden'); }
$('btn-tut').addEventListener('click', () => { audio.uiClick(); $('tutorial').classList.add('hidden'); modal = null; input.reset(); });

let dlg = null;
let lastDlgPickAt = 0;
function openDialogue(d) {
  dlg = d; modal = 'dialogue';
  renderDialogue();
  $('dialogue').classList.remove('hidden');
  audio.dialogue();
}
function renderDialogue() {
  $('dlg-name').textContent = T(dlg.name);
  $('dlg-text').textContent = T(dlg.text);
  const box = $('dlg-choices'); box.innerHTML = '';
  box.classList.toggle('single', dlg.choices.length === 1);
  dlg.choices.forEach((c, i) => {
    const b = document.createElement('button');
    const n = document.createElement('span'); n.className = 'num'; n.textContent = String(i + 1);
    b.append(n, document.createTextNode(T(c.label)));
    if (c.sub) { const s = document.createElement('small'); s.textContent = T(c.sub); b.append(s); }
    b.disabled = !!c.disabled;
    b.addEventListener('click', () => pickChoice(i));
    box.appendChild(b);
  });
}
function pickChoice(i) {
  if (!dlg) return;
  const now = performance.now();
  if (now - lastDlgPickAt < 160) return;
  const c = dlg.choices[i];
  if (!c || c.disabled) return;
  lastDlgPickAt = now;
  audio.uiClick();
  c.pick();
}
function closeDialogue() { $('dialogue').classList.add('hidden'); dlg = null; modal = null; input.reset(); }
const reply = (name, text, after) => openDialogue({ name, text, choices: [{ label: 'btnContinue', pick: () => { closeDialogue(); after && after(); } }] });

// Reliable keyboard shortcuts for dialogue choices (1 / 2 / Enter) regardless of button focus
window.addEventListener('keydown', (e) => {
  if (modal === 'dialogue' && dlg) {
    if (e.key === '1' || e.code === 'Digit1' || e.code === 'Numpad1') { e.preventDefault(); pickChoice(0); }
    else if (e.key === '2' || e.code === 'Digit2' || e.code === 'Numpad2') { e.preventDefault(); pickChoice(1); }
    else if (dlg.choices.length === 1 && (e.key === 'Enter' || e.code === 'Space')) { e.preventDefault(); pickChoice(0); }
  } else if (modal === 'tutorial' && (e.key === 'Enter' || e.key === 'Escape')) {
    e.preventDefault();
    $('btn-tut').click();
  }
});

$('btn-choice-a').addEventListener('click', () => { audio.uiClick(); $('choice').classList.add('hidden'); modal = null; goEndingA(); });
$('btn-choice-b').addEventListener('click', () => { audio.uiClick(); $('choice').classList.add('hidden'); modal = null; goEndingB(); });
$('btn-respawn').addEventListener('click', () => { audio.uiClick(); respawn(); });
$('btn-other').addEventListener('click', () => {
  audio.uiClick();
  $('ending').classList.add('hidden'); modal = null;
  if (G.ending === 'A') goEndingB(); else goEndingA();
});
$('btn-replay').addEventListener('click', () => {
  audio.uiClick();
  $('ending').classList.add('hidden'); modal = null;
  fade(true);
  setTimeout(() => { newGame(); state = 'play'; startIntro(); fade(false); }, 650);
});

function renderEnding() {
  const A = G.ending === 'A';
  $('end-kicker').textContent = T(A ? 'endAKicker' : 'endBKicker');
  $('end-title').textContent = T(A ? 'endATitle' : 'endBTitle');
  $('end-body').textContent = T(A ? 'endABody' : 'endBBody');
  const s = G.stats;
  const st = $('end-stats'); st.innerHTML = '';
  [['🔥', 'statWarmth', s.warmth], ['⚡', 'statEnergy', s.energy], ['◈', 'statDignity', s.dignity], ['✦', 'statRespect', s.respect]].forEach(([i, k, v]) => {
    const sp = document.createElement('span'); sp.textContent = `${i} ${T(k)} ${Math.round(v)}%`; st.appendChild(sp);
  });
  const ach = document.createElement('span'); ach.textContent = `🏅 ${G.achievements} / 3`; st.appendChild(ach);
}
function showEnding() {
  modal = 'ending';
  G.seenEnding[G.ending] = true;
  renderEnding();
  $('ending').classList.remove('hidden');
}

function fade(on) { $('fx-fade').style.opacity = on ? '1' : '0'; }

// =============================================================================
// Missions & Radar Navigation Routes
// =============================================================================
function refreshMission(flash = false) {
  if (!G) return;
  if (G.world === 'bunker') { hud.setMission('zoneBunker', 'bunkerBadge', []); return; }
  const m = G.mission;
  const parts = (PARTS[m] || []).map((id) => ({ key: W.parts[id].key, done: W.parts[id].collected }));
  let goal = '';
  if (m === 1) goal = G.stage === 'collect' ? 'm1Collect' : 'm1Build';
  else if (m === 2) goal = G.stage === 'talk' ? 'm2Talk' : G.stage === 'collect' ? 'm2Collect' : 'm2Build';
  else if (m === 3) goal = G.stage === 'talk' ? 'm3Talk' : G.stage === 'collect' ? 'm3Collect' : 'm3Build';
  else goal = 'm4Goal';
  const showParts = (m <= 3) && G.stage !== 'talk';
  hud.setMission(m <= 3 ? `m${m}Tag` : 'm4Tag', goal, showParts ? parts : [], flash);
}

function objective() {
  if (!G || G.world !== 'city') return null;
  const m = G.mission;
  if (m <= 3 && G.stage === 'collect') {
    let best = null, bd = Infinity;
    for (const id of PARTS[m]) {
      const p = W.parts[id];
      if (p.collected) continue;
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best ? { x: best.x, z: best.z } : null;
  }
  if (m === 1) return { x: W.hogoSpot.x, z: W.hogoSpot.z };
  if (m === 2) return G.stage === 'talk' ? { x: W.kamen.root.position.x, z: W.kamen.root.position.z } : { x: W.gridSpot.x, z: W.gridSpot.z };
  if (m === 3) return G.stage === 'talk' ? { x: W.mira.root.position.x, z: W.mira.root.position.z } : { x: W.valveSpot.x, z: W.valveSpot.z };
  if (m === 4 || G.gateOpen) return { x: W.tower.gateWorld.x, z: W.tower.gateWorld.z };
  return null;
}

/** Builds a clear walkable dashed route on the radar (routing across bridges & depot gates). */
function buildRadarRoute(target) {
  if (!target || !G || G.world !== 'city') return null;
  const px = player.pos.x, pz = player.pos.z;
  if (Math.hypot(target.x - px, target.z - pz) < 3.2) return null;
  const pts = [{ x: px, z: pz }];
  const inDepot = (x, z) => x > 28 && z < -38.5;
  const pDepot = inDepot(px, pz);
  const tDepot = inDepot(target.x, target.z);

  // Route cleanly out of the Hadzhi Dimitar depot fence gate
  if (pDepot && !tDepot) {
    pts.push({ x: 37.5, z: -42 }, { x: 37.5, z: -35.5 });
  }

  const last = pts[pts.length - 1];
  const pSouth = last.z > CANAL.z2;
  const pNorth = last.z < CANAL.z1;
  const tSouth = target.z > CANAL.z2;
  const tNorth = target.z < CANAL.z1;

  // Route across the nearest Vladayska River bridge when crossing north <-> south
  if ((pSouth && tNorth) || (pNorth && tSouth)) {
    let bestBr = BRIDGES[0];
    let bestCost = Infinity;
    for (const b of BRIDGES) {
      const cost = Math.abs(last.x - b.x) + Math.abs(target.x - b.x);
      if (cost < bestCost) { bestCost = cost; bestBr = b; }
    }
    if (bestBr) {
      const zEnter = pSouth ? CANAL.z2 + 2.2 : CANAL.z1 - 2.2;
      const zExit = pSouth ? CANAL.z1 - 2.2 : CANAL.z2 + 2.2;
      pts.push({ x: bestBr.x, z: zEnter }, { x: bestBr.x, z: zExit });
    }
  }

  // Route cleanly into the Hadzhi Dimitar depot fence gate
  if (!pDepot && tDepot) {
    pts.push({ x: 37.5, z: -35.5 }, { x: 37.5, z: -42 });
  }

  pts.push({ x: target.x, z: target.z });
  return pts;
}

function addStat(k, v) { G.stats[k] = clamp(G.stats[k] + v, 0, 100); }

function collectPart(p) {
  p.collected = true;
  p.group.visible = false;
  audio.pickup();
  hud.toast(T('tCollected') + T(p.key), 'good');
  addStat('respect', 2);
  if (PARTS[G.mission].every((id) => W.parts[id].collected)) G.stage = 'build';
  refreshMission(true);
}

function startCine(o) {
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(o.vantage, o.look, new THREE.Vector3(0, 1, 0)));
  G.cine = { t: 0, q, ...o };
}

function buildHogo() {
  audio.build();
  startCine({
    vantage: new THREE.Vector3(-41.6, 2.1, 36.4), look: new THREE.Vector3(-45.5, 0.4, 33), dur: 4.2,
    onUpdate: (k) => W.hogo.setBuild(smooth(clamp((k - 0.12) / 0.7, 0, 1))),
    onDone: () => {
      W.hogo.setBuild(1);
      G.perk1 = true; G.achievements++;
      hud.achievement('ach1', 'ach1Perk'); audio.achievement();
      addStat('dignity', 12); addStat('respect', 12); addStat('warmth', 20);
      W.kamen.root.visible = true; W.kamen.setAction('warmHands');
      G.mission = 2; G.stage = 'talk';
      refreshMission(true);
      if (TOUCH) renderer.shadowMap.needsUpdate = true;
    },
  });
}

function wakeGrid() {
  audio.build();
  startCine({
    vantage: new THREE.Vector3(-34, 7.5, -6), look: new THREE.Vector3(-50, 6.5, -30), dur: 5.0,
    onUpdate: (k) => W.grid.setLit(clamp((k - 0.12) / 0.66, 0, 1)),
    onDone: () => {
      W.grid.setLit(1);
      W.soupKitchen.visible = true; W.soupSteam.active = true;
      W.gridPeople.forEach((h, i) => { h.root.visible = true; h.setAction(i % 2 ? 'idle' : 'warmHands'); });
      G.perk2 = true; G.achievements++;
      hud.achievement('ach2', 'ach2Perk'); audio.achievement();
      addStat('dignity', 15); addStat('respect', 18);
      G.mission = 3; G.stage = 'talk';
      refreshMission(true);
      if (TOUCH) renderer.shadowMap.needsUpdate = true;
    },
  });
}

function wagonConnected() {
  W.wagon.setLit(1);
  W.valveSteam.rate = 2;
  if (W.heatPipeMat) W.heatPipeMat.emissive.setHex(0x3a0d05);
  W.wagonPeople.forEach((h) => { h.root.visible = true; h.setAction('idle'); });
  if (G.miraHelped) { W.mira.root.position.set(51, 0, -47.2); W.mira.root.rotation.y = 2.6; W.mira.setAction('idle'); }
  audio.steamBurst();
  startCine({
    vantage: new THREE.Vector3(66, 4.2, -41), look: new THREE.Vector3(46, 1.8, -50), dur: 4.2,
    onDone: () => {
      G.perk3 = true; G.achievements++;
      G.stats.respect = 100;
      hud.achievement('ach3', 'ach3Perk'); audio.achievement();
      G.mission = 4; G.stage = 'gate';
      G.gateOpen = true;
      gateBeacon.visible = true;
      audio.gateOpen();
      refreshMission(true);
      setTimeout(() => {
        if (state !== 'play' || G.mission !== 4) return;
        openDialogue({
          name: 'sectorName', text: 'sectorText',
          choices: [{ label: 'btnContinue', pick: () => { closeDialogue(); hud.toast(T('tGateOpen'), 'good'); refreshMission(true); } }],
        });
      }, 1100);
    },
  });
}

function talkKamen() {
  openDialogue({
    name: 'kamenName', text: 'kamenText',
    choices: [
      { label: 'kamenA', pick: () => { addStat('respect', 6); reply('kamenName', 'kamenReplyA', startM2Collect); } },
      { label: 'kamenB', pick: () => { addStat('dignity', 4); reply('kamenName', 'kamenReplyB', startM2Collect); } },
    ],
  });
}
function startM2Collect() {
  G.stage = 'collect';
  PARTS[2].forEach((id) => { W.parts[id].group.visible = true; });
  refreshMission(true);
}

function talkMira() {
  const hasThermos = G.inv.thermos > 0;
  const canFire = !hasThermos && (W.miraBarrel.lit || G.inv.kindling > 0);
  const helpLabel = hasThermos ? 'miraAThermos' : canFire ? 'miraAFire' : 'miraAThermos';
  openDialogue({
    name: 'miraName', text: 'miraText',
    choices: [
      {
        label: helpLabel, disabled: !hasThermos && !canFire, sub: !hasThermos && !canFire ? 'tNoThermos' : null,
        pick: () => {
          if (hasThermos) { G.inv.thermos--; audio.drink(); }
          else if (!W.miraBarrel.lit) { G.inv.kindling--; W.miraBarrel.setLit(true); audio.ignite(); }
          G.miraHelped = true; G.routeMarked = true;
          addStat('dignity', 15); addStat('respect', 15);
          W.mira.setAction('warmHands');
          reply('miraName', 'miraReplyA', () => { hud.toast(T('tRouteMarked'), 'good'); startM3Collect(); });
        },
      },
      { label: 'miraB', pick: () => { addStat('dignity', -5); reply('miraName', 'miraReplyB', startM3Collect); } },
    ],
  });
}
function startM3Collect() {
  G.stage = 'collect';
  PARTS[3].forEach((id) => { W.parts[id].group.visible = true; });
  refreshMission(true);
}

// =============================================================================
// Scavenging, items
// =============================================================================
function searchContainer(d) {
  d.searched = true;
  d.refillAt = elapsed + 110;
  G.searches++;
  audio.search();
  const roll = Math.random();
  let loot;
  if (G.searches === 1) loot = 'kindling';
  else if (G.searches === 2) loot = 'thermos';
  else if (roll < 0.22) loot = 'thermos';
  else if (roll < 0.48) loot = 'food';
  else if (roll < 0.72) loot = 'kindling';
  else if (roll < 0.84 && G.inv.layers < 3) loot = 'layer';
  else loot = 'nothing';
  if (loot === 'thermos') { G.inv.thermos++; hud.toast(T('tThermos'), 'good'); }
  else if (loot === 'food') { addStat('energy', 25); addStat('warmth', 4); hud.toast(T('tFood'), 'good'); }
  else if (loot === 'kindling') { G.inv.kindling++; hud.toast(T('tKindling'), 'good'); }
  else if (loot === 'layer') { G.inv.layers++; hud.toast(T('tLayer'), 'good'); }
  else hud.toast(T('tNothing'));
  if (loot !== 'nothing') audio.pickup();
  if (d.kind === 'dumpster' && watchedBy(9) && Math.random() < 0.6) { addStat('dignity', -4); setTimeout(() => hud.toast(T('tSearchShame'), 'warn'), 700); }
}
function watchedBy(r) {
  const p = player.pos;
  const near = (h) => h.root.visible && h.root.position.distanceToSquared(p) < r * r;
  if (near(W.kamen) || near(W.mira)) return true;
  for (const b of W.barrels) for (const h of b.people) if (near(h)) return true;
  return W.gridPeople.some(near);
}
function drinkThermos() {
  if (state !== 'play' || modal || !G) return;
  if (G.inv.thermos <= 0) { hud.toast(T('tNoThermos'), 'warn'); audio.denied(); return; }
  G.inv.thermos--;
  addStat('warmth', 35); addStat('energy', 10);
  audio.drink();
  hud.toast(T('tDrink'), 'good');
  fx.burst('breath', camera.position.clone().add(new THREE.Vector3(-Math.sin(player.yaw) * 0.4, -0.15, -Math.cos(player.yaw) * 0.4)), 3);
}
function restInHogo() {
  G.resting = 2.4;
  fade(true);
  setTimeout(() => {
    G.stats.warmth = 100; G.stats.energy = 100;
    hud.toast(T('tRested'), 'good');
    fade(false);
  }, 1300);
}

// =============================================================================
// Endings & Crisp Sector 0 Bunker Atmosphere (Zero White Glare)
// =============================================================================
const cityGroups = () => [W.dyn, batch.group, W.staticRoot, sky];
function setWorld(w) {
  G.world = w;
  const inB = w === 'bunker';
  bunker.setActive(inB);
  cityGroups().forEach((g) => { g.visible = !inB; });
  snow.points.visible = !inB;
  gateBeacon.visible = !inB && !!(G && (G.mission === 4 || G.gateOpen));
  playerModel.root.visible = true;
  scene.environment = inB ? envBunker : envCity;
  scene.environmentIntensity = inB ? 0.30 : 0.55;
  renderer.toneMappingExposure = inB ? 0.82 : 1.05;
  scene.fog.color.setHex(inB ? 0x16120e : FOG_CITY);
  scene.fog.density = inB ? 0.0012 : 0.021;
  scene.background.setHex(inB ? 0x120e0b : FOG_CITY);
  hemi.intensity = inB ? 0.32 : 0.55;
  moon.intensity = inB ? 0 : 0.62;
  if (bloom) {
    bloom.strength = inB ? 0.12 : 0.46;
    bloom.threshold = inB ? 0.96 : 0.86;
  }
  hud.el.badge.classList.toggle('hidden', !inB);
  if (inB) hud.el.badge.textContent = T('bunkerBadge');
  if (TOUCH) renderer.shadowMap.needsUpdate = true;
}

function goEndingA() {
  fade(true);
  setTimeout(() => {
    G.ending = 'A'; G.endT = 0; G.orbit = null;
    state = 'play';
    setWorld('bunker');
    player.pos.copy(bunker.spawn); player.yaw = 0; player.pitch = 0;
    player.vel.set(0, 0, 0); player.push.set(0, 0, 0);
    G.stats.warmth = 100; G.stats.energy = 100;
    G.stats.dignity = Math.max(G.stats.dignity, 40);
    $('hud').classList.remove('hidden');
    refreshMission();
    fade(false);
  }, 800);
}

function goEndingB() {
  fade(true);
  setTimeout(() => {
    G.ending = 'B'; G.endT = 0;
    state = 'ending';
    player.pos.set(W.tower.gateWorld.x - 1.8, 0, W.tower.gateWorld.z); player.yaw = Math.PI / 2;
    G.gateOpen = false;
    setWorld('city');
    W.hogo.setBuild(1); W.grid.setLit(1); W.wagon.setLit(1);
    W.soupKitchen.visible = true; W.soupSteam.active = true;
    W.gridPeople.forEach((h) => { h.root.visible = true; });
    W.wagonPeople.forEach((h) => { h.root.visible = true; });
    W.kamen.root.visible = true;
    W.barrels.forEach((b) => { if (!b.lit) b.setLit(true); });
    W.walkers.forEach((w) => { w.h.root.visible = true; });
    gateBeacon.visible = false;
    hud.el.badge.classList.add('hidden');
    $('hud').classList.add('hidden');
    scene.fog.density = 0.012;
    const from = new THREE.Vector3(player.pos.x, 1.7, player.pos.z);
    G.orbit = { from, t: 0 };
    if (TOUCH) renderer.shadowMap.needsUpdate = true;
    fade(false);
  }, 800);
}

function respawn() {
  $('freeze').classList.add('hidden'); modal = null;
  fade(true);
  setTimeout(() => {
    const atHogo = G.perk1;
    player.pos.set(atHogo ? -42.5 : START.x, 0, atHogo ? 34.6 : START.z);
    player.yaw = START.yaw;
    G.stats.warmth = 60; G.stats.energy = Math.max(45, G.stats.energy);
    addStat('dignity', -10);
    input.reset();
    if (TOUCH) renderer.shadowMap.needsUpdate = true;
    fade(false);
  }, 700);
}

// =============================================================================
// Collision
// =============================================================================
const PRAD = 0.34;
function collide(p) {
  if (G.world === 'bunker') {
    const b = bunker.bounds;
    p.x = clamp(p.x, b.minX, b.maxX); p.z = clamp(p.z, b.minZ, b.maxZ);
    for (const c of bunker.colliders) pushBox(p, c, 0);
    return;
  }
  for (const c of W.colliders) pushBox(p, c, PRAD);
  for (const c of W.circles) {
    const dx = p.x - c.x, dz = p.z - c.z, r = c.r + PRAD;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r && d2 > 1e-8) { const d = Math.sqrt(d2); p.x = c.x + (dx / d) * r; p.z = c.z + (dz / d) * r; }
  }
  // Canal: only crossable on the bridges
  const z1 = CANAL.z1 - 0.2 - PRAD, z2 = CANAL.z2 + 0.2 + PRAD;
  if (p.z > z1 && p.z < z2) {
    const onBridge = BRIDGES.some((b) => Math.abs(p.x - b.x) < b.w / 2 - 0.45);
    if (!onBridge) {
      const bridge = BRIDGES.find((b) => Math.abs(p.x - b.x) < b.w / 2 + 0.6);
      if (bridge && (p.z > z1 + 0.6 && p.z < z2 - 0.6)) p.x = clamp(p.x, bridge.x - bridge.w / 2 + 0.45, bridge.x + bridge.w / 2 - 0.45);
      else p.z = (p.z - z1 < z2 - p.z) ? z1 : z2;
    }
  }
  p.x = clamp(p.x, BOUNDS.minX, BOUNDS.maxX); p.z = clamp(p.z, BOUNDS.minZ, BOUNDS.maxZ);
}
function pushBox(p, c, r) {
  const x0 = c.minX - r, x1 = c.maxX + r, z0 = c.minZ - r, z1 = c.maxZ + r;
  if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1) return;
  const dl = p.x - x0, dr = x1 - p.x, dn = p.z - z0, ds = z1 - p.z;
  const m = Math.min(dl, dr, dn, ds);
  if (m === dl) p.x = x0; else if (m === dr) p.x = x1; else if (m === dn) p.z = z0; else p.z = z1;
}
function blockedAt(x, z) {
  for (const c of W.colliders) if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
  return false;
}

// =============================================================================
// Interactions
// =============================================================================
function gatherInteractions() {
  const list = [];
  const P = player.pos;
  const add = (o) => { const d = Math.hypot(o.x - P.x, o.z - P.z); if (d <= (o.r || 2.2)) list.push({ ...o, d }); };
  if (G.world === 'bunker') {
    add({ id: 'exit', x: bunker.gate.x, z: bunker.gate.z, r: 3, text: T('actLocked'), disabled: true, run: () => { audio.denied(); addStat('dignity', -3); } });
    return list;
  }
  const m = G.mission;
  if (m <= 3 && G.stage === 'collect') {
    for (const id of PARTS[m]) {
      const p = W.parts[id];
      if (!p.collected) add({ id: 'part:' + id, x: p.x, z: p.z, r: 2.5, text: `${T('actCollect')}: ${T(p.key)}`, short: T('actCollect'), hold: 0.5, run: () => collectPart(p), mark: true });
    }
  }
  for (const s of W.thermosSets) if (!s.taken) add({ id: s.id, x: s.x, z: s.z, r: 1.9, text: T('actTake'), run: () => { s.taken = true; s.consumable.visible = false; s.emitter.active = false; G.inv.thermos++; audio.pickup(); hud.toast(T('tThermos'), 'good'); }, mark: true });
  for (const d of W.dumpsters) {
    if (d.searched && elapsed > d.refillAt) d.searched = false;
    if (!d.searched) add({ id: d.id, x: d.x, z: d.z, r: 2.0, text: T('actSearch'), hold: 0.8, run: () => searchContainer(d), mark: true });
  }
  for (const b of W.barrels) {
    if (b.lit) continue;
    if (G.inv.kindling > 0) add({ id: 'barrel' + b.x, x: b.x, z: b.z, r: 1.9, text: T('actLight'), hold: 1.0, run: () => { G.inv.kindling--; b.setLit(true); audio.ignite(); fx.burst('spark', b.firePos, 14); addStat('respect', 6); hud.toast(T('tLit'), 'good'); }, mark: true });
    else add({ id: 'barrel' + b.x, x: b.x, z: b.z, r: 1.6, text: T('actNeedKindling'), disabled: true });
  }
  if (m === 1 && G.stage === 'build') add({ id: 'hogo', x: W.hogoSpot.x, z: W.hogoSpot.z, r: 3.0, text: T('actBuildHogo'), hold: 2.0, run: buildHogo, mark: true });
  if (G.perk1) add({ id: 'rest', x: W.hogoSpot.x, z: W.hogoSpot.z, r: 2.2, text: T('actRest'), hold: 0.7, run: restInHogo });
  if (m === 2 && G.stage === 'talk' && W.kamen.root.visible) add({ id: 'kamen', x: W.kamen.root.position.x, z: W.kamen.root.position.z, r: 2.6, text: T('actTalkKamen'), run: talkKamen, mark: true });
  if (m === 2 && G.stage === 'build') add({ id: 'grid', x: W.gridSpot.x, z: W.gridSpot.z, r: 3.4, text: T('actBuildGrid'), hold: 2.0, run: wakeGrid, mark: true });
  if (G.perk2) {
    const ready = elapsed >= G.soupReady;
    add({ id: 'soup', x: W.soupSpot.x, z: W.soupSpot.z - 0.6, r: 2.0, text: T('actSoup'), hold: ready ? 0.6 : 0, run: () => {
      if (elapsed < G.soupReady) { hud.toast(T('tSoupWait')); return; }
      G.soupReady = elapsed + 60; addStat('warmth', 30); addStat('energy', 35); addStat('dignity', 4); audio.drink(); hud.toast(T('tSoup'), 'good');
    } });
  }
  if (m === 3 && G.stage === 'talk') add({ id: 'mira', x: W.mira.root.position.x, z: W.mira.root.position.z, r: 2.6, text: T('actTalkMira'), run: talkMira, mark: true });
  if (m === 3 && G.stage === 'build') add({ id: 'crank', x: W.valveSpot.x, z: W.valveSpot.z, r: 2.0, text: T('actCrank'), crank: true, mark: true });
  if (G.gateOpen || m === 4) add({ id: 'gate', x: W.tower.gateWorld.x, z: W.tower.gateWorld.z, r: 3.8, text: T('actGate'), run: () => { modal = 'choice'; $('choice').classList.remove('hidden'); audio.dialogue(); }, mark: true });
  return list;
}

const fwd = new THREE.Vector3();
function pickTarget(list) {
  if (!list.length) return null;
  fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  let best = null, bs = Infinity;
  for (const o of list) {
    const dx = o.x - player.pos.x, dz = o.z - player.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    const facing = (dx * fwd.x + dz * fwd.z) / l;
    const s = o.d - facing * 0.9 + (o.disabled ? 1.5 : 0);
    if (s < bs) { bs = s; best = o; }
  }
  return best;
}

function updateInteraction(dt, list) {
  const target = pickTarget(list);
  const H = G.hold;
  if (!target) { H.id = null; H.t = 0; hud.setPrompt(null, TOUCH); if (G.mission === 3 && G.stage === 'build') playerModel.setAction('idle'); return; }
  if (target.id !== H.id) { H.id = target.id; H.t = 0; }
  let progress = 0;
  if (target.crank) {
    if (input.actionHeld) {
      G.crank = Math.min(1, G.crank + dt / 6.5);
      W.wagon.setLit(G.crank);
      W.valveInstalled.visible = true;
      W.valveWheel.rotation.y += dt * 3.2;
      W.valveSteam.active = true; W.valveSteam.rate = 4 + G.crank * 10;
      G.crankTick -= dt;
      if (G.crankTick <= 0) { audio.crankTick(); G.crankTick = 0.24; }
      playerModel.setAction('crank');
      if (G.crank >= 1) { G.stage = 'connected'; W.valveSteam.rate = 2; playerModel.setAction('idle'); wagonConnected(); }
    } else { W.valveSteam.rate = Math.max(0, W.valveSteam.rate - dt * 10); playerModel.setAction('idle'); }
    progress = G.crank;
    input.consumeAction();
  } else if (target.disabled) {
    if (input.consumeAction() && target.run) target.run();
  } else if (target.hold) {
    if (input.actionHeld) {
      H.t += dt / target.hold;
      if (H.t >= 1) { H.t = 0; H.id = null; input.actionHeld = false; input.consumeAction(); target.run(); }
    } else H.t = Math.max(0, H.t - dt * 3);
    progress = H.t;
    input.consumeAction();
  } else if (input.consumeAction()) {
    target.run();
  }
  if (modal || G.cine) { hud.setPrompt(null, TOUCH); return; }
  hud.setPrompt({ text: target.text, short: target.short, hold: !!(target.hold || target.crank), disabled: target.disabled, progress }, TOUCH);
}

function updateMarkers() {
  const items = gatherMarkerTargets();
  for (let i = 0; i < markers.length; i++) {
    const s = markers[i], it = items[i];
    if (!it) { s.visible = false; continue; }
    s.visible = true;
    s.position.set(it.x, it.y + 0.06 * Math.sin(elapsed * 2 + i), it.z);
    s.material.opacity = clamp(1 - (it.d - 2.5) / ((it.maxD || 12) - 2.5), 0, 0.9);
  }
}
function gatherMarkerTargets() {
  if (!G || G.world !== 'city' || state !== 'play') return [];
  const out = [];
  const P = player.pos;
  const push = (x, y, z, maxD = 13) => { const d = Math.hypot(x - P.x, z - P.z); if (d < maxD && d > 1.2) out.push({ x, y, z, d, maxD }); };
  const m = G.mission;
  if (m <= 3 && G.stage === 'collect') for (const id of PARTS[m]) { const p = W.parts[id]; if (!p.collected) push(p.x, 1.25, p.z, 18); }
  for (const s of W.thermosSets) if (!s.taken) push(s.x, 1.05, s.z, 10);
  for (const d of W.dumpsters) if (!d.searched) push(d.x, 1.75, d.z, 10);
  if (m === 1 && G.stage === 'build') push(W.hogoSpot.x, 1.45, W.hogoSpot.z, 18);
  if (m === 2 && G.stage === 'talk' && W.kamen.root.visible) push(W.kamen.root.position.x, 2.1, W.kamen.root.position.z, 16);
  if (m === 2 && G.stage === 'build') push(W.gridSpot.x, 1.7, W.gridSpot.z, 20);
  if (m === 3 && G.stage === 'talk') push(W.mira.root.position.x, 2.1, W.mira.root.position.z, 16);
  if (m === 3 && G.stage === 'build') push(W.valveSpot.x, 1.9, W.valveSpot.z, 18);
  if (m === 4 || G.gateOpen) push(W.tower.gateWorld.x, 2.2, W.tower.gateWorld.z, 28);
  out.sort((a, b) => a.d - b.d);
  return out;
}

// =============================================================================
// Survival
// =============================================================================
function heatSources() {
  const P = player.pos;
  let warm = 0, zone = 'zoneStreet', fire = 0, steam = 0;
  for (const b of W.barrels) {
    const d = Math.hypot(b.x - P.x, b.z - P.z);
    if (b.lit) { fire = Math.max(fire, clamp(1 - d / 14, 0, 1)); if (d < 3.2) { warm += 6.5 * (1 - d / 3.2) + 1.5; zone = 'zoneFire'; } }
  }
  for (const v of W.vents) {
    const d = Math.hypot(v.x - P.x, v.z - P.z);
    steam = Math.max(steam, clamp(1 - d / 9, 0, 1));
    if (d < v.r) { warm += 3.8 * (1 - d / v.r) + 0.8; if (zone === 'zoneStreet') zone = 'zoneVent'; }
  }
  if (G.perk1 && Math.hypot(W.hogoSpot.x - P.x, W.hogoSpot.z - P.z) < 2.4) { warm += 4.5; zone = 'zoneShelter'; }
  const f = W.grid.footprint;
  if (G.perk2 && P.x > f.minX && P.x < f.maxX && P.z > f.minZ && P.z < f.maxZ) { warm += 2.6; zone = 'zoneShelter'; }
  if (G.perk3 && Math.hypot(48 - P.x, -50 - P.z) < 14 && Math.abs(P.z + 48) < 4) { warm += 3; zone = 'zoneShelter'; }
  if (zone === 'zoneStreet' && P.z > CANAL.z1 - 0.4 && P.z < CANAL.z2 + 0.4) zone = 'zoneBridge';
  return { warm, zone, fire, steam };
}

function updateSurvival(dt, moving, sprint, heat) {
  const s = G.stats;
  if (G.world === 'bunker') {
    s.warmth = 100; s.energy = 100;
    s.dignity = Math.max(0, s.dignity - dt * 1.6);
    return;
  }
  let drain = 0.3 * (sprint ? 1.5 : moving ? 1.08 : 1);
  drain *= 1 - 0.1 * G.inv.layers;
  if (G.perk1) drain *= 0.65;
  s.warmth = clamp(s.warmth - drain * dt + heat.warm * dt, 0, 100);
  s.energy = clamp(s.energy - (sprint ? 0.55 : moving ? 0.1 : 0.04) * dt + (heat.warm > 0 && !moving ? 0.15 * dt : 0), 0, 100);
  G.warming = damp(G.warming, heat.warm > 0.5 ? 1 : 0, 3, dt);
  if (s.warmth <= 0 && !modal && !G.cine) {
    modal = 'freeze';
    audio.freeze();
    $('freeze').classList.remove('hidden');
  }
}

// =============================================================================
// Drones
// =============================================================================
function updateDrones(dt, t) {
  let near = 0;
  const P = player.pos;
  const radiusK = G && G.perk2 ? 0.7 : 1;
  for (const d of W.drones) {
    const wp = d.wps[d.wp];
    const g = d.g;
    const dx = wp.x - g.position.x, dz = wp.z - g.position.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.5) d.wp = (d.wp + 1) % d.wps.length;
    else {
      g.position.x += (dx / l) * d.speed * dt;
      g.position.z += (dz / l) * d.speed * dt;
      g.rotation.y = damp(g.rotation.y, Math.atan2(dx, dz), 3, dt);
    }
    g.position.y = 6.5 + Math.sin(t * 1.3 + d.phase) * 0.18;
    g.rotation.z = Math.sin(t * 0.9 + d.phase) * 0.04;
    d.rotors.forEach((r, i) => { r.rotation.y += dt * (60 + i * 3); });
    d.led.visible = Math.sin(t * 6 + d.phase) > 0;
    const R = d.scanR * radiusK;
    d.spot.position.set(g.position.x, 0.05, g.position.z);
    d.spot.scale.set(R * 2.3, 1, R * 2.3);
    d.ring.position.set(g.position.x, 0.06, g.position.z);
    d.ring.scale.set(R, 1, R);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3 + d.phase);
    d.spot.material.opacity = 0.22 + pulse * 0.1;
    d.ring.material.opacity = 0.35 + pulse * 0.25;
    d.light.pos.copy(g.position).y -= 0.4;
    const dist = Math.hypot(g.position.x - P.x, g.position.z - P.z);
    near = Math.max(near, clamp(1 - Math.hypot(dist, g.position.y - 1.6) / 22, 0, 1));
    if (G && state === 'play' && G.world === 'city' && !modal && !G.cine && G.droneCd <= 0 && dist < R) {
      G.droneCd = 7; G.alert = 1;
      addStat('dignity', -6); addStat('warmth', -3);
      const ax = P.x - g.position.x, az = P.z - g.position.z, al = Math.hypot(ax, az) || 1;
      player.push.set((ax / al) * 7, 0, (az / al) * 7);
      audio.alarm();
      hud.toast(T('tDrone'), 'warn');
    }
  }
  if (G) G.droneCd = Math.max(0, G.droneCd - dt);
  return near;
}

// =============================================================================
// Humans (NPC animation & mobile distance LOD)
// =============================================================================
const tmpV = new THREE.Vector3();
const breathVel = new THREE.Vector3();
const MAX_ANIM_D2 = TOUCH ? 34 * 34 : 60 * 60;
const HALF_RATE_D2 = 15 * 15;
const BREATH_D2 = TOUCH ? 12 * 12 : 22 * 22;

function animHuman(h, dt, t, speed = 0) {
  if (!h.root.visible) return;
  const d2 = h.root.position.distanceToSquared(camera.position);
  if (d2 > MAX_ANIM_D2) return;
  if (TOUCH && d2 > HALF_RATE_D2) {
    h._skip = !h._skip;
    if (h._skip) return;
    h.update(dt * 2, speed, t);
    return;
  }
  h.update(dt, speed, t);
  if (G && G.world === 'city' && d2 < BREATH_D2) {
    h._breath = (h._breath ?? Math.random() * 3) - dt;
    if (h._breath <= 0) {
      h._breath = (TOUCH ? 3.8 : 2.6) + Math.random() * 1.4;
      h.mouthWorld(tmpV);
      const yaw = h.root.rotation.y;
      breathVel.set(Math.sin(yaw) * 0.35, 0.05, Math.cos(yaw) * 0.35);
      fx.emit('breath', tmpV, breathVel, 0.9);
    }
  }
}

function updateNPCs(dt, t) {
  for (const b of W.barrels) for (const h of b.people) animHuman(h, dt, t);
  for (const h of [W.kamen, W.mira]) {
    if (!h.root.visible) continue;
    const dx = player.pos.x - h.root.position.x, dz = player.pos.z - h.root.position.z;
    if (G && state === 'play' && dx * dx + dz * dz < 16) {
      const target = Math.atan2(dx, dz);
      let dy = target - h.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      h.root.rotation.y += dy * (1 - Math.exp(-4 * dt));
    }
    animHuman(h, dt, t);
  }
  W.gridPeople.forEach((h) => animHuman(h, dt, t));
  W.wagonPeople.forEach((h) => animHuman(h, dt, t));
  if (G && G.ending === 'B') {
    for (const w of W.walkers) {
      w.s += w.speed * dt;
      if (w.s > w.len) w.s = 0;
      let s = w.s;
      for (let k = 0; k < w.path.length - 1; k++) {
        const a = w.path[k], b = w.path[k + 1];
        const l = a.distanceTo(b);
        if (s <= l) {
          w.h.root.position.lerpVectors(a, b, s / l);
          w.h.root.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
          break;
        }
        s -= l;
      }
      animHuman(w.h, dt, t, w.speed);
    }
  }
}

// =============================================================================
// Player movement & camera
// =============================================================================
const camTarget = new THREE.Vector3();
const eyePos = new THREE.Vector3();
let walkSurface = 'snow';
function surfaceAt(p) {
  if (G.world === 'bunker') return 'marble';
  for (const r of W.map.roads) if (p.x > r.x1 && p.x < r.x2 && p.z > r.z1 && p.z < r.z2) return 'asphalt';
  return 'snow';
}

function updatePlayer(dt, control) {
  const look = input.consumeLook();
  let mv = { f: 0, r: 0, mag: 0 }, sprint = false;
  if (control) {
    player.yaw -= look.x * 0.0042;
    player.pitch = clamp(player.pitch - look.y * 0.0034, -1.25, 1.2);
    mv = input.move();
    sprint = input.sprint() && G.stats.energy > 8 && mv.f > 0.2;
  }
  const slow = G.stats.energy < 12 ? 0.72 : 1;
  const maxSp = (sprint ? 3.5 : 1.65) * slow;
  const fx_ = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  const tx = (fx_ * mv.f + rx * mv.r) * maxSp, tz = (fz * mv.f + rz * mv.r) * maxSp;
  const acc = mv.mag > 0.05 ? 9 : 7;
  player.vel.x = damp(player.vel.x, tx, acc, dt);
  player.vel.z = damp(player.vel.z, tz, acc, dt);
  player.push.multiplyScalar(Math.exp(-5 * dt));
  const ox = player.pos.x, oz = player.pos.z;
  player.pos.x += (player.vel.x + player.push.x) * dt;
  player.pos.z += (player.vel.z + player.push.z) * dt;
  collide(player.pos);
  const realSpeed = dt > 0 ? Math.hypot(player.pos.x - ox, player.pos.z - oz) / dt : 0;
  player.speed = damp(player.speed, realSpeed, 10, dt);

  // Head bob + footsteps
  if (player.speed > 0.3) {
    player.bob += dt * player.speed * 4.1;
    const s = Math.sin(player.bob);
    if ((s > 0) !== (player.lastBobSin > 0)) { walkSurface = surfaceAt(player.pos); audio.step(walkSurface, sprint); }
    player.lastBobSin = s;
  }

  // Character model
  const m = playerModel.root;
  m.position.copy(player.pos);
  if (realSpeed > 0.25) player.modelYaw = Math.atan2(player.vel.x, player.vel.z);
  else if (!thirdPerson) player.modelYaw = player.yaw + Math.PI;
  let dy = player.modelYaw - m.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  m.rotation.y += dy * (1 - Math.exp(-10 * dt));
  playerModel.update(dt, player.speed, elapsed);
  return { moving: player.speed > 0.35, sprint: sprint && player.speed > 2.2 };
}

function updateCamera() {
  const bobAmt = clamp(player.speed / 1.6, 0, 1.4);
  const bobY = Math.sin(player.bob * 2) * 0.032 * bobAmt;
  const bobX = Math.cos(player.bob) * 0.018 * bobAmt;
  if (!thirdPerson) {
    eyePos.set(player.pos.x + Math.cos(player.yaw) * bobX, 1.62 + bobY, player.pos.z - Math.sin(player.yaw) * bobX);
    camera.position.copy(eyePos);
    camera.rotation.set(player.pitch, player.yaw, Math.sin(player.bob) * 0.004 * bobAmt);
    playerModel.root.visible = false;
  } else {
    playerModel.root.visible = true;
    camTarget.set(player.pos.x, 1.5 + bobY * 0.5, player.pos.z);
    const cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);
    const dirX = -Math.sin(player.yaw) * cp, dirY = sp, dirZ = -Math.cos(player.yaw) * cp;
    const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    let dist = 3.1;
    for (let d = 0.6; d <= 3.1; d += 0.25) {
      const x = camTarget.x - dirX * d + rx * 0.45, z = camTarget.z - dirZ * d + rz * 0.45;
      if (G.world === 'city' ? blockedAt(x, z) : (x < bunker.bounds.minX || x > bunker.bounds.maxX || z < bunker.bounds.minZ || z > bunker.bounds.maxZ)) { dist = Math.max(0.6, d - 0.3); break; }
    }
    camera.position.set(camTarget.x - dirX * dist + rx * 0.45, Math.max(0.35, camTarget.y - dirY * dist + 0.25), camTarget.z - dirZ * dist + rz * 0.45);
    camera.lookAt(camTarget.x + dirX * 4 + rx * 0.45, camTarget.y + dirY * 4 + 0.1, camTarget.z + dirZ * 4 + rz * 0.45);
  }
}

function applyCine(dt) {
  const c = G.cine;
  c.t += dt;
  const k = clamp(c.t / c.dur, 0, 1);
  const b = smooth(clamp(k / 0.2, 0, 1)) * (1 - smooth(clamp((k - 0.82) / 0.18, 0, 1)));
  camera.position.lerp(c.vantage, b);
  camera.quaternion.slerp(c.q, b);
  if (c.onUpdate) c.onUpdate(k);
  if (k >= 1) { G.cine = null; c.onDone && c.onDone(); input.reset(); }
}

function updateEndingB(dt) {
  const o = G.orbit;
  o.t += dt;
  const k = smooth(clamp(o.t / 9, 0, 1));
  const ang = 0.6 + o.t * 0.035;
  const high = new THREE.Vector3(Math.sin(ang) * 58 - 6, 44, Math.cos(ang) * 58 - 6);
  camera.position.lerpVectors(o.from, high, k);
  const lookFrom = new THREE.Vector3(o.from.x - Math.sin(player.yaw) * 5, 1.5, o.from.z - Math.cos(player.yaw) * 5);
  const lookTo = new THREE.Vector3(-8, 0, -8);
  camera.lookAt(lookFrom.lerp(lookTo, smooth(clamp(o.t / 6, 0, 1))));
  playerModel.root.visible = true;
  if (o.t > 10 && modal !== 'ending' && !o.shown) { o.shown = true; showEnding(); }
}

// =============================================================================
// Main loop
// =============================================================================
let lastT = performance.now();
const clock = { getDelta() { const n = performance.now(); const d = (n - lastT) / 1000; lastT = n; return d; } };
let hudTimer = 0, radarTimer = 0, shadowFrame = 0;
let fpsAcc = 0, fpsN = 0, fpsEl = null;
if (DEBUG) { fpsEl = document.createElement('div'); fpsEl.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;font:12px monospace;color:#9f9;background:#000a;padding:4px 6px;pointer-events:none'; document.body.appendChild(fpsEl); }

let frameErr = 0;
function frame() {
  requestAnimationFrame(frame);
  try { step(); } catch (e) { if (frameErr++ < 3) console.error('[ETHOS 0] frame error', e); }
}

function step() {
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const t = elapsed;

  // global keys
  if (state === 'play' && G && !modal) {
    if (input.consumeKey('KeyV')) toggleCam();
    if (input.consumeKey('KeyF')) toggleFlash();
    if (input.consumeKey('KeyQ') || input.consumeKey('Digit1')) drinkThermos();
  } else if (modal === 'dialogue' && dlg) {
    if (input.consumeKey('Digit1') || input.consumeKey('Numpad1') || (dlg.choices.length === 1 && input.consumeKey('Enter'))) pickChoice(0);
    else if (input.consumeKey('Digit2') || input.consumeKey('Numpad2')) pickChoice(1);
    input.consumeAction();
  } else if (state === 'intro' && (input.consumeKey('Escape') || input.consumeKey('Enter'))) endIntro();

  let heat = { warm: 0, zone: 'zoneStreet', fire: 0, steam: 0 };
  let droneNear = 0;

  if (state === 'title') {
    const a = t * 0.04;
    camera.position.set(Math.sin(a) * 46 - 4, 17 + Math.sin(t * 0.1) * 2, Math.cos(a) * 46 + 8);
    camera.lookAt(-4, 3, 4);
  } else if (state === 'intro') {
    updateIntro(dt);
  }

  if (!G || G.world === 'city') {
    for (const u of W.updaters) u(dt, t);
    droneNear = updateDrones(dt, t);
    W.tower.update(dt, G ? (G.gateOpen || G.mission === 4) : false);
    if (gateBeacon.visible) {
      const p = 0.5 + 0.5 * Math.sin(t * 3.4);
      gateBeacon.userData.beamMat.opacity = 0.15 + p * 0.16;
      gateBeacon.userData.ring.scale.setScalar(0.92 + p * 0.24);
    }
  }
  if (!G) updateNPCs(dt, t);

  if (G) {
    const control = state === 'play' && !modal && !G.cine;
    let moving = false, sprint = false;
    if (state === 'play') {
      const r = updatePlayer(dt, control);
      moving = r.moving; sprint = r.sprint;
    } else {
      playerModel.root.position.copy(player.pos);
      playerModel.update(dt, 0, t);
    }
    if (G.world === 'city') {
      heat = heatSources();
    } else {
      bunker.update(dt, t, player.pos, () => { if (state === 'play') { addStat('dignity', -5); hud.toast(T('tShun'), 'warn'); audio.shun(); } });
      heat.zone = 'zoneBunker';
    }
    updateNPCs(dt, t);
    if (state === 'play') {
      if (control) updateSurvival(dt, moving, sprint, heat);
      if (!modal) {
        const list = gatherInteractions();
        if (!G.cine) updateInteraction(dt, list); else hud.setPrompt(null, TOUCH);
        updateMarkers();
      } else { hud.setPrompt(null, TOUCH); markers.forEach((m) => { m.visible = false; }); }
      updateCamera();
      if (G.cine) applyCine(dt);
      if (G.resting > 0) G.resting -= dt;
      if (G.world === 'bunker' && G.ending === 'A' && !modal) {
        G.endT += dt;
        if (G.stats.dignity <= 0 || G.endT > 75) { state = 'ending'; showEnding(); }
      }
      if (G.world === 'city' && !thirdPerson && !G.cine) {
        player.breathT -= dt;
        if (player.breathT <= 0) {
          player.breathT = 3.2 + Math.random();
          tmpV.set(-Math.sin(player.yaw) * 0.32, -0.16, -Math.cos(player.yaw) * 0.32).add(camera.position);
          breathVel.set(-Math.sin(player.yaw) * 0.4 + player.vel.x * 0.8, 0.04, -Math.cos(player.yaw) * 0.4 + player.vel.z * 0.8);
          fx.emit('breath', tmpV, breathVel, 0.8);
        }
      }
    } else if (state === 'ending') {
      markers.forEach((m) => { m.visible = false; });
      if (G.ending === 'B' && G.orbit) updateEndingB(dt);
      else if (G.ending === 'A') updateCamera();
    }
  }

  // Flashlight
  flash.intensity = damp(flash.intensity, flashOn && state === 'play' ? 34 : 0, 12, dt);

  // Moon shadow camera follows the action (throttled on phones to save mobile GPU bandwidth)
  const focus = G && state !== 'title' ? (G.ending === 'B' && G.orbit ? new THREE.Vector3(-8, 0, -8) : player.pos) : new THREE.Vector3(-4, 0, 4);
  moon.target.position.copy(focus);
  moon.position.copy(focus).addScaledVector(MOON_DIR, 60);
  if (TOUCH && (!G || G.world === 'city')) {
    shadowFrame = (shadowFrame + 1) % 6;
    if (shadowFrame === 0) renderer.shadowMap.needsUpdate = true;
  }
  sky.position.copy(camera.position);

  // FX, lights, snow
  fx.focus.copy(camera.position);
  const gust = 0.5 + 0.5 * Math.sin(t * 0.23) * Math.sin(t * 0.61 + 1.3);
  const wind = { x: 0.3 + gust * 0.5, z: 0.12 };
  fx.update(dt, wind, t);
  lights.focus.copy(camera.position);
  lights.update(dt, t);
  if (!G || G.world === 'city') snow.update(dt, camera.position, wind, 1);

  // Audio
  const aScene = state === 'title' ? 'menu' : state === 'intro' ? 'intro' : G && G.world === 'bunker' ? 'bunker' : G && G.ending === 'B' ? 'endingB' : 'city';
  audio.update(dt, { scene: aScene, fire: heat.fire, steam: heat.steam, drone: droneNear, wind: 0.45 + gust * 0.55, indoor: !!(G && G.resting > 0), speed: player.speed });

  // HUD
  if (G && state === 'play') {
    hudTimer -= dt;
    if (hudTimer <= 0) {
      hudTimer = 0.1;
      hud.setStats(G.stats);
      hud.setInventory(G.inv);
      const warmZone = G.world === 'bunker' || heat.warm > 0.5;
      hud.setZone(heat.zone, G.world === 'bunker' ? 'tempBunker' : warmZone ? 'tempWarm' : 'tempCold', warmZone);
      $('fx-frost').style.opacity = G.world === 'city' ? String(clamp((35 - G.stats.warmth) / 35, 0, 1) * 0.92) : '0';
      $('fx-warm').style.opacity = String(G.world === 'city' ? G.warming * 0.9 : 0.06);
      $('crosshair').style.display = !thirdPerson && !TOUCH && !modal && !G.cine ? 'block' : 'none';
    }
    const heading = -player.yaw;
    const obj = objective();
    hud.updateCompass(heading, player.pos.x, player.pos.z, obj);
    radarTimer -= dt;
    if (radarTimer <= 0) { radarTimer = TOUCH ? 1 / 15 : 1 / 20; drawRadar(heading, obj); }
    G.alert = Math.max(0, G.alert - dt * 0.8);
    $('fx-alert').style.opacity = String(G.alert);
  }

  renderer.info.reset();
  if (composer) composer.render(dt);
  else renderer.render(scene, camera);
  input.endFrame();

  if (DEBUG) {
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { fpsEl.textContent = `${Math.round(fpsN / fpsAcc)} fps · ${renderer.info.render.calls} calls · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris`; fpsAcc = 0; fpsN = 0; }
  }
}

function drawRadar(heading, target) {
  const dyn = [];
  const gatePhase = G.world === 'city' && (G.mission === 4 || G.gateOpen);
  if (G.world === 'city') {
    for (const b of W.barrels) if (b.lit) dyn.push({ kind: 'fire', x: b.x, z: b.z });
    for (const v of W.vents) dyn.push({ kind: 'vent', x: v.x, z: v.z });
    const rk = G.perk2 ? 0.7 : 1;
    for (const d of W.drones) { dyn.push({ kind: 'scan', x: d.g.position.x, z: d.g.position.z, r: d.scanR * rk }); dyn.push({ kind: 'drone', x: d.g.position.x, z: d.g.position.z }); }

    // Distinct markers for all uncollected parts of the active mission
    if (G.mission <= 3 && G.stage === 'collect') {
      for (const id of PARTS[G.mission]) {
        const p = W.parts[id];
        if (!p.collected) dyn.push({ kind: 'part', x: p.x, z: p.z });
      }
    }

    // Assembly sites & built shelters
    dyn.push({ kind: 'site', x: W.map.hogo.x, z: W.map.hogo.z, color: '#ffb25a', lit: G.perk1, active: G.mission === 1 && G.stage === 'build' });
    dyn.push({ kind: 'site', x: W.map.grid.x, z: W.map.grid.z, color: '#ffb25a', lit: G.perk2, active: G.mission === 2 && G.stage === 'build' });
    dyn.push({ kind: 'site', x: W.map.wagon.x, z: W.map.wagon.z, color: '#ffb25a', lit: G.perk3, active: G.mission === 3 && G.stage === 'build' });

    if (gatePhase) {
      dyn.push({ kind: 'gate', x: W.tower.gateWorld.x, z: W.tower.gateWorld.z });
    } else {
      dyn.push({ kind: 'site', x: W.map.tower.x, z: W.map.tower.z, color: '#8fc6ff', lit: false, active: false });
    }

    if (W.kamen.root.visible) dyn.push({ kind: 'npc', x: W.kamen.root.position.x, z: W.kamen.root.position.z, color: '#d9e4c8' });
    if (W.mira.root.visible) dyn.push({ kind: 'npc', x: W.mira.root.position.x, z: W.mira.root.position.z, color: '#c8d4ff' });
  }
  const route = buildRadarRoute(target);
  hud.drawRadar({
    px: player.pos.x, pz: player.pos.z, heading,
    range: G.world === 'bunker' ? 20 : 55,
    dyn, target, route, gateRoute: gatePhase,
  });
}

// =============================================================================
// Resize & visibility
// =============================================================================
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.fov = w < h ? 78 : TOUCH ? 72 : 68;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (composer) composer.setSize(w, h);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 200));
document.addEventListener('visibilitychange', () => { if (!document.hidden) clock.getDelta(); });
canvas.addEventListener('touchstart', () => { if (!document.body.classList.contains('touch')) { document.body.classList.add('touch'); if (modal === 'tutorial') renderTutorial(); } }, { passive: true });

applyText();
onResize();
frame();
if (DEBUG) window.__ethos = { W, G: () => G, player, scene, renderer, bunker, goEndingA, goEndingB, setState: (s) => { state = s; } };

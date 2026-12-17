// ETHOS 0: procedural audio engine (Web Audio API only, no audio files).
// Safe no-op before unlock() or when Web Audio is unavailable.

const LS_KEY = 'ethos0.muted';
const MASTER = 0.8;
const PAD_LVL = 0.085; // per pad bank (10 oscillators)

let muted = false;
try { muted = globalThis.localStorage?.getItem(LS_KEY) === '1'; } catch { /* private mode */ }

let ctx = null;
let master = null;
let sfx = null;     // one-shot bus
let verbIn = null;  // reverb send input
let whiteBuf = null;
let brownBuf = null;
let B = null;       // continuous bed nodes

// ---------------------------------------------------------------- helpers
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const ready = () => !!ctx && !muted && ctx.state === 'running';
const at = (d = 0) => ctx.currentTime + 0.005 + d;

const guard = (fn) => (...a) => { try { return fn(...a); } catch { /* never break the game */ } };
const sfxFn = (fn) => guard((...a) => { if (ready()) fn(...a); });

function gain(v = 0) { const g = ctx.createGain(); g.gain.value = v; return g; }
function filt(type, freq, q = 0.707) {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  return f;
}
function chain(...n) { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; }
function osc(type, freq, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.value = freq; o.detune.value = detune;
  return o;
}
function loop(buf, rate = 1) {
  const s = ctx.createBufferSource();
  s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
  s.start(0, Math.random() * buf.duration);
  return s;
}

// Smoothly move an AudioParam toward a value; skips redundant updates.
function glide(p, v, tc = 0.1) {
  if (p._t !== undefined && Math.abs(p._t - v) <= Math.abs(v) * 0.002 + 1e-5) return;
  p._t = v;
  p.setTargetAtTime(v, ctx.currentTime, tc);
}

// Attack / hold / exponential-ish release envelope.
function env(p, t, attack, peak, hold, rel) {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + attack);
  if (hold > 0) p.setValueAtTime(peak, t + attack + hold);
  p.setTargetAtTime(0, t + attack + hold, Math.max(rel, 0.004) / 5);
}

function disposeOnEnd(src, nodes) {
  src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* already */ } } };
}

function withSend(g, wet, nodes) {
  if (!wet) return;
  const s = gain(wet);
  g.connect(s); s.connect(verbIn);
  nodes.push(s);
}

/** Short-lived filtered noise burst. */
function burst(o) {
  const t = o.t ?? at();
  const dur = o.dur ?? 0.05;
  const buf = o.buf || whiteBuf;
  const attack = Math.min(o.attack ?? 0.002, dur * 0.8);
  const hold = o.hold ?? 0;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = o.rate ?? 1;
  const f = filt(o.type || 'bandpass', o.freq ?? 2000, o.q ?? 1);
  if (o.freqEnd) {
    f.frequency.setValueAtTime(o.freq ?? 2000, t);
    f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + (o.glide ?? dur));
  }
  const g = gain(0);
  env(g.gain, t, attack, o.gain ?? 0.3, hold, dur - attack - hold);
  chain(src, f, g, o.out || sfx);
  const nodes = [src, f, g];
  withSend(g, o.wet, nodes);
  const off = Math.random() * Math.max(0, buf.duration - dur - 0.1);
  src.start(t, off, dur + 0.05);
  disposeOnEnd(src, nodes);
}

/** Short-lived oscillator tone (optionally filtered). */
function tone(o) {
  const t = o.t ?? at();
  const dur = o.dur ?? 0.2;
  const attack = Math.min(o.attack ?? 0.005, dur * 0.8);
  const hold = o.hold ?? 0;
  const s = osc(o.type || 'sine', o.freq, o.detune || 0);
  if (o.freqEnd) {
    s.frequency.setValueAtTime(o.freq, t);
    s.frequency.exponentialRampToValueAtTime(o.freqEnd, t + (o.glide ?? dur));
  }
  const g = gain(0);
  env(g.gain, t, attack, o.gain ?? 0.2, hold, dur - attack - hold);
  const nodes = [s, g];
  if (o.filter) {
    const f = filt(o.filter.type || 'lowpass', o.filter.freq, o.filter.q ?? 0.707);
    chain(s, f, g); nodes.push(f);
  } else s.connect(g);
  g.connect(o.out || sfx);
  withSend(g, o.wet, nodes);
  s.start(t);
  s.stop(t + dur + 0.05);
  disposeOnEnd(s, nodes);
}

// ---------------------------------------------------------------- buffers
function makeNoise(sec, brown) {
  const n = Math.floor(ctx.sampleRate * sec);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  if (!brown) { for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; }
  let last = 0;
  for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last; }
  // Remove linear drift so the loop point is seamless, then normalise.
  const drift = d[n - 1] - d[0];
  let peak = 0;
  for (let i = 0; i < n; i++) { d[i] -= drift * (i / (n - 1)); peak = Math.max(peak, Math.abs(d[i])); }
  const k = 0.9 / (peak || 1);
  for (let i = 0; i < n; i++) d[i] *= k;
  return b;
}

// Stereo impulse response from decaying noise that darkens over time.
function makeIR(sec = 2.6, decay = 3.2) {
  const rate = ctx.sampleRate;
  const n = Math.floor(rate * sec);
  const ir = ctx.createBuffer(2, n, rate);
  const pre = Math.floor(rate * 0.012);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = i / n;
      lp += (Math.random() * 2 - 1 - lp) * (0.85 - 0.65 * t);
      d[i] = lp * Math.pow(1 - t, decay);
    }
  }
  return ir;
}

// ---------------------------------------------------------------- beds
const CHORDS = {
  // Am9 – Fmaj7 – Cmaj7 – G6
  bunker: [[45, 52, 55, 59, 60], [41, 48, 52, 57, 64], [48, 52, 55, 59, 64], [43, 50, 55, 59, 64]],
  // C – F – Am – G (open, warm)
  endingB: [[48, 55, 60, 64, 67], [41, 48, 57, 60, 65], [45, 52, 57, 60, 64], [43, 50, 55, 59, 62]],
};

const SCENES = {
  menu:    { wind: 0.5, fire: 0,   steam: 0, drone: 0, rumble: 0 },
  intro:   { wind: 0.8, fire: 1,   steam: 1, drone: 1, rumble: 0 },
  city:    { wind: 1,   fire: 1,   steam: 1, drone: 1, rumble: 0 },
  bunker:  { wind: 0,   fire: 1,   steam: 1, drone: 0, rumble: 1 },
  endingB: { wind: 0.4, fire: 0.6, steam: 0, drone: 0, rumble: 0 },
};

function makePadBank(dest) {
  const g = gain(0);
  g.connect(dest);
  const voices = [];
  for (let v = 0; v < 5; v++) {
    for (const [type, det, lvl] of [['sawtooth', -7, 0.5], ['triangle', 6, 0.75]]) {
      const o = osc(type, 220, det + rand(-3, 3));
      const og = gain(lvl);
      chain(o, og, g);
      o.start();
      voices.push({ o, v });
    }
  }
  return { g, voices };
}

function buildBeds() {
  const b = {};

  // Outdoor bus (muffled when indoors / in the bunker).
  b.out = gain(1);
  b.outLP = filt('lowpass', 18000, 0.5);
  chain(b.out, b.outLP, master);

  // Wind: brown noise through a moving bandpass, plus a narrow whistle.
  b.windBP = filt('bandpass', 500, 0.5);
  b.windG = gain(0);
  chain(loop(brownBuf, 1), b.windBP, gain(3), b.windG, b.out);
  b.whBP = filt('bandpass', 1400, 16);
  b.whG = gain(0);
  chain(loop(whiteBuf, 0.97), b.whBP, b.whG, b.out);

  // Deep muffled rumble (wind heard through the bunker shell).
  b.rumG = gain(0);
  chain(loop(brownBuf, 0.6), filt('lowpass', 140, 0.7), b.rumG, master);

  // Fire roar + bus for crackles.
  b.fireLP = filt('lowpass', 700, 0.8);
  b.fireG = gain(0);
  chain(loop(brownBuf, 1.3), b.fireLP, gain(1.6), b.fireG, b.out);
  chain(loop(whiteBuf, 1.1), filt('bandpass', 2200, 0.8), gain(0.07), b.fireG);
  b.crackle = gain(1);
  b.crackle.connect(b.out);

  // Steam hiss.
  b.steamBP = filt('bandpass', 4500, 0.9);
  b.steamG = gain(0);
  chain(loop(whiteBuf, 0.9), filt('highpass', 2800, 0.7), b.steamBP, gain(1.8), b.steamG, b.out);

  // Quadcopter buzz: detuned saw/square through lowpass with AM wobble.
  b.droneLP = filt('lowpass', 1100, 1.2);
  b.droneAM = gain(0.8);
  b.droneG = gain(0);
  chain(b.droneLP, b.droneAM, b.droneG, b.out);
  b.droneOsc = [['sawtooth', 118], ['sawtooth', 121.5], ['square', 163], ['sawtooth', 176.4]].map(([type, f]) => {
    const o = osc(type, f);
    chain(o, gain(type === 'square' ? 0.12 : 0.22), b.droneLP);
    o.start();
    return o;
  });
  const lfo = osc('sine', 9);
  chain(lfo, gain(0.18), b.droneAM.gain);
  lfo.start();

  // Music bus: string pad (two crossfading banks) + piano, with reverb send.
  b.music = gain(0);
  b.music.connect(master);
  chain(b.music, gain(0.55), verbIn);
  b.padLP = filt('lowpass', 950, 0.6);
  b.padLP.connect(b.music);
  const padLfo = osc('sine', 0.06);
  chain(padLfo, gain(250), b.padLP.frequency);
  padLfo.start();
  b.banks = [makePadBank(b.padLP), makePadBank(b.padLP)];
  b.piano = filt('lowpass', 2600, 0.5);
  b.piano.connect(b.music);

  // HVAC hum (bunker).
  b.humG = gain(0);
  b.humG.connect(master);
  for (const [f, l] of [[50, 0.5], [100.4, 0.22], [150.2, 0.06]]) {
    const o = osc('sine', f);
    chain(o, gain(l), b.humG);
    o.start();
  }
  chain(loop(brownBuf, 0.8), filt('lowpass', 180, 0.7), gain(0.6), b.humG);

  return b;
}

// ---------------------------------------------------------------- state
const st = {
  t: 0, tick: 0, resumeAt: 0,
  gA: 0.5, gAT: 0.5, gATimer: 0,   // slow gust layer
  gB: 0, gBT: 0, gBTimer: 0,       // fast gust layer
  crackleT: 0, popT: 2,
  mode: null, bank: 0, chord: null, chordIdx: 0, chordT: 0, pianoT: 1.2,
};

function nextChord() {
  const set = CHORDS[st.mode];
  const chord = set[st.chordIdx % set.length];
  const t = ctx.currentTime;
  const inc = B.banks[st.bank ^ 1];
  const old = B.banks[st.bank];
  for (const { o, v } of inc.voices) o.frequency.setValueAtTime(mtof(chord[v]), t);
  inc.g.gain.setTargetAtTime(PAD_LVL, t + 0.05, 1.3);
  old.g.gain.setTargetAtTime(0, t + 0.4, 1.1);
  st.bank ^= 1;
  st.chord = chord;
}

function pianoNote(m, t, vel) {
  const f = mtof(m);
  const g = gain(0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + 0.006);
  g.gain.setTargetAtTime(0, t + 0.006, rand(0.45, 0.65));
  g.connect(B.piano);
  const nodes = [g];
  const partials = [['sine', 1, 1], ['triangle', 2.002, 0.16], ['sine', 3.003, 0.04]];
  let first = null;
  for (const [type, r, l] of partials) {
    const o = osc(type, f * r);
    const og = gain(l);
    chain(o, og, g);
    o.start(t);
    o.stop(t + 4);
    nodes.push(o, og);
    first ??= o;
  }
  disposeOnEnd(first, nodes);
}

function playPiano() {
  if (!st.chord) return;
  const t = at(rand(0, 0.03));
  const top = st.chord.slice(2);
  let m = pick(top) + 12 + (Math.random() < 0.25 ? 12 : 0);
  if (m > 88) m -= 12;
  pianoNote(m, t, rand(0.12, 0.22));
  if (Math.random() < 0.2) pianoNote(pick(top) + 12, t + rand(0.05, 0.2), rand(0.07, 0.12));
}

function crackle(f) {
  const g = 0.35 * f * rand(0.25, 1);
  const n = Math.random() < 0.25 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    burst({
      t: at(rand(0, 0.02) + i * rand(0.01, 0.04)), dur: rand(0.004, 0.02),
      type: 'highpass', freq: rand(1500, 4500), q: rand(0.7, 3), gain: g, attack: 0.0008, out: B.crackle,
    });
  }
}

function woodPop(f) {
  const t = at();
  burst({ t, dur: 0.07, type: 'lowpass', freq: rand(600, 900), q: 1.5, gain: 0.3 * f, attack: 0.001, out: B.crackle });
  tone({ t, freq: rand(130, 160), freqEnd: 65, type: 'sine', dur: 0.08, gain: 0.18 * f, attack: 0.002, out: B.crackle });
}

// ---------------------------------------------------------------- core API
function unlock() {
  if (ctx) {
    if (ctx.state !== 'running') ctx.resume?.().catch(() => {});
    playSilence();
    return;
  }
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return;
  try { ctx = new AC({ latencyHint: 'interactive' }); } catch { ctx = new AC(); }

  master = gain(0);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 3;
  comp.attack.value = 0.01; comp.release.value = 0.25;
  chain(master, comp, ctx.destination);

  sfx = gain(1);
  sfx.connect(master);
  verbIn = gain(1);
  const conv = ctx.createConvolver();
  conv.buffer = makeIR();
  chain(verbIn, conv, gain(0.6), master);

  whiteBuf = makeNoise(2, false);
  brownBuf = makeNoise(4, true);
  B = buildBeds();

  glide(master.gain, muted ? 0 : MASTER, 0.3);
  ctx.resume?.().catch(() => {});
  playSilence();

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend?.().catch(() => {});
      else ctx.resume?.().catch(() => {});
    });
  }
}

// iOS: playing a 1-sample buffer inside the gesture fully unlocks output.
function playSilence() {
  const s = ctx.createBufferSource();
  s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
  s.connect(ctx.destination);
  s.start(0);
  s.onended = () => { try { s.disconnect(); } catch { /* ok */ } };
}

function setMuted(v) {
  muted = !!v;
  try { globalThis.localStorage?.setItem(LS_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
  if (master) glide(master.gain, muted ? 0 : MASTER, 0.12);
}

function update(dt, s = {}) {
  if (!ctx || !B) return;
  dt = Math.min(Math.max(+dt || 0, 0), 0.25);
  st.t += dt;
  const scene = s.scene || 'city';
  const sc = SCENES[scene] || SCENES.city;

  // Try to recover an interrupted context (iOS calls, tab switches).
  if (ctx.state !== 'running' && st.t - st.resumeAt > 2 && !(typeof document !== 'undefined' && document.hidden)) {
    st.resumeAt = st.t;
    ctx.resume?.().catch(() => {});
  }

  // Gust model: two layers of smoothed random targets.
  if ((st.gATimer -= dt) <= 0) { st.gAT = rand(0.15, 1); st.gATimer = rand(2.5, 6); }
  if ((st.gBTimer -= dt) <= 0) { st.gBT = Math.random() ** 2; st.gBTimer = rand(0.4, 1.4); }
  st.gA += (st.gAT - st.gA) * (1 - Math.exp(-dt / 1.6));
  st.gB += (st.gBT - st.gB) * (1 - Math.exp(-dt / 0.35));

  const fire = clamp01(s.fire) * sc.fire;
  const live = ready();

  // Fire crackle events (Poisson timing, ~6–14/s).
  if ((st.crackleT -= dt) <= 0) {
    const rate = 6 + 8 * fire;
    st.crackleT = -Math.log(1 - Math.random()) / rate;
    if (live && fire > 0.02) crackle(fire);
  }
  if ((st.popT -= dt) <= 0) {
    st.popT = rand(1.5, 5);
    if (live && fire > 0.1) woodPop(fire);
  }

  // Music: chord progression + sparse piano.
  const mode = scene === 'bunker' ? 'bunker' : scene === 'endingB' ? 'endingB' : null;
  if (mode && mode !== st.mode) {
    st.mode = mode; st.chordIdx = 0; st.chordT = rand(6, 8);
    nextChord();
  } else if (mode && (st.chordT -= dt) <= 0) {
    st.chordIdx++; st.chordT = rand(6, 8);
    nextChord();
  }
  if (scene === 'bunker' && (st.pianoT -= dt) <= 0) {
    st.pianoT = rand(0.6, 1.8);
    if (live) playPiano();
  }

  // Parameter updates at ~20 Hz.
  if ((st.tick -= dt) > 0) return;
  st.tick = 0.05;
  const t = st.t;

  // Wind.
  const base = clamp01(s.wind ?? 0.6);
  const run = clamp01((s.speed || 0) / 7);
  const g = clamp01(base * (0.45 + 0.55 * st.gA) + 0.3 * base * st.gB + 0.1 * run);
  glide(B.windG.gain, 0.18 * sc.wind * (0.25 + 0.75 * g), 0.25);
  glide(B.windBP.frequency, 260 + 1100 * g, 0.3);
  const wh = clamp01((g - 0.62) / 0.38);
  glide(B.whG.gain, 0.3 * wh * sc.wind, 0.4);
  glide(B.whBP.frequency, 1100 + 700 * st.gB + 300 * st.gA, 0.5);
  glide(B.rumG.gain, sc.rumble * (0.03 + 0.03 * st.gA), 0.5);

  // Fire roar with flicker.
  glide(B.fireG.gain, 0.35 * fire * rand(0.8, 1), 0.08);
  glide(B.fireLP.frequency, 450 + 550 * fire + rand(-80, 80), 0.1);

  // Steam.
  const steam = clamp01(s.steam) * sc.steam;
  const mod = 0.85 + 0.1 * Math.sin(t * 0.7) + 0.05 * Math.sin(t * 2.3);
  glide(B.steamG.gain, 0.12 * steam * mod, 0.2);
  glide(B.steamBP.frequency, 4300 + 900 * Math.sin(t * 0.37), 0.3);

  // Drone.
  const drone = clamp01(s.drone) * sc.drone;
  glide(B.droneG.gain, 0.15 * drone, 0.15);
  B.droneOsc.forEach((o, i) => glide(o.detune, 14 * Math.sin(t * (0.7 + i * 0.31)) + 20 * drone, 0.15));

  // Indoor / bunker muffling of outdoor beds.
  const muffle = s.indoor ? 520 : scene === 'bunker' ? 400 : 18000;
  glide(B.outLP.frequency, muffle, 0.25);
  glide(B.out.gain, s.indoor ? 0.6 : 1, 0.25);

  // Music and HVAC.
  const lvl = scene === 'bunker' ? 0.22 : scene === 'endingB' ? 0.15 : 0;
  glide(B.music.gain, lvl, lvl > 0 ? 1.5 : 0.9);
  glide(B.padLP.frequency, scene === 'endingB' ? 1250 : 900, 1);
  glide(B.humG.gain, scene === 'bunker' ? 0.05 : 0, 1.2);
}

// ---------------------------------------------------------------- footsteps
function step(surface = 'snow', sprint = false) {
  const v = sprint ? 1.25 : 1;
  const t0 = at();
  if (surface === 'marble') {
    burst({ t: t0, dur: 0.018, type: 'highpass', freq: 2500, q: 0.7, gain: 0.28 * v, attack: 0.0008, wet: 0.5 });
    tone({ t: t0, freq: rand(1900, 2300), type: 'triangle', dur: 0.05, gain: 0.05 * v, attack: 0.001, wet: 0.6 });
    tone({ t: t0, freq: 160, freqEnd: 90, type: 'sine', dur: 0.05, gain: 0.12 * v, attack: 0.002 });
    return;
  }
  if (surface === 'asphalt') {
    tone({ t: t0, freq: 95, freqEnd: 50, type: 'sine', dur: 0.09, gain: 0.26 * v, attack: 0.004 });
    burst({ t: t0, dur: 0.06, type: 'lowpass', freq: 500, gain: 0.14 * v, attack: 0.003 });
    burst({
      t: t0 + 0.015, dur: sprint ? 0.12 : 0.16, type: 'bandpass', freq: rand(1800, 2800),
      freqEnd: rand(900, 1300), q: 1.4, gain: 0.11 * v, attack: 0.01,
    });
    for (let i = 0; i < 2; i++) {
      burst({ t: t0 + rand(0.04, 0.12), dur: 0.01, type: 'highpass', freq: 4000, gain: 0.04 * v, attack: 0.001 });
    }
    return;
  }
  // Snow: soft thump + granular crunch micro-bursts.
  const span = sprint ? 0.09 : 0.13;
  burst({ t: t0, dur: 0.07, type: 'lowpass', freq: 350, q: 0.7, gain: 0.2 * v, attack: 0.006 });
  const n = 5 + ((Math.random() * 4) | 0);
  for (let i = 0; i < n; i++) {
    burst({
      t: t0 + span * (i / n) + rand(0, span / n), dur: rand(0.008, 0.028), type: 'bandpass',
      freq: rand(1400, 4200), q: rand(0.8, 2.5), gain: 0.17 * v * rand(0.4, 1) * (1 - i / (n * 1.6)), attack: 0.001,
    });
  }
}

// ---------------------------------------------------------------- one-shots
function pluck(t, f, g) {
  const filter = { type: 'lowpass', freq: 1400 };
  tone({ t, freq: f, type: 'triangle', dur: 0.35, gain: g, attack: 0.003, filter });
  tone({ t, freq: f * 2, type: 'sine', dur: 0.2, gain: g * 0.25, attack: 0.003 });
}

function clunk(t, g, pitch = 1) {
  burst({ t, dur: 0.05, type: 'bandpass', freq: 1100 * pitch, q: 1.5, gain: g, attack: 0.001, wet: 0.25 });
  [330, 812, 1376, 2210].forEach((f, i) => {
    tone({ t, freq: f * pitch * rand(0.95, 1.05), type: i ? 'sine' : 'triangle', dur: rand(0.25, 0.4), gain: (g * 0.25) / (i + 1), attack: 0.001, wet: 0.25 });
  });
  tone({ t, freq: 120 * pitch, freqEnd: 70 * pitch, type: 'sine', dur: 0.08, gain: g * 0.6, attack: 0.002 });
}

function ratchetClick(t, g) {
  burst({ t, dur: 0.01, type: 'highpass', freq: 2500, gain: g, attack: 0.0005 });
  burst({ t, dur: 0.03, type: 'bandpass', freq: rand(3000, 3600), q: 9, gain: g * 0.8, attack: 0.0005 });
  tone({ t, freq: rand(170, 200), type: 'sine', dur: 0.03, gain: g * 0.3, attack: 0.001 });
}

function pickup() {
  const t0 = at();
  for (let i = 0; i < 5; i++) {
    burst({ t: t0 + i * 0.04 + rand(0, 0.02), dur: rand(0.04, 0.08), type: 'bandpass', freq: rand(900, 2600), q: 1.2, gain: rand(0.08, 0.16), attack: 0.01 });
  }
  pluck(t0 + 0.12, 392, 0.22);
}

function search() {
  const t0 = at();
  burst({ t: t0, dur: 0.08, type: 'lowpass', freq: 300, gain: 0.15, attack: 0.005 });
  for (let i = 0; i < 14; i++) {
    const t = t0 + rand(0, 0.65);
    if (Math.random() < 0.55) {
      burst({ t, dur: rand(0.05, 0.12), type: 'bandpass', freq: rand(500, 1300), q: rand(0.7, 1.5), gain: rand(0.1, 0.2), attack: 0.008 });
    } else {
      burst({ t, dur: rand(0.015, 0.04), type: 'highpass', freq: rand(3500, 6000), q: 1, gain: rand(0.05, 0.12), attack: 0.001 });
    }
  }
}

function ignite() {
  const t0 = at();
  burst({ t: t0, dur: 1.2, type: 'bandpass', freq: 250, freqEnd: 1800, glide: 0.5, q: 0.9, gain: 0.4, attack: 0.25, hold: 0.15 });
  burst({ t: t0, dur: 1.4, type: 'lowpass', freq: 300, freqEnd: 650, q: 0.8, gain: 0.35, attack: 0.3, hold: 0.2, buf: brownBuf });
  for (let i = 0; i < 9; i++) {
    burst({ t: t0 + rand(0.2, 1.3), dur: rand(0.005, 0.02), type: 'highpass', freq: rand(2000, 5000), q: 1.5, gain: rand(0.1, 0.25), attack: 0.0008 });
  }
}

function achievement() {
  const t0 = at();
  [62, 66, 69].forEach((m, i) => {
    const t = t0 + i * 0.13;
    const f = mtof(m);
    tone({ t, freq: f, type: 'sine', dur: 1.1, gain: 0.2, attack: 0.003, wet: 0.6 });
    tone({ t, freq: f * 4, type: 'sine', dur: 0.18, gain: 0.05, attack: 0.002, wet: 0.6 });
    tone({ t, freq: f * 2, type: 'triangle', dur: 0.5, gain: 0.03, attack: 0.003, wet: 0.6 });
  });
}

function dialogue() {
  tone({ freq: 1900, type: 'sine', dur: 0.03, gain: 0.05, attack: 0.002 });
  burst({ dur: 0.006, type: 'highpass', freq: 6000, gain: 0.025, attack: 0.0005 });
}

function uiClick() {
  burst({ dur: 0.006, type: 'highpass', freq: 4000, gain: 0.12, attack: 0.0005 });
  tone({ freq: 1300, type: 'triangle', dur: 0.02, gain: 0.06, attack: 0.001 });
}

function denied() {
  const t0 = at();
  for (let i = 0; i < 2; i++) {
    const t = t0 + i * 0.15;
    tone({ t, freq: 116, type: 'square', dur: 0.11, gain: 0.14, attack: 0.008, hold: 0.06, filter: { type: 'lowpass', freq: 520, q: 1 } });
    tone({ t, freq: 58, type: 'sine', dur: 0.11, gain: 0.1, attack: 0.008, hold: 0.06 });
  }
}

function drink() {
  const t0 = at();
  for (const t of [t0, t0 + 0.38]) {
    tone({ t, freq: 210, freqEnd: 95, type: 'sine', dur: 0.12, gain: 0.22, attack: 0.01 });
    burst({ t: t + 0.02, dur: 0.08, type: 'lowpass', freq: 450, gain: 0.12, attack: 0.01 });
  }
  burst({ t: t0 + 0.8, dur: 0.75, type: 'bandpass', freq: 900, freqEnd: 600, q: 0.6, gain: 0.1, attack: 0.18 });
}

function build() {
  const t0 = at();
  clunk(t0, 0.35);
  clunk(t0 + 0.5, 0.3, 0.9);
  clunk(t0 + 1.05, 0.4, 0.8);
  for (let i = 0; i < 5; i++) {
    ratchetClick(t0 + 0.15 + i * 0.055, 0.18);
    ratchetClick(t0 + 0.65 + i * 0.06, 0.18);
  }
}

function crankTick() {
  const t = at();
  ratchetClick(t, 0.25 * rand(0.85, 1.1));
  tone({ t, freq: rand(580, 640), type: 'sine', dur: 0.12, gain: 0.03, attack: 0.001 });
}

function steamBurst() {
  const t0 = at();
  burst({ t: t0, dur: 1.5, type: 'highpass', freq: 1500, q: 0.7, gain: 0.32, attack: 0.03, hold: 0.5 });
  burst({ t: t0, dur: 1.5, type: 'bandpass', freq: 5200, freqEnd: 2600, q: 0.8, gain: 0.28, attack: 0.02, hold: 0.4 });
  burst({ t: t0, dur: 0.9, type: 'lowpass', freq: 250, gain: 0.25, attack: 0.02, buf: brownBuf });
}

function gateOpen() {
  const t0 = at();
  const lp = { type: 'lowpass', freq: 160, q: 1 };
  tone({ t: t0, freq: 38, freqEnd: 46, type: 'sawtooth', dur: 3, gain: 0.3, attack: 0.5, hold: 1.8, filter: lp });
  tone({ t: t0, freq: 57, freqEnd: 69, type: 'sawtooth', dur: 3, gain: 0.12, attack: 0.5, hold: 1.8, filter: lp });
  burst({ t: t0, dur: 3, type: 'lowpass', freq: 180, q: 0.8, gain: 0.45, attack: 0.4, hold: 1.9, buf: brownBuf });
  burst({ t: t0 + 0.3, dur: 2.2, type: 'highpass', freq: 3000, gain: 0.12, attack: 0.6, hold: 0.9 });
  clunk(t0, 0.4, 0.5);
  clunk(t0 + 2.85, 0.5, 0.45);
}

function alarm() {
  const t0 = at();
  for (let i = 0; i < 2; i++) {
    const t = t0 + i * 0.19;
    const o = { t, freq: 1750 - i * 250, freqEnd: 980 - i * 200, glide: 0.11, dur: 0.13, attack: 0.005 };
    tone({ ...o, type: 'triangle', gain: 0.18 });
    tone({ ...o, type: 'square', gain: 0.04, filter: { type: 'lowpass', freq: 2500 } });
  }
}

function freeze() {
  const t0 = at();
  tone({ t: t0, freq: 82.4, type: 'sine', dur: 3, gain: 0.28, attack: 0.9, hold: 0.6, wet: 0.5 });
  tone({ t: t0, freq: 123.9, type: 'triangle', dur: 3, gain: 0.08, attack: 1.1, hold: 0.4, filter: { type: 'lowpass', freq: 400 }, wet: 0.6 });
  tone({ t: t0, freq: 165.3, type: 'sine', dur: 2.6, gain: 0.04, attack: 1.2, wet: 0.6 });
  burst({ t: t0, dur: 2.6, type: 'bandpass', freq: 400, freqEnd: 1300, glide: 1.4, q: 0.7, gain: 0.25, attack: 1.2, buf: brownBuf });
}

function shun() {
  const t0 = at();
  burst({ t: t0, dur: 0.4, type: 'lowpass', freq: 500, gain: 0.05, attack: 0.05, buf: brownBuf });
  const f = rand(2200, 2500);
  [[1, 0.5, 0.06], [2.32, 0.3, 0.03], [4.25, 0.18, 0.015]].forEach(([r, d, g]) => {
    tone({ t: t0 + 0.05, freq: f * r, type: 'sine', dur: d, gain: g, attack: 0.001, wet: 0.5 });
  });
}

// ---------------------------------------------------------------- export
export const audio = {
  unlock: guard(unlock),
  get muted() { return muted; },
  setMuted: guard(setMuted),
  toggleMute() { guard(setMuted)(!muted); return muted; },
  update: guard(update),
  step: sfxFn(step),
  pickup: sfxFn(pickup),
  search: sfxFn(search),
  ignite: sfxFn(ignite),
  achievement: sfxFn(achievement),
  dialogue: sfxFn(dialogue),
  uiClick: sfxFn(uiClick),
  denied: sfxFn(denied),
  drink: sfxFn(drink),
  build: sfxFn(build),
  crankTick: sfxFn(crankTick),
  steamBurst: sfxFn(steamBurst),
  gateOpen: sfxFn(gateOpen),
  alarm: sfxFn(alarm),
  freeze: sfxFn(freeze),
  shun: sfxFn(shun),
};

export default audio;

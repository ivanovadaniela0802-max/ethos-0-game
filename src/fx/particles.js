// Sprite-based atmospheric FX: soft 256² wispy cloud sprites (THREE.Sprite) for vent steam, barrel
// smoke and cold breath; additive glow sprites for flames and sparks; camera-wrapped snowfall.
import * as THREE from 'three';
import { TEX } from '../core/textures.js';

const KINDS = {
  steam:  { tex: 'wisp', color: 0xf2ece4, life: [3.0, 4.6], size: [0.5, 2.6], opacity: 0.26, rise: [0.6, 1.1], spread: 0.45, drag: 0.4, blend: THREE.NormalBlending },
  smoke:  { tex: 'wisp', color: 0x4a4541, life: [3.4, 5.2], size: [0.35, 2.4], opacity: 0.42, rise: [0.9, 1.4], spread: 0.18, drag: 0.35, blend: THREE.NormalBlending },
  breath: { tex: 'wisp', color: 0xf4f6f8, life: [0.9, 1.4], size: [0.05, 0.42], opacity: 0.22, rise: [0.05, 0.15], spread: 0.02, drag: 1.6, blend: THREE.NormalBlending },
  flame:  { tex: 'fireGlow', color: 0xffa040, life: [0.35, 0.6], size: [0.55, 0.12], opacity: 0.9, rise: [0.9, 1.5], spread: 0.16, drag: 0.6, blend: THREE.AdditiveBlending },
  spark:  { tex: 'spark', color: 0xffc070, life: [0.8, 1.8], size: [0.05, 0.02], opacity: 1.0, rise: [1.4, 2.8], spread: 0.6, drag: 0.25, blend: THREE.AdditiveBlending, flicker: true },
};

const tmp = new THREE.Vector3();

export class SpriteFX {
  constructor(scene, { budget = 260 } = {}) {
    this.scene = scene;
    this.emitters = [];
    this.live = [];
    this.free = {};
    this.budget = budget;
    this.count = 0;
    this.focus = new THREE.Vector3();
    this.cullDist = 55;
  }

  _texFor(kind) {
    const k = KINDS[kind];
    if (k.tex === 'wisp') return TEX.wisp[Math.floor(Math.random() * TEX.wisp.length)];
    return TEX[k.tex];
  }

  _acquire(kind) {
    const pool = this.free[kind] || (this.free[kind] = []);
    if (pool.length) return pool.pop();
    if (this.count >= this.budget) return null;
    const k = KINDS[kind];
    const mat = new THREE.SpriteMaterial({
      map: this._texFor(kind), color: k.color, transparent: true, depthWrite: false,
      blending: k.blend, opacity: 0, fog: true,
    });
    const s = new THREE.Sprite(mat);
    s.renderOrder = 5;
    this.scene.add(s);
    this.count++;
    return { sprite: s, kind, vel: new THREE.Vector3(), age: 0, life: 1, spin: 0 };
  }

  /**
   * Register a continuous emitter. `pos` is a world-space Vector3 (kept by reference so it can move).
   * Returns the emitter object; set `.active = false` to pause, `.rate` to tune.
   */
  addEmitter({ kind, pos, rate = 4, active = true, velocity = null, sizeScale = 1, alwaysOn = false, interior = false }) {
    const e = { kind, pos, rate, active, velocity, sizeScale, acc: Math.random(), alwaysOn, interior };
    this.emitters.push(e);
    return e;
  }

  removeEmitter(e) {
    const i = this.emitters.indexOf(e);
    if (i >= 0) this.emitters.splice(i, 1);
  }

  emit(kind, pos, velocity = null, sizeScale = 1) {
    const p = this._acquire(kind);
    if (!p) return;
    const k = KINDS[kind];
    p.age = 0;
    p.life = k.life[0] + Math.random() * (k.life[1] - k.life[0]);
    p.sizeScale = sizeScale;
    p.sprite.position.set(
      pos.x + (Math.random() - 0.5) * k.spread,
      pos.y + Math.random() * 0.05,
      pos.z + (Math.random() - 0.5) * k.spread,
    );
    const rise = k.rise[0] + Math.random() * (k.rise[1] - k.rise[0]);
    p.vel.set((Math.random() - 0.5) * 0.25, rise, (Math.random() - 0.5) * 0.25);
    if (kind === 'spark') p.vel.set((Math.random() - 0.5) * 1.2, rise, (Math.random() - 0.5) * 1.2);
    if (velocity) p.vel.add(velocity);
    p.spin = (Math.random() - 0.5) * 0.6;
    p.sprite.material.rotation = Math.random() * Math.PI * 2;
    p.sprite.visible = true;
    this.live.push(p);
  }

  burst(kind, pos, n = 10, velocity = null, sizeScale = 1) {
    for (let i = 0; i < n; i++) this.emit(kind, pos, velocity, sizeScale);
  }

  update(dt, wind = { x: 0.35, z: 0.1 }, timeSec = 0) {
    for (const e of this.emitters) {
      if (!e.active) continue;
      if (!e.alwaysOn && e.pos.distanceToSquared(this.focus) > this.cullDist * this.cullDist) continue;
      e.acc += e.rate * dt;
      while (e.acc >= 1) {
        e.acc -= 1;
        this.emit(e.kind, e.pos, e.velocity, e.sizeScale);
      }
    }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      const k = KINDS[p.kind];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        p.sprite.visible = false;
        p.sprite.material.opacity = 0;
        this.live.splice(i, 1);
        this.free[p.kind].push(p);
        continue;
      }
      const dragK = Math.exp(-k.drag * dt);
      p.vel.x = p.vel.x * dragK + wind.x * dt * (p.kind === 'spark' ? 0.4 : 0.9);
      p.vel.z = p.vel.z * dragK + wind.z * dt * (p.kind === 'spark' ? 0.4 : 0.9);
      if (p.kind === 'spark') p.vel.y -= 1.2 * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      const size = (k.size[0] + (k.size[1] - k.size[0]) * Math.sqrt(t)) * p.sizeScale;
      p.sprite.scale.set(size, size, size);
      p.sprite.material.rotation += p.spin * dt;
      // Fade in quickly, fade out slowly.
      let a = k.opacity * Math.min(1, t * 6) * Math.pow(1 - t, 1.4);
      if (k.flicker) a *= 0.6 + 0.4 * Math.sin(timeSec * 40 + i);
      p.sprite.material.opacity = a;
    }
  }

  clearAll() {
    for (const p of this.live) { p.sprite.visible = false; this.free[p.kind].push(p); }
    this.live.length = 0;
  }
}

/** Camera-following snowfall (Points with a soft flake sprite). */
export function createSnow(scene, count = 1600) {
  const R = 38, H = 26;
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * R * 2;
    pos[i * 3 + 1] = Math.random() * H;
    pos[i * 3 + 2] = (Math.random() - 0.5) * R * 2;
    speed[i] = 0.7 + Math.random() * 0.9;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    map: TEX.flake, color: 0xe8eef6, size: 0.075, sizeAttenuation: true,
    transparent: true, opacity: 0.85, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  let t = 0;
  return {
    points,
    update(dt, center, wind = { x: 0.35, z: 0.1 }, intensity = 1) {
      t += dt;
      const a = geo.attributes.position.array;
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        a[j] += (wind.x * 1.6 + Math.sin(t * 0.8 + i) * 0.18) * dt;
        a[j + 1] -= speed[i] * dt * (0.6 + intensity * 0.6);
        a[j + 2] += (wind.z * 1.6 + Math.cos(t * 0.7 + i * 0.5) * 0.18) * dt;
        if (a[j + 1] < 0) a[j + 1] += H;
        // Wrap horizontally around the camera so the volume follows the player.
        const dx = a[j] - center.x, dz = a[j + 2] - center.z;
        if (dx > R) a[j] -= R * 2; else if (dx < -R) a[j] += R * 2;
        if (dz > R) a[j + 2] -= R * 2; else if (dz < -R) a[j + 2] += R * 2;
      }
      geo.attributes.position.needsUpdate = true;
      tmp.set(0, 0, 0);
    },
  };
}

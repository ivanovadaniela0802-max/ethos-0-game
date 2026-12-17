// Virtual light manager. The city has dozens of light sources (sodium lamps, fire barrels, lit
// windows), but a fixed small pool of real PointLights is re-assigned each frame to the sources
// that matter most near the camera. Keeps shader light counts constant (no recompiles) and mobile
// GPUs fast. Distant sources still read through emissive meshes, glow sprites and ground pools.
import * as THREE from 'three';

export class LightManager {
  constructor(scene, poolSize = 10) {
    this.virtual = [];
    this.pool = [];
    this.gain = 1;
    this.focus = new THREE.Vector3();
    for (let i = 0; i < poolSize; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 1.6);
      l.castShadow = false;
      l.userData.v = null;
      l.userData.fade = 0;
      scene.add(l);
      this.pool.push(l);
    }
  }

  /** Register a light source. Returns a handle with mutable `intensity`, `color`, `pos`. */
  add({ pos, color = 0xffffff, intensity = 1, distance = 10, decay = 1.6, priority = 1, flicker = 0, group = 'city' }) {
    const v = {
      pos: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z),
      color: new THREE.Color(color), intensity, distance, decay, priority, flicker,
      group, enabled: true, seed: Math.random() * 100,
    };
    this.virtual.push(v);
    return v;
  }

  setGroupEnabled(group, on) {
    for (const v of this.virtual) if (v.group === group) v.enabled = on;
  }

  update(dt, timeSec) {
    const f = this.focus;
    const scored = [];
    for (const v of this.virtual) {
      if (!v.enabled || v.intensity <= 0.001) continue;
      const d = v.pos.distanceTo(f);
      if (d > v.distance + 45) continue;
      scored.push({ v, s: (v.intensity * v.priority) / Math.max(4, d - v.distance * 0.35) });
    }
    scored.sort((a, b) => b.s - a.s);
    const chosen = new Set(scored.slice(0, this.pool.length).map((e) => e.v));

    // Keep lights that are still chosen on the same slot (avoids popping), free the rest.
    const freeSlots = [];
    for (const l of this.pool) {
      if (l.userData.v && chosen.has(l.userData.v)) chosen.delete(l.userData.v);
      else { l.userData.v = null; freeSlots.push(l); }
    }
    for (const v of chosen) {
      const l = freeSlots.pop();
      if (!l) break;
      l.userData.v = v;
      l.userData.fade = 0;
    }
    for (const l of this.pool) {
      const v = l.userData.v;
      if (!v) { l.intensity = 0; continue; }
      l.userData.fade = Math.min(1, l.userData.fade + dt * 3);
      let k = 1;
      if (v.flicker) {
        const t = timeSec * 9 + v.seed;
        k = 1 - v.flicker * (0.5 + 0.5 * Math.sin(t) * Math.sin(t * 2.3 + 1.1) * Math.sin(t * 0.7));
      }
      l.position.copy(v.pos);
      l.color.copy(v.color);
      l.distance = v.distance;
      l.decay = v.decay;
      l.intensity = v.intensity * k * l.userData.fade * this.gain;
    }
  }
}

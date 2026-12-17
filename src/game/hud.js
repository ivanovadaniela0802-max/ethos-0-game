// HUD: compass strip, rotating corner radar, survival bars, mission card, inventory, contextual
// prompt (with hold ring), toasts and the achievement banner. Pure DOM/canvas — no game logic.
import { T, getLang } from '../i18n.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const wrap180 = (d) => ((d + 540) % 360) - 180;

export class HUD {
  constructor(map) {
    this.map = map;
    this.el = {
      hud: $('hud'), strip: $('compass-strip'), target: $('compass-target'), dist: $('compass-dist'),
      zoneLine: $('zone-line'), zone: $('zone-label'), temp: $('temp-label'),
      missionTag: $('mission-tag'), missionGoal: $('mission-goal'), missionParts: $('mission-parts'), mission: $('mission'),
      prompt: $('prompt'), promptKey: $('prompt-key'), promptText: $('prompt-text'), promptRing: $('prompt-ring'),
      act: $('btn-action'), actLabel: $('btn-action-label'), actRing: $('btn-action-ring'),
      toasts: $('toasts'), ach: $('achievement'), achTitle: $('ach-title'), achPerk: $('ach-perk'),
      badge: $('bunker-badge'), radar: $('radar'),
    };
    this.stats = {};
    document.querySelectorAll('.stat').forEach((s) => { this.stats[s.dataset.stat] = { root: s, bar: s.querySelector('i'), val: s.querySelector('b'), last: -1 }; });
    this.inv = {};
    document.querySelectorAll('.inv').forEach((s) => { this.inv[s.dataset.inv] = { root: s, val: s.querySelector('b'), last: -1 }; });
    this.ctx = this.el.radar.getContext('2d');
    this._buildCompass();
    this._buildMapCanvas();
    this.promptState = '';
    this.achTimer = null;
  }

  // ---------------------------------------------------------------- compass
  _buildCompass() {
    this.marks = [];
    this.el.strip.innerHTML = '';
    for (let b = 0; b < 360; b += 15) {
      const s = document.createElement('span');
      if (b % 45 === 0) s.className = 'card' + (b === 0 ? ' n' : '');
      else s.className = 'tick';
      this.el.strip.appendChild(s);
      this.marks.push({ b, s });
    }
    this.relabelCompass();
  }

  relabelCompass() {
    const L = getLang() === 'bg' ? ['С', 'СИ', 'И', 'ЮИ', 'Ю', 'ЮЗ', 'З', 'СЗ'] : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (const m of this.marks) if (m.b % 45 === 0) m.s.textContent = L[m.b / 45];
  }

  /** heading: radians, 0 = north (−Z), clockwise. target: {x, z} | null. */
  updateCompass(heading, px, pz, target) {
    const hd = (heading * 180) / Math.PI;
    const FOV = 100;
    for (const m of this.marks) {
      const d = wrap180(m.b - hd);
      if (Math.abs(d) > FOV / 2 + 5) { m.s.style.display = 'none'; continue; }
      m.s.style.display = '';
      m.s.style.left = `${50 + (d / FOV) * 100}%`;
      m.s.style.opacity = String(1 - Math.pow(Math.abs(d) / (FOV / 2 + 5), 3) * 0.8);
    }
    const t = this.el.target;
    if (!target) { t.style.opacity = '0'; return; }
    const dx = target.x - px, dz = target.z - pz;
    const b = (Math.atan2(dx, -dz) * 180) / Math.PI;
    let d = wrap180(b - hd);
    const edge = Math.abs(d) > FOV / 2 - 4;
    d = Math.max(-FOV / 2 + 4, Math.min(FOV / 2 - 4, d));
    t.style.opacity = '1';
    t.style.left = `${50 + (d / FOV) * 100}%`;
    t.classList.toggle('edge', edge);
    this.el.dist.textContent = `${Math.round(Math.hypot(dx, dz))} m`;
  }

  setZone(zoneKey, tempKey, warm) {
    const z = T(zoneKey), tt = T(tempKey);
    if (this._zone !== z) { this.el.zone.textContent = z; this._zone = z; }
    if (this._temp !== tt) { this.el.temp.textContent = tt; this._temp = tt; }
    this.el.zoneLine.classList.toggle('warm', !!warm);
  }

  // ---------------------------------------------------------------- radar
  _buildMapCanvas() {
    const S = 4, E = 80;
    this.mapS = S; this.mapE = E;
    const c = document.createElement('canvas');
    c.width = c.height = E * 2 * S;
    const g = c.getContext('2d');
    const X = (x) => (x + E) * S, Z = (z) => (z + E) * S;
    const m = this.map;
    g.fillStyle = '#0d1218'; g.fillRect(0, 0, c.width, c.height);
    // canal
    g.fillStyle = '#12304a';
    g.fillRect(0, Z(m.canal.z1), c.width, (m.canal.z2 - m.canal.z1) * S);
    // roads
    g.fillStyle = '#2a3038';
    for (const r of m.roads) g.fillRect(X(r.x1), Z(r.z1), (r.x2 - r.x1) * S, (r.z2 - r.z1) * S);
    if (m.roundabout) {
      g.beginPath(); g.arc(X(m.roundabout.x), Z(m.roundabout.z), m.roundabout.rOuter * S, 0, TAU); g.fill();
      g.fillStyle = '#1a2026'; g.beginPath(); g.arc(X(m.roundabout.x), Z(m.roundabout.z), m.roundabout.rIsland * S, 0, TAU); g.fill();
    }
    // bridges
    g.fillStyle = '#3a414a';
    for (const b of m.bridges) g.fillRect(X(b.x - b.w / 2), Z(m.canal.z1 - 0.3), b.w * S, (m.canal.z2 - m.canal.z1 + 0.6) * S);
    // rails
    g.strokeStyle = '#4b4339'; g.lineWidth = 2; g.setLineDash([6, 4]);
    for (const r of m.rails) { g.beginPath(); g.moveTo(X(r.x1), Z(r.z)); g.lineTo(X(r.x2), Z(r.z)); g.stroke(); }
    g.setLineDash([]);
    // buildings
    for (const b of m.buildings) {
      g.fillStyle = b.kind === 'garage' || b.kind === 'depot' ? '#232a31' : '#1d242c';
      g.fillRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * S, b.d * S);
      g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1;
      g.strokeRect(X(b.x - b.w / 2), Z(b.z - b.d / 2), b.w * S, b.d * S);
    }
    // heat pipe route
    if (m.pipe) {
      g.strokeStyle = 'rgba(184,52,42,0.65)'; g.lineWidth = 2.5;
      g.beginPath(); m.pipe.forEach((p, i) => (i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z)))); g.stroke();
    }
    this.mapCanvas = c;
  }

  /**
   * Draw the rotating radar. o = { px, pz, heading, range, dyn: [{x,z,kind,color,r}], target, route }
   */
  drawRadar(o) {
    const ctx = this.ctx, Wd = this.el.radar.width, C = Wd / 2, R = C - 4;
    const k = R / o.range; // px per metre
    const S = this.mapS, E = this.mapE;
    const cos = Math.cos(-o.heading), sin = Math.sin(-o.heading);
    const to = (x, z) => {
      const dx = x - o.px, dz = z - o.pz;
      return [(dx * cos - dz * sin) * k, (dx * sin + dz * cos) * k];
    };
    ctx.clearRect(0, 0, Wd, Wd);
    ctx.save();
    ctx.beginPath(); ctx.arc(C, C, R, 0, TAU); ctx.clip();
    ctx.fillStyle = '#080b0f'; ctx.fillRect(0, 0, Wd, Wd);
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate(-o.heading);
    ctx.scale(k / S, k / S);
    ctx.globalAlpha = 0.95;
    ctx.drawImage(this.mapCanvas, -(o.px + E) * S, -(o.pz + E) * S);
    ctx.restore();
    ctx.translate(C, C);
    // range rings
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    [0.33, 0.66].forEach((f) => { ctx.beginPath(); ctx.arc(0, 0, R * f, 0, TAU); ctx.stroke(); });
    // marked route
    if (o.route && o.route.length > 1) {
      ctx.strokeStyle = 'rgba(255,178,90,0.85)'; ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
      ctx.beginPath();
      o.route.forEach((p, i) => { const [x, y] = to(p.x, p.z); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke(); ctx.setLineDash([]);
    }
    for (const d of o.dyn) {
      const [x, y] = to(d.x, d.z);
      if (x * x + y * y > (R + 20) * (R + 20)) continue;
      if (d.kind === 'scan') {
        ctx.fillStyle = 'rgba(255,50,40,0.16)'; ctx.strokeStyle = 'rgba(255,60,50,0.6)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, d.r * k, 0, TAU); ctx.fill(); ctx.stroke();
      } else if (d.kind === 'drone') {
        ctx.fillStyle = '#ff4b3e'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
      } else if (d.kind === 'fire') {
        ctx.fillStyle = 'rgba(255,140,50,0.95)'; ctx.shadowColor = '#ff8a3a'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
      } else if (d.kind === 'vent') {
        ctx.fillStyle = 'rgba(255,190,140,0.45)'; ctx.fillRect(x - 4, y - 3, 8, 6);
      } else if (d.kind === 'npc') {
        ctx.fillStyle = d.color || '#e9ecef'; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU); ctx.fill();
      } else if (d.kind === 'site') {
        ctx.strokeStyle = d.color; ctx.lineWidth = 2.5; ctx.fillStyle = d.lit ? d.color : 'transparent';
        ctx.beginPath(); ctx.rect(x - 6, y - 6, 12, 12); if (d.lit) { ctx.globalAlpha = 0.5; ctx.fill(); ctx.globalAlpha = 1; } ctx.stroke();
      }
    }
    // objective (clamped to the rim)
    if (o.target) {
      let [x, y] = to(o.target.x, o.target.z);
      const l = Math.hypot(x, y), lim = R - 10;
      if (l > lim) { x *= lim / l; y *= lim / l; }
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffb25a'; ctx.shadowColor = '#ffb25a'; ctx.shadowBlur = 12;
      ctx.fillRect(-6, -6, 12, 12); ctx.restore(); ctx.shadowBlur = 0;
    }
    // player
    ctx.fillStyle = '#f4f6f8';
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill();
    // north marker on the rim
    const [nx, ny] = [Math.sin(-o.heading) * (R - 12), -Math.cos(-o.heading) * (R - 12)];
    ctx.fillStyle = '#ffb25a'; ctx.font = '700 18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(getLang() === 'bg' ? 'С' : 'N', nx, ny);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(C, C, R, 0, TAU); ctx.stroke();
  }

  // ---------------------------------------------------------------- stats & inventory
  setStats(s, warmLow = 35) {
    for (const key of ['warmth', 'energy', 'dignity', 'respect']) {
      const st = this.stats[key];
      const v = Math.round(Math.max(0, Math.min(100, s[key])));
      if (v === st.last) continue;
      st.last = v;
      st.bar.style.width = `${v}%`;
      st.val.textContent = String(v);
      st.root.classList.toggle('low', key === 'warmth' ? v < warmLow : v < 20);
    }
  }

  setInventory(inv) {
    for (const key of Object.keys(this.inv)) {
      const it = this.inv[key];
      const v = inv[key] || 0;
      if (v === it.last) continue;
      if (it.last >= 0 && v > it.last) { it.root.classList.add('bump'); setTimeout(() => it.root.classList.remove('bump'), 260); }
      it.last = v;
      it.val.textContent = String(v);
      it.root.classList.toggle('empty', v === 0);
    }
  }

  // ---------------------------------------------------------------- mission card
  setMission(tagKey, goalKey, parts = [], flash = false) {
    this.el.missionTag.textContent = tagKey ? T(tagKey) : '';
    this.el.missionGoal.textContent = goalKey ? T(goalKey) : '';
    this.el.missionParts.innerHTML = '';
    for (const p of parts) {
      const li = document.createElement('li');
      li.textContent = T(p.key);
      if (p.done) li.className = 'done';
      this.el.missionParts.appendChild(li);
    }
    if (flash) {
      this.el.mission.classList.remove('flash');
      void this.el.mission.offsetWidth;
      this.el.mission.classList.add('flash');
    }
  }

  // ---------------------------------------------------------------- prompt
  /** p = null | { text, hold (bool), disabled, progress 0..1, short } */
  setPrompt(p, touch) {
    const el = this.el;
    if (!p) {
      if (this.promptState !== 'none') {
        el.prompt.classList.add('hidden');
        el.act.classList.add('idle');
        el.actLabel.textContent = 'E';
        el.actRing.style.strokeDashoffset = '113.1';
        this.promptState = 'none';
      }
      return;
    }
    const key = `${p.text}|${p.hold}|${p.disabled}|${touch}`;
    if (this.promptState !== key) {
      el.prompt.classList.remove('hidden');
      el.prompt.classList.toggle('disabled', !!p.disabled);
      el.promptKey.textContent = 'E';
      el.promptText.innerHTML = '';
      el.promptText.append(document.createTextNode(p.text));
      if (p.hold && !p.disabled) {
        const sm = document.createElement('small');
        sm.textContent = `(${T('holdHint')})`;
        el.promptText.append(sm);
      }
      el.act.classList.toggle('idle', !!p.disabled);
      el.actLabel.textContent = p.short || p.text;
      this.promptState = key;
    }
    const prog = Math.max(0, Math.min(1, p.progress || 0));
    el.promptRing.style.strokeDashoffset = String(100.5 * (1 - prog));
    el.actRing.style.strokeDashoffset = String(113.1 * (1 - prog));
  }

  // ---------------------------------------------------------------- toasts & achievements
  toast(text, cls = '') {
    const d = document.createElement('div');
    d.className = `toast ${cls}`;
    d.textContent = text;
    this.el.toasts.appendChild(d);
    while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
    setTimeout(() => d.remove(), 4300);
  }

  achievement(titleKey, perkKey) {
    this.el.achTitle.textContent = T(titleKey);
    this.el.achPerk.textContent = T(perkKey);
    this.el.ach.classList.add('show');
    clearTimeout(this.achTimer);
    this.achTimer = setTimeout(() => this.el.ach.classList.remove('show'), 5600);
    this._ach = [titleKey, perkKey];
  }

  relabel() {
    this.relabelCompass();
    if (this._ach) { this.el.achTitle.textContent = T(this._ach[0]); this.el.achPerk.textContent = T(this._ach[1]); }
    this._zone = this._temp = null;
    this.promptState = '';
  }
}

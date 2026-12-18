// HUD: compass strip, rotating corner radar, survival bars, mission card, inventory, contextual
// prompt (with hold ring), toasts, radar legend and the achievement banner.
import { T, getLang } from '../i18n.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const wrap180 = (d) => ((d + 540) % 360) - 180;

const LEGEND_SVGS = {
  target: '<svg viewBox="0 0 20 20" width="18" height="18"><line x1="1" y1="10" x2="10" y2="10" stroke="#ffb25a" stroke-width="2" stroke-dasharray="2.5 2"/><rect x="9.5" y="5.5" width="7" height="7" transform="rotate(45 13 9)" fill="#ffb25a"/></svg>',
  part: '<svg viewBox="0 0 20 20" width="18" height="18"><rect x="6" y="6" width="8" height="8" transform="rotate(45 10 10)" fill="#6ee7d8" stroke="#081318" stroke-width="1.4"/></svg>',
  site: '<svg viewBox="0 0 20 20" width="18" height="18"><rect x="4" y="4" width="12" height="12" rx="2" fill="rgba(255,178,90,0.22)" stroke="#ffb25a" stroke-width="2"/><circle cx="10" cy="10" r="2.2" fill="#ffb25a"/></svg>',
  gate: '<svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="7" fill="rgba(74,222,128,0.2)" stroke="#4ade80" stroke-width="2"/><circle cx="10" cy="10" r="3.2" fill="#4ade80"/></svg>',
  fire: '<svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="5" fill="#ff8c32"/><circle cx="10" cy="10" r="7.5" fill="none" stroke="rgba(255,140,50,0.45)" stroke-width="1.5"/></svg>',
  drone: '<svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="7.5" fill="rgba(255,55,45,0.2)" stroke="#ff4b3e" stroke-width="1.5"/><circle cx="10" cy="10" r="2.8" fill="#ff4b3e"/></svg>',
};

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
      badge: $('bunker-badge'), radar: $('radar'), legendGrid: $('tut-legend-grid'),
    };
    this.stats = {};
    document.querySelectorAll('.stat').forEach((s) => { this.stats[s.dataset.stat] = { root: s, bar: s.querySelector('i'), val: s.querySelector('b'), last: -1 }; });
    this.inv = {};
    document.querySelectorAll('.inv').forEach((s) => { this.inv[s.dataset.inv] = { root: s, val: s.querySelector('b'), last: -1 }; });
    this.ctx = this.el.radar.getContext('2d');
    this._buildCompass();
    this._buildMapCanvas();
    this.renderLegend();
    this.promptState = '';
    this.achTimer = null;
  }

  renderLegend() {
    const host = this.el.legendGrid;
    if (!host) return;
    const items = T('legendItems');
    if (!Array.isArray(items)) return;
    host.innerHTML = '';
    for (const [kind, label] of items) {
      const row = document.createElement('div');
      row.className = 'leg-item';
      const sym = document.createElement('span');
      sym.className = 'leg-sym';
      sym.innerHTML = LEGEND_SVGS[kind] || '';
      const txt = document.createElement('span');
      txt.textContent = label;
      row.append(sym, txt);
      host.appendChild(row);
    }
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
    // bridges (brighter so crossings stand out clearly)
    g.fillStyle = '#47515e';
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
   * Draw the rotating radar. o = { px, pz, heading, range, dyn: [...], target, route }
   */
  drawRadar(o) {
    const ctx = this.ctx, Wd = this.el.radar.width, C = Wd / 2, R = C - 4;
    const k = R / o.range; // px per metre
    const S = this.mapS, E = this.mapE;
    const cos = Math.cos(-o.heading), sin = Math.sin(-o.heading);
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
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

    // dashed guiding route to current objective
    if (o.route && o.route.length > 1) {
      ctx.strokeStyle = o.gateRoute ? 'rgba(74, 222, 128, 0.92)' : 'rgba(255, 178, 90, 0.90)';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      o.route.forEach((p, i) => { const [x, y] = to(p.x, p.z); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const d of o.dyn) {
      let [x, y] = to(d.x, d.z);
      const distPx = Math.hypot(x, y);
      const clampRim = d.kind === 'part' || d.kind === 'gate' || (d.kind === 'site' && d.active);
      if (!clampRim && distPx > R + 20) continue;
      if (clampRim && distPx > R - 13) {
        const s = (R - 13) / distPx;
        x *= s; y *= s;
      }

      if (d.kind === 'scan') {
        ctx.fillStyle = 'rgba(255,50,40,0.16)'; ctx.strokeStyle = 'rgba(255,60,50,0.6)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, d.r * k, 0, TAU); ctx.fill(); ctx.stroke();
      } else if (d.kind === 'drone') {
        ctx.fillStyle = '#ff4b3e'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
      } else if (d.kind === 'fire') {
        ctx.fillStyle = 'rgba(255,140,50,0.95)';
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, TAU); ctx.fill();
      } else if (d.kind === 'vent') {
        ctx.fillStyle = 'rgba(255,190,140,0.48)'; ctx.fillRect(x - 4, y - 3, 8, 6);
      } else if (d.kind === 'npc') {
        ctx.fillStyle = d.color || '#e9ecef';
        ctx.strokeStyle = '#081018'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill(); ctx.stroke();
      } else if (d.kind === 'part') {
        // Distinct cyan-mint diamond for every uncollected mission part
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#6ee7d8';
        ctx.strokeStyle = '#061217';
        ctx.lineWidth = 2;
        ctx.fillRect(-5.5, -5.5, 11, 11);
        ctx.strokeRect(-5.5, -5.5, 11, 11);
        ctx.restore();
      } else if (d.kind === 'site') {
        // Assembly site / built shelter
        const sz = d.active ? 7.5 + pulse * 1.5 : 6;
        ctx.strokeStyle = d.lit ? '#7fd6b4' : (d.color || '#ffb25a');
        ctx.lineWidth = d.active ? 2.8 : 2;
        ctx.fillStyle = d.lit ? 'rgba(127, 214, 180, 0.35)' : d.active ? 'rgba(255, 178, 90, 0.28)' : 'rgba(255,255,255,0.06)';
        ctx.beginPath(); ctx.rect(x - sz, y - sz, sz * 2, sz * 2); ctx.fill(); ctx.stroke();
        if (d.active || d.lit) {
          ctx.fillStyle = d.lit ? '#7fd6b4' : '#ffb25a';
          ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.fill();
        }
      } else if (d.kind === 'gate') {
        // Pulsing emerald portal beacon for Sector 0 Gate
        const gr = 8 + pulse * 4;
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(x, y, gr, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#4ade80';
        ctx.beginPath(); ctx.arc(x, y, 5.2, 0, TAU); ctx.fill();
        ctx.fillStyle = '#d9ffe8';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('S0', x, y - gr - 4);
      }
    }

    // Primary active objective (pulsing gold diamond, clamped to rim)
    if (o.target && !o.gateRoute) {
      let [x, y] = to(o.target.x, o.target.z);
      const l = Math.hypot(x, y), lim = R - 11;
      if (l > lim) { x *= lim / l; y *= lim / l; }
      ctx.strokeStyle = 'rgba(255, 178, 90, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(x, y, 9 + pulse * 3.5, 0, TAU); ctx.stroke();
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#ffb25a';
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-6, -6, 12, 12);
      ctx.strokeRect(-6, -6, 12, 12);
      ctx.restore();
    }

    // player arrow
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
    this.renderLegend();
    if (this._ach) { this.el.achTitle.textContent = T(this._ach[0]); this.el.achPerk.textContent = T(this._ach[1]); }
    this._zone = this._temp = null;
    this.promptState = '';
  }
}

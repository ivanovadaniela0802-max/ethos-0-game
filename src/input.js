// Unified input: keyboard + mouse-drag look on desktop; virtual joystick, right-side swipe look and a
// large hold-able action button on touch devices.
export class Input {
  constructor(canvas, { onFirstGesture } = {}) {
    this.keys = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.joy = { x: 0, y: 0, active: false, id: null, ox: 0, oy: 0 };
    this.actionHeld = false;
    this.actionPressed = false; // edge, consumed by game
    this.pressed = new Set(); // key edges
    this.enabled = true;
    this.touchMode = false;
    this._firstGesture = onFirstGesture;

    const gesture = () => {
      if (this._firstGesture) { const f = this._firstGesture; this._firstGesture = null; f(); }
    };
    window.addEventListener('pointerdown', gesture, { capture: true });
    window.addEventListener('touchstart', gesture, { capture: true, passive: true });
    window.addEventListener('keydown', gesture, { capture: true });

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Space') {
        if (!this.actionHeld) this.actionPressed = true;
        this.actionHeld = true;
        if (e.code === 'Space') e.preventDefault();
      }
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyE' || e.code === 'Space') this.actionHeld = this.keys.has('KeyE') || this.keys.has('Space');
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.actionHeld = false; this.joy.active = false; this.joy.x = this.joy.y = 0; });

    // Mouse drag look
    let dragging = false, lx = 0, ly = 0;
    canvas.addEventListener('mousedown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      this.lookDX += e.clientX - lx; this.lookDY += e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
    });
    window.addEventListener('mouseup', () => { dragging = false; });

    // Touch: left half = joystick, right half = look
    this.lookTouch = null;
    const joyBase = document.getElementById('joy-base');
    const joyKnob = document.getElementById('joy-knob');
    this._joyEls = { joyBase, joyKnob };
    canvas.addEventListener('touchstart', (e) => {
      this.touchMode = true;
      for (const t of e.changedTouches) {
        if (t.clientX < window.innerWidth * 0.45 && !this.joy.active) {
          this.joy.active = true; this.joy.id = t.identifier; this.joy.ox = t.clientX; this.joy.oy = t.clientY;
          this.joy.x = this.joy.y = 0;
          if (joyBase) {
            joyBase.style.left = `${t.clientX}px`; joyBase.style.top = `${t.clientY}px`;
            joyBase.classList.add('active');
          }
        } else if (this.lookTouch === null) {
          this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
        }
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) {
          const R = 52;
          let dx = t.clientX - this.joy.ox, dy = t.clientY - this.joy.oy;
          const len = Math.hypot(dx, dy);
          if (len > R) { dx *= R / len; dy *= R / len; }
          this.joy.x = dx / R; this.joy.y = dy / R;
          if (joyKnob) joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        } else if (this.lookTouch && t.identifier === this.lookTouch.id) {
          this.lookDX += (t.clientX - this.lookTouch.x) * 1.35;
          this.lookDY += (t.clientY - this.lookTouch.y) * 1.35;
          this.lookTouch.x = t.clientX; this.lookTouch.y = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) {
          this.joy.active = false; this.joy.x = this.joy.y = 0;
          if (joyBase) joyBase.classList.remove('active');
          if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
        }
        if (this.lookTouch && t.identifier === this.lookTouch.id) this.lookTouch = null;
      }
    };
    canvas.addEventListener('touchend', end);
    canvas.addEventListener('touchcancel', end);

    const act = document.getElementById('btn-action');
    if (act) {
      const down = (e) => { e.preventDefault(); e.stopPropagation(); if (!this.actionHeld) this.actionPressed = true; this.actionHeld = true; act.classList.add('down'); };
      const up = (e) => { e.preventDefault(); this.actionHeld = false; act.classList.remove('down'); };
      act.addEventListener('touchstart', down, { passive: false });
      act.addEventListener('touchend', up, { passive: false });
      act.addEventListener('touchcancel', up, { passive: false });
      act.addEventListener('mousedown', down);
      window.addEventListener('mouseup', () => { if (!this.keys.has('KeyE') && !this.keys.has('Space')) { this.actionHeld = false; act.classList.remove('down'); } });
    }
  }

  /** Movement vector in local space: x = strafe right, y = forward. */
  move() {
    let f = 0, r = 0;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) r += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1;
    if (this.joy.active) { r += this.joy.x; f -= this.joy.y; }
    const len = Math.hypot(f, r);
    if (len > 1) { f /= len; r /= len; }
    return { f, r, mag: Math.min(1, len) };
  }

  sprint() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || (this.joy.active && Math.hypot(this.joy.x, this.joy.y) > 0.97); }

  consumeLook() { const d = { x: this.lookDX, y: this.lookDY }; this.lookDX = this.lookDY = 0; return d; }
  consumeAction() { const p = this.actionPressed; this.actionPressed = false; return p; }
  consumeKey(code) { const p = this.pressed.has(code); this.pressed.delete(code); return p; }
  endFrame() { this.pressed.clear(); }
  reset() { this.keys.clear(); this.actionHeld = false; this.actionPressed = false; this.lookDX = this.lookDY = 0; this.pressed.clear(); }
}

// Touch screens: one finger drags to orbit, two fingers pan and pinch to
// zoom, a tap is a click, a double tap is a double-click, and a long press
// opens the menu, or reaches the tool when it is dragged (box selection).
// Tool handles such as the extrude arrow can be dragged straight away, and
// drawing tools draw with one finger. Pens work like a mouse.
const MOVE = 8; // pixels before a touch counts as a drag
const LONG = 450; // ms for a long press
const DOUBLE = 320; // ms between the taps of a double tap
const STILL = 4; // pixels a resting finger may shake

export class TouchInput {
  constructor(vp) {
    this.vp = vp;
    this.pts = new Map();
    this.mode = null; // 'wait' | 'orbit' | 'two' | 'draw' | 'long' | 'forward' | 'done'
    this.lastTap = null;
  }

  down(e) {
    const vp = this.vp;
    vp.canvas.setPointerCapture?.(e.pointerId);
    const p = vp.local(e);
    this.pts.set(e.pointerId, { x: p.x, y: p.y, sx: p.x, sy: p.y });
    if (this.mode === 'forward' || this.mode === 'done') return;
    clearTimeout(this.pressTimer);
    if (this.pts.size === 1) {
      this.mode = 'wait';
      this.start = { id: e.pointerId, e };
      this.onHandle = !!vp.pick(p.x, p.y, ['handle']);
      // (The arrow of a face appears where it was tapped. The second tap of a
      // double tap must not take hold of it.)
      if (this.onHandle && !this.isSecond(e, p)) return this.forwardStart(e);
      this.pressTimer = setTimeout(() => {
        if (this.mode !== 'wait') return;
        this.mode = 'long';
        navigator.vibrate?.(8);
      }, LONG);
    } else if (this.pts.size === 2) {
      if (this.mode === 'draw') this.drawer.cancel(this.began);
      this.mode = 'two';
      this.two = this.pair();
      this.twoStart = this.two;
      this.zoomAt = vp.raycastAny(this.two.mx, this.two.my) || vp.pointOnTargetPlane(this.two.mx, this.two.my);
    }
  }

  move(e) {
    const vp = this.vp;
    const pt = this.pts.get(e.pointerId);
    if (!pt) return;
    const p = vp.local(e);
    const dx = p.x - pt.x;
    const dy = p.y - pt.y;
    pt.x = p.x;
    pt.y = p.y;
    if (this.mode === 'long' && Math.hypot(p.x - pt.sx, p.y - pt.sy) > STILL) this.forwardStart(this.start.e);
    if (this.mode === 'forward' || this.mode === 'draw') {
      if (e.pointerId === this.start.id) {
        vp.pointer = p;
        vp.emit('pointermove', vp.event(e));
      }
      return;
    }
    if (this.mode === 'wait') {
      if (Math.hypot(p.x - pt.sx, p.y - pt.sy) <= MOVE) return;
      clearTimeout(this.pressTimer);
      if (this.onHandle) {
        this.forwardStart(this.start.e);
        return this.move(e);
      }
      this.drawer = vp.drawer?.() || null;
      if (this.drawer) return this.drawStart(e);
      this.mode = 'orbit';
      this.pivot = vp.raycastAny(pt.sx, pt.sy);
    }
    if (this.mode === 'orbit') {
      vp.rig.orbit(dx, dy, this.pivot);
      vp.requestRender();
      vp.emit('nav', 'orbit');
    } else if (this.mode === 'two' && this.pts.size >= 2) {
      const now = this.pair();
      const was = this.two;
      vp.rig.pan(now.mx - was.mx, now.my - was.my, vp.height);
      if (now.d > 1 && was.d > 1) vp.rig.zoom(was.d / now.d, this.zoomAt);
      this.two = now;
      vp.requestRender();
      // (Each finger reports on its own, so one step can't tell a move from a
      // pinch: compare with where they started.)
      const from = this.twoStart;
      const pinched = Math.abs(now.d - from.d);
      const moved = Math.hypot(now.mx - from.mx, now.my - from.my);
      if (Math.max(pinched, moved) > 12) vp.emit('nav', pinched > moved ? 'zoom' : 'pan');
    }
  }

  up(e, cancelled = false) {
    const vp = this.vp;
    const pt = this.pts.get(e.pointerId);
    if (!pt) return;
    this.pts.delete(e.pointerId);
    vp.canvas.releasePointerCapture?.(e.pointerId);
    clearTimeout(this.pressTimer);
    if (this.mode === 'forward') {
      if (e.pointerId === this.start.id) {
        vp.emit('pointerup', vp.event(e));
        vp.emit('grab', false);
        this.mode = this.pts.size ? 'done' : null;
        // An arrow that was only touched: maybe the first of two taps.
        const p = vp.local(e);
        if (Math.hypot(p.x - pt.sx, p.y - pt.sy) <= MOVE) this.lastTap = { t: e.timeStamp, x: p.x, y: p.y };
      }
      return;
    }
    if (this.mode === 'draw') {
      if (e.pointerId === this.start.id) {
        if (cancelled) this.drawer.cancel(this.began);
        else this.press(e, e);
        this.mode = this.pts.size ? 'done' : null;
      }
      return;
    }
    if (this.mode === 'long' && !cancelled) vp.emit('contextmenu', vp.event(e));
    if (this.mode === 'wait' && !this.pts.size && !cancelled) this.tap(e);
    if (!this.pts.size) this.mode = null;
    else if (this.mode === 'two') this.mode = 'done';
  }

  // A short touch: a click for the tool, or the second tap of a double tap.
  tap(e) {
    const vp = this.vp;
    const p = vp.local(e);
    vp.pointer = p;
    if (this.isSecond(e, p)) {
      this.lastTap = null;
      vp.emit('doubletap', vp.event(e));
      return;
    }
    this.lastTap = { t: e.timeStamp, x: p.x, y: p.y };
    this.press(this.start.e, e);
  }

  // Close to the last tap, in time and place.
  isSecond(e, p) {
    const last = this.lastTap;
    return !!last && e.timeStamp - last.t < DOUBLE && Math.hypot(p.x - last.x, p.y - last.y) < 24;
  }

  // A click for the tool.
  press(down, up) {
    const vp = this.vp;
    vp.emit('pointermove', vp.event(down));
    vp.emit('pointerdown', vp.event(down));
    vp.emit('pointerup', vp.event(up));
  }

  // Draw from where the finger went down to where it lets go. A shape that is
  // already begun goes on from its last point.
  drawStart(e) {
    this.mode = 'draw';
    this.began = this.drawer.begin;
    if (this.began) this.press(this.start.e, this.start.e);
    this.vp.emit('pointermove', this.vp.event(e));
  }

  // From now on the touch acts like the left mouse button.
  forwardStart(e) {
    const vp = this.vp;
    clearTimeout(this.pressTimer);
    this.mode = 'forward';
    vp.emit('grab', true);
    navigator.vibrate?.(8);
    vp.pointer = vp.local(e);
    vp.emit('pointermove', vp.event(e));
    vp.emit('pointerdown', vp.event(e));
  }

  pair() {
    const [a, b] = [...this.pts.values()];
    return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  }
}

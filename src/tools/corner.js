// Round corner tool: click corners of a sketch to round them, or to cut
// them off straight.
import { Tool } from './base.js';
import { corners, cornerAt, roundCorners } from '../core/corner.js';
import { sampleEntity, samePoint } from '../core/geom2d.js';
import { entityPoints } from '../core/solver.js';
import { planeFrame, to3D } from '../core/plane.js';
import { toast } from '../ui/overlays.js';
import { t, tn } from '../core/i18n.js';

// The corners selected items mean: selected points, the corner between
// selected lines, or every corner of a selected sketch.
export function cornersIn(doc, list) {
  const out = [];
  const picked = new Set(list.filter((it) => it.kind === 'curve').map((it) => `${it.sketchId}/${it.entityId}`));
  for (const id of new Set(list.map((it) => it.sketchId))) {
    const sk = id && doc.sketch(id);
    if (!sk) continue;
    const whole = list.some((it) => it.kind === 'sketch' && it.sketchId === id);
    const points = list.filter((it) => it.kind === 'spoint' && it.sketchId === id).map((it) => it.point);
    if (!whole && !points.length && picked.size < 2) continue;
    for (const p of corners(sk.entities)) {
      if (whole || points.some((q) => samePoint(q, p)) || cornerAt(sk.entities, p).every((s) => picked.has(`${id}/${s.en.id}`))) out.push({ sketchId: id, p });
    }
  }
  return out;
}

export class CornerTool extends Tool {
  get pickKinds() {
    return ['spoint', 'curve'];
  }

  activate() {
    const s = this.app.settings.corner || {};
    this.kind = s.kind === 'cut' ? 'cut' : 'round';
    this.size = s.size > 0 ? s.size : 3;
    this.chosen = cornersIn(this.app.doc, this.app.selection.list); // [{ sketchId, p }]
    this.hover = null;
    this.app.selection.clear();
    this.render();
    this.update();
    this.setHint('Click the corners to change · <kbd>Enter</kbd> when you are done');
  }

  deactivate() {
    this.app.vp.overlay.clear('tool');
  }

  render() {
    this.app.panel.show({
      title: 'Round corner',
      icon: 'corner',
      hint: 'Click corners where two lines meet.',
      fields: [
        { type: 'slot', key: 'corners', label: 'Corners', count: this.chosen.length, summary: tn(this.chosen.length, '1 corner', '{n} corners'), active: true, placeholder: 'Click corners', onClear: () => this.choose([]) },
        {
          type: 'choice',
          key: 'kind',
          label: 'Shape',
          value: this.kind,
          options: [
            { value: 'round', label: 'Round' },
            { value: 'cut', label: 'Cut off' },
          ],
        },
        { type: 'length', key: 'size', label: this.kind === 'cut' ? 'Distance' : 'Radius', value: this.size, min: 0 },
        ...(this.chosen.length ? [{ type: 'button', label: 'All corners of this sketch', action: () => this.all() }] : []),
      ],
      error: this.error,
      onChange: (k, v) => {
        this[k] = v;
        this.app.settings.corner = { kind: this.kind, size: this.size };
        this.app.saveSettings();
        if (k === 'kind') this.render();
        this.update();
      },
      onOk: () => this.apply(),
      onCancel: () => this.done(),
      okEnabled: () => this.chosen.length > 0 && !this.error,
    });
  }

  choose(list) {
    this.chosen = list;
    this.error = null;
    this.render();
    this.update();
  }

  all() {
    const id = this.chosen.at(-1)?.sketchId;
    const sk = this.app.doc.sketch(id);
    if (sk) this.choose([...this.chosen.filter((c) => c.sketchId !== id), ...corners(sk.entities).map((p) => ({ sketchId: id, p }))]);
  }

  // The corner under the pointer. `near` in pixels.
  cornerUnder(e, near = 14) {
    let best = null;
    for (const sk of this.app.doc.sketches) {
      if (sk.visible === false) continue;
      const f = planeFrame(sk.plane);
      const seen = [];
      for (const en of sk.entities) {
        if (en.type !== 'line') continue;
        for (const { at: p } of entityPoints(en)) {
          const s = this.app.vp.worldToScreen(to3D(f, p));
          const d = s ? Math.hypot(s[0] - e.x, s[1] - e.y) : Infinity;
          if (d >= (best ? best.d : near) || seen.some((q) => samePoint(q, p))) continue;
          seen.push(p);
          if (cornerAt(sk.entities, p)) best = { sketchId: sk.id, p, d };
        }
      }
    }
    return best;
  }

  // What each sketch would look like.
  results(newId) {
    const out = [];
    for (const id of new Set(this.chosen.map((c) => c.sketchId))) {
      const sk = this.app.doc.sketch(id);
      if (!sk) continue;
      const points = this.chosen.filter((c) => c.sketchId === id).map((c) => c.p);
      out.push({ sk, ...roundCorners(sk.entities, sk.constraints, points, this.size, { cut: this.kind === 'cut', newId }) });
    }
    return out;
  }

  update() {
    const ov = this.app.vp.overlay;
    const th = this.app.vp.theme;
    ov.clear('tool-corner');
    let error = null;
    const lines = [];
    try {
      let n = 0;
      for (const { sk, entities } of this.results(() => `new${++n}`)) {
        const had = new Set(sk.entities.map((en) => en.id));
        const f = planeFrame(sk.plane);
        for (const en of entities) if (!had.has(en.id) && en.type !== 'point') lines.push(sampleEntity(en, 64).map((p) => to3D(f, p)));
      }
    } catch (err) {
      error = err.message;
    }
    if (lines.length) ov.lines('tool-corner-new', lines, { color: th.select, width: 3, depthTest: false });
    const world = (c) => {
      const sk = this.app.doc.sketch(c.sketchId);
      return sk && to3D(planeFrame(sk.plane), c.p);
    };
    ov.dots('tool-corner-chosen', this.chosen.map(world).filter(Boolean), { color: th.select, size: 9 });
    if (this.hover) ov.dots('tool-corner-hover', [world(this.hover)].filter(Boolean), { color: th.hover, size: 12 });
    if (error !== this.error) {
      this.error = error;
      this.app.panel.update({ error });
    }
    this.app.panel.refreshOk();
  }

  onPointerMove(e) {
    const c = this.cornerUnder(e);
    const same = c && this.hover ? c.sketchId === this.hover.sketchId && samePoint(c.p, this.hover.p) : c === this.hover;
    if (same) return;
    this.hover = c;
    this.app.vp.canvas.style.cursor = c ? 'pointer' : '';
    this.update();
  }

  onPointerDown(e) {
    const c = this.cornerUnder(e);
    if (!c) {
      if (e.pick(this.pickKinds)) toast('Pick a corner where two lines meet', { type: 'error' });
      return;
    }
    const rest = this.chosen.filter((x) => !(x.sketchId === c.sketchId && samePoint(x.p, c.p)));
    this.choose(rest.length < this.chosen.length ? rest : [...rest, { sketchId: c.sketchId, p: c.p }]);
  }

  apply() {
    if (!this.chosen.length) return toast('Click the corners first', { type: 'error' });
    try {
      this.app.doc.apply(this.kind === 'cut' ? 'Cut corner' : 'Round corner', (d) => {
        for (const { sk, entities, constraints } of this.results(() => d.nextId('entity'))) d.updateSketch(sk.id, { entities, constraints: d.withConstraintIds(constraints) });
      });
    } catch (err) {
      return toast(t(err.message), { type: 'error' });
    }
    this.done();
  }

  onKeyDown(e) {
    if (e.key === 'Escape') {
      this.done();
      return true;
    }
    if (e.key === 'Enter') {
      this.apply();
      return true;
    }
    return false;
  }
}

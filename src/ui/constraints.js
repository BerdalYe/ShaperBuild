// Constraint icons and dimension labels drawn over sketches, editing of
// dimension values, and the list of constraints that fit a selection.
import { icon } from './icons.js';
import { CONSTRAINT_INFO, pointOf, refsAt } from '../core/solver.js';
import { planeFrame, to3D } from '../core/plane.js';
import { formatLength, trimNumber, parseLength, parseAngle, parseProblem } from '../core/units.js';
import { linkedText } from '../core/variables.js';
import { arcMidpoint } from '../core/geom2d.js';
import { toast } from './overlays.js';
import { t, localNumber } from '../core/i18n.js';
import { numberKeyboard } from './layout.js';

const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// Endpoint pairs that make two lines (or two circles' centres) mirror
// images across `axis`; picks the pairing that is closest already.
function symmetricPairs(a, b, axis) {
  const mirror = (p) => {
    const d = [axis.b[0] - axis.a[0], axis.b[1] - axis.a[1]];
    const l2 = d[0] * d[0] + d[1] * d[1] || 1;
    const t = ((p[0] - axis.a[0]) * d[0] + (p[1] - axis.a[1]) * d[1]) / l2;
    const f = [axis.a[0] + d[0] * t, axis.a[1] + d[1] * t];
    return [2 * f[0] - p[0], 2 * f[1] - p[1]];
  };
  const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const S = (pa, pb) => ({ type: 'symmetric', p: pa, p2: pb, e: axis.id });
  if (a.type === 'line' && b.type === 'line') {
    const straight = gap(mirror(a.a), b.a) + gap(mirror(a.b), b.b);
    const crossed = gap(mirror(a.a), b.b) + gap(mirror(a.b), b.a);
    return straight <= crossed
      ? [S({ e: a.id, p: 'a' }, { e: b.id, p: 'a' }), S({ e: a.id, p: 'b' }, { e: b.id, p: 'b' })]
      : [S({ e: a.id, p: 'a' }, { e: b.id, p: 'b' }), S({ e: a.id, p: 'b' }, { e: b.id, p: 'a' })];
  }
  const round = (e) => e.type === 'circle' || e.type === 'arc';
  if (round(a) && round(b)) return [S({ e: a.id, p: 'c' }, { e: b.id, p: 'c' }), { type: 'equal', e: a.id, e2: b.id }];
  return null;
}

export class ConstraintLayer {
  constructor(app) {
    this.app = app;
    this.keys = new Set();
    this.editing = null;
  }

  get overlay() {
    return this.app.vp.overlay;
  }

  // Sketches whose constraint glyphs should show (dimensions always show).
  activeSketches() {
    const app = this.app;
    const ids = new Set();
    for (const it of app.selection.list) if (it.sketchId) ids.add(it.sketchId);
    if (app.selection.hover?.sketchId) ids.add(app.selection.hover.sketchId);
    const t = app.tools.active;
    if (t?.sketchId) ids.add(t.sketchId);
    if (app.settings.showConstraints) for (const s of app.doc.sketches) ids.add(s.id);
    return ids;
  }

  update() {
    const app = this.app;
    const seen = new Set();
    const active = this.activeSketches();
    const selected = new Set(app.selection.list.filter((it) => it.kind === 'constraint').map((it) => `${it.sketchId}:${it.cid}`));
    // A sketch being dragged shows its sizes as they change.
    const pv = this.preview;
    const sketches = pv ? app.doc.sketches.map((s) => (s.id === pv.sketchId ? { ...s, entities: pv.entities, constraints: pv.constraints } : s)) : app.doc.sketches;
    if (!app.visual) {
      for (const sk of sketches) {
        if (sk.visible === false || !sk.constraints?.length) continue;
        const f = planeFrame(sk.plane);
        const stack = new Map();
        for (const c of sk.constraints) {
          const info = CONSTRAINT_INFO[c.type];
          if (!info) continue;
          if (!info.dimension && !active.has(sk.id)) continue;
          const place = this.placement(sk, c);
          if (!place) continue;
          // Stack glyphs that share an anchor.
          const sk2 = place.key || '';
          const n = stack.get(sk2) || 0;
          stack.set(sk2, n + 1);
          const key = `cons-${sk.id}-${c.id}`;
          seen.add(key);
          const sel = selected.has(`${sk.id}:${c.id}`);
          const text = info.dimension ? this.dimText(c) : icon(info.icon);
          this.overlay.label(key, to3D(f, place.at), text, {
            className: `${info.dimension ? 'dim-label' : 'cons-glyph'}${sel ? ' selected' : ''}${active.has(sk.id) ? '' : ' faint'}`,
            offset: [place.offset[0] + (info.dimension ? 0 : n * 17), place.offset[1]],
            interactive: true,
            html: !info.dimension,
            title: `${t(info.label)} — ${t(info.dimension ? 'click to edit' : 'click to select, Delete to remove')}`,
            onClick: (e) => this.onLabelClick(sk.id, c, e),
          });
        }
      }
    }
    for (const key of this.keys) if (!seen.has(key) && key !== this.editing?.key) this.overlay.removeLabel(key);
    this.keys = seen;
  }

  // Dimensions linked to a variable start with ƒ.
  dimText(c) {
    const u = this.app.units;
    const f = c.expr ? 'ƒ ' : '';
    switch (c.type) {
      case 'radius':
        return `${f}R ${formatLength(c.value, u)}`;
      case 'diameter':
        return `${f}⌀ ${formatLength(c.value, u)}`;
      case 'angle':
        return `${f}${localNumber(trimNumber(Math.abs(c.value), 2))}°`;
      default:
        return `${f}${formatLength(c.value, u)}`;
    }
  }

  // Where a constraint label sits (plane coordinates + pixel offset).
  placement(sk, c) {
    const ents = sk.entities;
    const ent = (id) => ents.find((e) => e.id === id);
    const mid = (en) => {
      if (!en) return null;
      if (en.type === 'line') return lerp2(en.a, en.b, 0.5);
      if (en.type === 'circle') return [en.c[0], en.c[1] + en.r];
      if (en.type === 'arc') return arcMidpoint(en);
      return null;
    };
    switch (c.type) {
      case 'length': {
        const en = ent(c.e);
        return en ? { at: mid(en), offset: [0, -16] } : null;
      }
      case 'radius':
      case 'diameter': {
        const en = ent(c.e);
        if (!en) return null;
        const a = Math.PI / 4;
        return { at: [en.c[0] + en.r * Math.cos(a), en.c[1] + en.r * Math.sin(a)], offset: [18, -12] };
      }
      case 'angle': {
        const a = ent(c.e);
        const b = ent(c.e2);
        return a && b ? { at: lerp2(mid(a), mid(b), 0.5), offset: [0, 0] } : null;
      }
      case 'distance': {
        const p = pointOf(ents, c.p);
        const q = pointOf(ents, c.p2);
        return p && q ? { at: lerp2(p, q, 0.5), offset: [0, -14] } : null;
      }
      case 'fix':
      case 'coincident':
      case 'midpoint':
      case 'onCurve': {
        const p = pointOf(ents, c.p);
        return p ? { at: p, offset: [12, 12], key: `${p[0]},${p[1]}` } : null;
      }
      default: {
        const en = ent(c.e);
        const m = mid(en);
        return m ? { at: m, offset: [10, 14], key: c.e } : null;
      }
    }
  }

  onLabelClick(sketchId, c, e) {
    if (CONSTRAINT_INFO[c.type].dimension) return this.edit(sketchId, c.id);
    const item = { kind: 'constraint', sketchId, cid: c.id };
    if (e.shiftKey || e.ctrlKey || e.metaKey) this.app.selection.toggle(item);
    else this.app.selection.set([item]);
  }

  // Inline editor for a dimension's value.
  edit(sketchId, cid) {
    const sk = this.app.doc.sketch(sketchId);
    const c = sk?.constraints?.find((x) => x.id === cid);
    if (!c) return;
    const key = `cons-${sketchId}-${cid}`;
    this.update();
    const label = this.overlay.labels.get(key);
    if (!label) return;
    const el = label.el;
    const isAngle = c.type === 'angle';
    const shown = isAngle ? Math.abs(c.value) : c.value;
    const input = document.createElement('input');
    input.className = 'num-input dim-edit';
    for (const [k, v] of Object.entries(numberKeyboard(this.app))) input.setAttribute(k, v);
    input.value = c.expr || (isAngle ? localNumber(trimNumber(shown, 3)) : formatLength(shown, this.app.units, { suffix: false, decimals: 4 }));
    el.textContent = '';
    el.append(input);
    el.classList.add('editing');
    this.editing = { key, sketchId, cid };
    input.focus();
    input.select();
    const finish = (save) => {
      if (!this.editing || this.editing.key !== key) return;
      this.editing = null;
      el.classList.remove('editing');
      if (save) {
        let v = isAngle ? parseAngle(input.value) : parseLength(input.value, this.app.units);
        if (isAngle && Number.isFinite(v)) v = Math.sign(c.value || 1) * Math.abs(v);
        const linked = linkedText(input.value, this.app.variables);
        if (!Number.isFinite(v)) toast(t(parseProblem(input.value, isAngle ? 'angle' : 'length', this.app.units) || 'Not a valid number'), { type: 'error' });
        else if (Math.abs(v - c.value) > 1e-12 || (c.expr || null) !== linked) this.app.cmd.setConstraintValue(sketchId, cid, v, linked);
      }
      this.overlay.removeLabel(key);
      this.update();
    };
    input.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') finish(true);
      if (ev.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  // Constraints that can be added for the current selection:
  // [{ label, icon, constraint, sketchId }]
  // Keyboard shortcut for a constraint ('hv' picks horizontal or vertical,
  // whichever is closer).
  shortcut(type) {
    const opts = this.options();
    let o = opts.find((x) => x.constraint.type === type);
    if (type === 'hv') {
      const h = opts.find((x) => x.constraint.type === 'horizontal');
      const v = opts.find((x) => x.constraint.type === 'vertical');
      o = h || v;
      if (h && v) {
        const sk = this.app.doc.sketch(h.sketchId);
        const en = sk?.entities.find((e) => e.id === h.constraint.e);
        if (en?.type === 'line' && Math.abs(en.b[1] - en.a[1]) > Math.abs(en.b[0] - en.a[0])) o = v;
      }
    }
    if (type === 'fix' && !o) o = opts.find((x) => x.label === 'Unlock');
    if (type === 'symmetric') o = opts.find((x) => x.constraint?.type === 'symmetric');
    if (!o) {
      toast(t('{what} does not fit what is selected', { what: t(type === 'hv' ? 'Horizontal / vertical' : CONSTRAINT_INFO[type]?.label || type) }), { ms: 1600 });
      return false;
    }
    return this.apply(o);
  }

  options() {
    const app = this.app;
    const list = app.selection.list;
    if (!list.length) return [];
    const sketchIds = new Set(list.map((it) => it.sketchId));
    if (sketchIds.size !== 1 || list.some((it) => it.kind !== 'curve' && it.kind !== 'spoint')) return [];
    const sketchId = [...sketchIds][0];
    const sk = app.doc.sketch(sketchId);
    if (!sk) return [];
    const ents = list.filter((it) => it.kind === 'curve').map((it) => sk.entities.find((e) => e.id === it.entityId)).filter(Boolean);
    const pts = list.filter((it) => it.kind === 'spoint').map((it) => refsAt(sk.entities, it.point)[0]).filter(Boolean);
    const lines = ents.filter((e) => e.type === 'line');
    const rounds = ents.filter((e) => e.type === 'circle' || e.type === 'arc');
    const out = [];
    const add = (type, extra) => out.push({ label: CONSTRAINT_INFO[type].label, icon: CONSTRAINT_INFO[type].icon || 'consDistance', constraint: { type, ...extra }, sketchId });
    if (ents.length === 1 && !pts.length) {
      const e = ents[0];
      if (e.type === 'line') {
        add('horizontal', { e: e.id });
        add('vertical', { e: e.id });
        add('length', { e: e.id });
      }
      if (e.type === 'circle') add('diameter', { e: e.id });
      if (e.type === 'arc') add('radius', { e: e.id });
    }
    if (lines.length === 2 && ents.length === 2) {
      const [a, b] = lines;
      add('parallel', { e: a.id, e2: b.id });
      add('perpendicular', { e: a.id, e2: b.id });
      add('equal', { e: a.id, e2: b.id });
      add('angle', { e: a.id, e2: b.id });
    }
    if (lines.length === 1 && rounds.length === 1 && ents.length === 2) add('tangent', { e: lines[0].id, e2: rounds[0].id });
    if (rounds.length === 2 && ents.length === 2) {
      add('concentric', { e: rounds[0].id, e2: rounds[1].id });
      add('equal', { e: rounds[0].id, e2: rounds[1].id });
      add('tangent', { e: rounds[0].id, e2: rounds[1].id });
    }
    if (pts.length === 1 && ents.length === 1) {
      if (lines.length === 1) add('midpoint', { p: pts[0], e: lines[0].id });
      if (lines.length || rounds.length) add('onCurve', { p: pts[0], e: ents[0].id });
    }
    if (pts.length === 2 && !ents.length) {
      add('coincident', { p: pts[0], p2: pts[1] });
      add('distance', { p: pts[0], p2: pts[1] });
    }
    if (pts.length === 1 && !ents.length) add('fix', { p: pts[0] });
    // Symmetric: two points and a line, or two lines / two circles and the
    // line selected last as the mirror line.
    if (pts.length === 2 && lines.length === 1 && ents.length === 1) add('symmetric', { p: pts[0], p2: pts[1], e: lines[0].id });
    const axisLine = [...list].reverse().find((it) => it.kind === 'curve' && lines.some((l) => l.id === it.entityId));
    const axis = axisLine && lines.find((l) => l.id === axisLine.entityId);
    if (axis && ents.length === 3 && !pts.length) {
      const pair = ents.filter((e) => e !== axis);
      const sym = symmetricPairs(pair[0], pair[1], axis);
      if (sym) out.push({ label: 'Symmetric', icon: CONSTRAINT_INFO.symmetric.icon, constraint: sym[0], constraints: sym, sketchId });
    }
    const at = pts.length === 1 && !ents.length ? pts[0] : null;
    const sameRef = (a, b) => a && b && a.e === b.e && a.p === b.p;
    if (at) {
      // Unlock a locked point; disconnect the constraints that join curves there.
      const fixed = (sk.constraints || []).find((c) => c.type === 'fix' && sameRef(c.p, at));
      if (fixed) out.push({ label: 'Unlock', icon: 'unlock', remove: [fixed.id], sketchId });
      const where = pointOf(sk.entities, at);
      const here = where ? refsAt(sk.entities, where) : [];
      const joins = (sk.constraints || []).filter((c) => ['coincident', 'midpoint', 'onCurve'].includes(c.type) && here.some((r) => sameRef(r, c.p) || sameRef(r, c.p2)));
      if (here.length > 1 || joins.length) out.push({ label: 'Disconnect', icon: 'consDisconnect', remove: joins.map((c) => c.id), disconnect: true, sketchId });
    }
    // Do not offer a constraint that already exists.
    const same = (c, d) => c.type === d.type && c.e === d.e && c.e2 === d.e2 && JSON.stringify(c.p) === JSON.stringify(d.p) && JSON.stringify(c.p2) === JSON.stringify(d.p2);
    return out.filter((o) => !o.constraint || !(sk.constraints || []).some((c) => same(c, o.constraint)));
  }

  // Use an option from options(): add its constraints or remove some.
  apply(o) {
    const app = this.app;
    if (o.remove) {
      if (o.remove.length) app.cmd.removeConstraintIds(o.sketchId, o.remove, o.label);
      if (o.disconnect) toast('Hold Alt and drag the point to pull one curve away from the others', { ms: 3500 });
      return true;
    }
    return app.cmd.addConstraint(o.sketchId, o.constraints || o.constraint);
  }
}

// Hole tool: click flat faces to drill holes, with sizes for metric screws
// and room for the screw head. All holes on one face are one step in the
// history; clicking another face starts the next step.
import { OpTool } from './optool.js';
import { makePlane, planeFrame, samePlane, rayPlane, to2D, to3D } from '../core/plane.js';
import { SCREWS, screwName, screwHole } from '../core/screws.js';
import { toast } from '../ui/overlays.js';

const DEFAULTS = { kind: 'simple', screw: 'custom', fit: 'pass', diameter: 5, through: true, depth: 10, headDiameter: 9, headDepth: 5, coneDiameter: 10, angle: 90 };

export class HoleTool extends OpTool {
  get label() {
    return 'Hole';
  }

  inputs() {
    return [];
  }

  activate(opts) {
    this.holes = []; // points on the face, in its own coordinates
    this.at = null; // { bodyId, index, plane, frame } the face being drilled
    this.current = -1; // the hole whose position is shown in the panel
    super.activate(opts);
  }

  init() {
    this.values = { ...DEFAULTS, ...this.app.settings.hole, ...this.values };
    // A selected flat face gets a hole in its middle.
    const sel = this.app.selection.list;
    const at = sel.length === 1 && sel[0].kind === 'face' ? this.faceAt(sel[0]) : null;
    if (at) this.add(at, [0, 0]);
    this.app.selection.clear();
  }

  get pickKinds() {
    return ['face', 'body'];
  }

  params() {
    const v = { ...DEFAULTS, ...this.app.settings.hole, ...this.values };
    const custom = v.screw === 'custom';
    const fields = [
      {
        type: 'choice',
        key: 'kind',
        value: v.kind,
        options: [
          { value: 'simple', label: 'Plain', title: 'The same width all the way down' },
          { value: 'counterbore', label: 'Counterbore', title: 'A wider step on top, so a screw with a cylinder head sits flush' },
          { value: 'countersink', label: 'Countersink', title: 'A cone on top, so a flat-head screw sits flush' },
        ],
      },
      { type: 'select', key: 'screw', label: 'Screw', value: v.screw, options: [{ value: 'custom', label: 'Own size' }, ...Object.keys(SCREWS).map((k) => ({ value: k, label: screwName(k) }))] },
    ];
    if (!custom) {
      const fits = [
        { value: 'pass', label: 'Slides through it' },
        { value: 'bite', label: 'Screws into it' },
      ];
      if (SCREWS[v.screw].insert) fits.push({ value: 'insert', label: 'Goes in a heat-set insert' });
      fields.push({ type: 'select', key: 'fit', label: 'The screw', value: v.fit, options: fits });
    }
    fields.push({ type: 'length', key: 'diameter', label: 'Diameter', value: v.diameter, min: 0 });
    if (v.kind === 'counterbore') fields.push({ type: 'length', key: 'headDiameter', label: 'Head diameter', value: v.headDiameter, min: 0 }, { type: 'length', key: 'headDepth', label: 'Head depth', value: v.headDepth, min: 0 });
    if (v.kind === 'countersink') fields.push({ type: 'length', key: 'coneDiameter', label: 'Head diameter', value: v.coneDiameter, min: 0 }, { type: 'angle', key: 'angle', label: 'Cone angle', value: v.angle });
    fields.push({ type: 'toggle', key: 'through', label: 'All the way through', value: v.through });
    if (!v.through) fields.push({ type: 'length', key: 'depth', label: 'Depth', value: v.depth, min: 0 });
    const p = this.holes[this.current];
    if (p) fields.push({ type: 'length', key: 'px', label: 'X from middle', value: p[0] }, { type: 'length', key: 'py', label: 'Y from middle', value: p[1] });
    return fields;
  }

  hint() {
    const v = this.values;
    if (v.screw !== 'custom' && v.fit === 'insert') return 'Sizes of heat-set inserts differ between makers, so check yours.';
    return this.holes.length ? 'Click to add more holes. Drag a hole to move it, click it to remove it.' : 'Click a flat face where the hole should be.';
  }

  onParam(k, v) {
    const val = this.values;
    if (k === 'px' || k === 'py') {
      const p = this.holes[this.current];
      if (p) p[k === 'px' ? 0 : 1] = v;
      delete val.px;
      delete val.py;
      return;
    }
    if (k === 'screw' || k === 'fit') {
      if (val.screw !== 'custom' && val.fit === 'insert' && !SCREWS[val.screw].insert) val.fit = 'pass';
      const size = screwHole(val.screw, val.fit);
      if (size) Object.assign(val, size);
    } else if ((k === 'diameter' || k === 'headDiameter' || k === 'headDepth' || k === 'coneDiameter') && val.screw !== 'custom') {
      val.screw = 'custom';
      this.app.panel.setValue('screw', 'custom');
      this.app.panel.hideField('fit');
    }
    const { kind, screw, fit, diameter, through, depth, headDiameter, headDepth, coneDiameter, angle } = val;
    this.app.settings.hole = { kind, screw, fit, diameter, through, depth, headDiameter, headDepth, coneDiameter, angle };
    this.app.saveSettings();
    // Fields come and go with the choices.
    if (k === 'kind' || k === 'screw' || k === 'fit' || k === 'through') this.app.panel.update({ hint: this.hint(), fields: this.params() });
  }

  ready() {
    return !!this.at && this.holes.length > 0;
  }

  stateKey() {
    return JSON.stringify([this.at?.bodyId, this.app.doc.body(this.at?.bodyId)?.shapeId, this.at?.plane, this.holes, this.values]);
  }

  // ---- placing -------------------------------------------------------------

  // The flat face an item means: its plane has the normal pointing out.
  faceAt(hit) {
    if (hit?.kind === 'face') {
      const info = this.app.faceInfo(hit.bodyId, hit.index);
      if (info?.type !== 'plane') return null;
      const plane = makePlane(this.middle(hit, info), info.normal, info.xDir);
      return { bodyId: hit.bodyId, index: hit.index, plane, frame: planeFrame(plane) };
    }
    // A mesh has no faces to pick: the triangle under the pointer.
    if (hit?.kind === 'body' && hit.normal) {
      const plane = makePlane(hit.point, hit.normal);
      return { bodyId: hit.bodyId, index: null, plane, frame: planeFrame(plane) };
    }
    return null;
  }

  // The middle of a face's outline. (Its centre of mass moves away from
  // the holes that are already in it.)
  middle(hit, info) {
    const m = this.app.bodyMesh(hit.bodyId);
    const f = planeFrame(makePlane(info.center, info.normal, info.xDir));
    const lo = [Infinity, Infinity];
    const hi = [-Infinity, -Infinity];
    for (const [first, count] of this.app.vp.bodyViews.get(hit.bodyId)?.faceVerts[hit.index] || []) {
      for (let i = first; i < first + count; i++) {
        const p = to2D(f, m.positions.subarray(i * 3, i * 3 + 3));
        for (const k of [0, 1]) {
          lo[k] = Math.min(lo[k], p[k]);
          hi[k] = Math.max(hi[k], p[k]);
        }
      }
    }
    const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    const size = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
    if (!Number.isFinite(size) || Math.hypot(...mid) < size * 1e-3) return info.center;
    return to3D(f, mid.map((v) => +v.toFixed(4)));
  }

  sameFace(a, b) {
    return a && b && a.bodyId === b.bodyId && samePlane(a.plane, b.plane);
  }

  // Where the pointer is on a face, snapped.
  spot(at, e) {
    const P = rayPlane(e.ray.origin, e.ray.dir, at.plane);
    if (!P) return null;
    return this.app.snapPoint(at.plane, to2D(at.frame, P), e, { extra: [{ p: [0, 0], kind: 'center' }] });
  }

  // Number of the placed hole under the pointer, or -1.
  holeUnder(e) {
    if (!this.at) return -1;
    let best = -1;
    let near = 14;
    this.holes.forEach((p, i) => {
      const s = this.app.vp.worldToScreen(to3D(this.at.frame, p));
      const d = s ? Math.hypot(s[0] - e.x, s[1] - e.y) : Infinity;
      if (d < near) {
        near = d;
        best = i;
      }
    });
    return best;
  }

  add(at, p) {
    this.at ||= at;
    this.holes.push([p[0], p[1]]);
    this.current = this.holes.length - 1;
  }

  changed() {
    this.app.vp.overlay.clear('tool-ghost');
    if (!this.holes.length) this.at = null;
    this.render();
    this.schedule();
  }

  onPointerMove(e) {
    if (this.drag) {
      const d = this.drag;
      if (!d.moved && Math.hypot(e.x - d.x, e.y - d.y) < 4) return;
      d.moved = true;
      const s = this.spot(this.at, e);
      if (!s) return;
      this.holes[d.i] = [s.p[0], s.p[1]];
      if (d.i === this.current) {
        this.app.panel.setValue('px', s.p[0]);
        this.app.panel.setValue('py', s.p[1]);
      }
      this.ghost(this.at, s);
      this.schedule();
      return;
    }
    const ov = this.app.vp.overlay;
    const over = this.holeUnder(e);
    this.app.vp.canvas.style.cursor = over >= 0 ? 'grab' : '';
    const at = over >= 0 ? null : this.faceAt(e.pick(this.pickKinds));
    const s = at && this.spot(at, e);
    if (s) this.ghost(this.sameFace(at, this.at) ? this.at : at, s, at);
    else ov.clear('tool-ghost');
  }

  // The outline of the hole at the pointer.
  ghost(at, s, on = at) {
    const ov = this.app.vp.overlay;
    const th = this.app.vp.theme;
    const v = this.values;
    const head = v.kind === 'counterbore' ? v.headDiameter : v.kind === 'countersink' ? v.coneDiameter : 0;
    const circle = (d) => Array.from({ length: 49 }, (_, i) => to3D(on.frame, [s.p[0] + (Math.cos((i * Math.PI) / 24) * d) / 2, s.p[1] + (Math.sin((i * Math.PI) / 24) * d) / 2]));
    ov.lines('tool-ghost', [v.diameter, head].filter((d) => d > 0).map(circle), { color: th.sketchActive, width: 2, depthTest: false });
    ov.dots('tool-ghost-dot', [to3D(on.frame, s.p)], { color: s.snap ? th.snap : th.sketchActive, size: s.snap ? 10 : 7 });
    if (s.snap?.label) ov.label('tool-ghost-label', to3D(on.frame, s.p), s.snap.label, { className: 'snap', offset: [0, -16] });
    else ov.removeLabel('tool-ghost-label');
  }

  onPointerDown(e) {
    if (this.applying) return;
    const i = this.holeUnder(e);
    if (i >= 0) {
      this.drag = { i, x: e.x, y: e.y, moved: false };
      return;
    }
    const hit = e.pick(this.pickKinds);
    const at = this.faceAt(hit);
    if (!at) {
      if (hit) toast('Holes start on a flat face', { type: 'error' });
      return;
    }
    const s = this.spot(at, e);
    if (!s) return;
    if (this.at && !this.sameFace(at, this.at)) {
      this.nextFace(to3D(at.frame, s.p), at);
      return;
    }
    // The first face's own coordinates (a mesh has a plane per click).
    this.add(at, this.at ? to2D(this.at.frame, to3D(at.frame, s.p)) : s.p);
    this.changed();
  }

  onPointerUp() {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.moved) this.current = d.i;
    else {
      this.holes.splice(d.i, 1);
      this.current = this.holes.length - 1;
    }
    this.changed();
  }

  // Another face was clicked: make the holes so far, then go on there.
  async nextFace(point, at) {
    this.goOn = true;
    try {
      await this.apply();
    } finally {
      this.goOn = false;
    }
    if (this.app.tools.active !== this || this.holes.length) return;
    const index = this.faceNow(at);
    if (index === -1) return;
    const next = index === null ? at : this.faceAt({ kind: 'face', bodyId: at.bodyId, index });
    this.add(next, to2D(next.frame, point));
    this.changed();
  }

  // The number a face has now: a change to the body can renumber its faces.
  // null for a mesh, -1 if the face is gone.
  faceNow(at) {
    if (at.index === null) return null;
    const faces = this.app.bodyMesh(at.bodyId)?.faceInfo || [];
    const same = (f) => f?.type === 'plane' && samePlane(makePlane(f.center, f.normal), at.plane);
    return same(faces[at.index]) ? at.index : faces.findIndex(same);
  }

  afterApply() {
    if (!this.goOn) return this.done();
    this.holes = [];
    this.at = null;
    this.current = -1;
  }

  // ---- making --------------------------------------------------------------

  async compute() {
    const v = this.values;
    const id = this.app.doc.body(this.at.bodyId)?.shapeId;
    const { plane, frame } = this.at;
    const index = id ? this.faceNow(this.at) : -1;
    if (index === -1) throw new Error('The face to drill is gone');
    const args = {
      id,
      plane: { origin: plane.origin, normal: frame.n },
      planeFrom: index === null ? { kind: 'fixed', plane: { origin: plane.origin, normal: frame.n } } : { kind: 'face', id, index },
      points: this.holes.map((p) => to3D(frame, p)),
      kind: v.kind,
      diameter: v.diameter,
      through: !!v.through,
      depth: v.depth,
    };
    if (v.kind === 'counterbore') Object.assign(args, { headDiameter: v.headDiameter, headDepth: v.headDepth });
    if (v.kind === 'countersink') Object.assign(args, { headDiameter: v.coneDiameter, angle: v.angle });
    return this.app.kernel.call('hole', args);
  }
}

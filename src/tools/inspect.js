// Measure and section view.
import { Tool } from './base.js';
import { formatLength, formatArea, formatVolume, formatAngle, niceStep } from '../core/units.js';
import { axisParam, planeFrame, to3D } from '../core/plane.js';
import { itemKey } from '../core/selection.js';
import { toast } from '../ui/overlays.js';
import { t, language } from '../core/i18n.js';
import { escapeHtml } from '../ui/dom.js';

export class MeasureTool extends Tool {
  get pickKinds() {
    return ['vertex', 'spoint', 'edge', 'curve', 'face', 'body'];
  }

  activate() {
    this.items = this.app.selection.list.filter((it) => ['vertex', 'edge', 'curve', 'face', 'body'].includes(it.kind)).slice(0, 2);
    this.result = null;
    this.setHint('Click one item for its size, or two items for the distance and angle between them');
    this.measure();
  }

  deactivate() {
    this.app.vp.overlay.clear('tool');
  }

  highlights() {
    return this.items.map((item) => ({ item, color: this.app.vp.theme.select }));
  }

  onPointerMove(e) {
    const hit = e.pick(this.pickKinds);
    this.app.selection.setHover(hit);
  }

  onPointerDown(e) {
    const hit = e.pick(this.pickKinds);
    if (!hit) {
      this.items = [];
    } else {
      const item = this.app.selectionItem(hit);
      if (hit.kind === 'vertex' || hit.kind === 'spoint') item.point = hit.kind === 'spoint' ? hit.world : hit.point;
      const k = itemKey(item);
      const i = this.items.findIndex((x) => itemKey(x) === k);
      if (i >= 0) this.items.splice(i, 1);
      else {
        if (this.items.length >= 2) this.items = [];
        this.items.push(item);
      }
    }
    this.app.refreshHighlights();
    this.measure();
  }

  kernelItem(it) {
    const app = this.app;
    if (it.kind === 'vertex' || it.kind === 'spoint') return { kind: 'point', point: it.point };
    if (it.kind === 'curve') {
      const sk = app.doc.sketch(it.sketchId);
      const entity = sk?.entities.find((x) => x.id === it.entityId);
      if (entity?.type === 'point') return { kind: 'point', point: to3D(planeFrame(sk.plane), entity.p) };
      return entity ? { kind: 'curve', plane: sk.plane, entity } : { kind: 'unknown' };
    }
    const body = app.doc.body(it.bodyId);
    if (!body) return { kind: 'unknown' };
    return { kind: it.kind, id: body.shapeId, index: it.index };
  }

  async measure() {
    const app = this.app;
    const ov = app.vp.overlay;
    ov.clear('tool');
    const u = app.units;
    const rows = [];
    this.pair = null;
    // Points have nothing to light up: mark them.
    const points = this.items.filter((it) => it.point && (it.kind === 'vertex' || it.kind === 'spoint')).map((it) => it.point);
    if (points.length) ov.dots('tool-points', points, { color: app.vp.theme.select, size: 9 });
    const ticket = (this.ticket = (this.ticket || 0) + 1);
    if (this.items.length) {
      try {
        const res = await app.kernel.call('measure', { items: this.items.map((it) => this.kernelItem(it)) });
        // Closed (or measuring something else) while the kernel worked.
        if (app.tools.active !== this || ticket !== this.ticket) return;
        for (const r of res.items) rows.push(...describe(r, u));
        if (res.pair) {
          if (res.pair.distance !== undefined) {
            rows.push({ label: 'Distance', value: formatLength(res.pair.distance, u), strong: true });
            const { p1, p2 } = res.pair;
            if (res.pair.distance > 1e-9) {
              ov.lines('tool-dist', [[p1, p2]], { color: app.vp.theme.inference, width: 2, depthTest: false });
              ov.dots('tool-ends', [p1, p2], { color: app.vp.theme.inference, size: 8 });
              const d = p1.map((v, i) => p2[i] - v);
              rows.push({ label: 'ΔX / ΔY / ΔZ', value: d.map((v) => formatLength(Math.abs(v), u, { suffix: false })).join(' / ') });
            }
            ov.label('tool-dlabel', p1.map((v, i) => (v + p2[i]) / 2), formatLength(res.pair.distance, u), { className: 'accent' });
            if (res.pair.distance > 1e-9) this.pair = { p1, p2, text: formatLength(res.pair.distance, u) };
          }
          if (res.pair.angle !== undefined) rows.push({ label: 'Angle', value: formatAngle(res.pair.angle), strong: true });
        }
      } catch (err) {
        rows.push({ label: 'Error', value: err.message });
      }
    }
    if (app.tools.active !== this || ticket !== this.ticket) return;
    this.app.panel.show({
      title: 'Measure',
      icon: 'measure',
      hint: rows.length ? '' : 'Click a face, edge, point or body. Click a second one to measure between them.',
      fields: rows.map((r) => ({ type: 'info', text: `<div style="display:flex;justify-content:space-between;gap:12px"><span>${t(r.label)}</span><b style="color:var(--text);font-weight:${r.strong ? 700 : 500}">${escapeHtml(t(String(r.value)))}</b></div>` })),
      onCancel: () => this.done(),
      buttons: [
        this.items.length && { label: 'Clear', action: () => ((this.items = []), this.app.refreshHighlights(), this.measure()) },
        this.pair && { label: 'Pin', title: 'Keep this distance on screen after the tool closes', action: () => (app.pinMeasurement(this.pair), this.measure()) },
        app.pins?.length && { label: 'Clear pins', action: () => (app.clearPins(), this.measure()) },
      ].filter(Boolean),
    });
  }

  onKeyDown(e) {
    if (e.key === 'Escape' || e.key === 'Enter') {
      this.done();
      return true;
    }
    return false;
  }
}

function describe(r, u) {
  const out = [];
  switch (r.kind) {
    case 'body':
      out.push({ label: r.mesh ? 'Mesh volume' : 'Volume', value: formatVolume(r.volume, u), strong: true }, { label: 'Surface area', value: formatArea(r.area, u) });
      if (r.bbox) {
        const s = r.bbox.max.map((v, i) => v - r.bbox.min[i]);
        out.push({ label: 'Size (X × Y × Z)', value: s.map((v) => formatLength(v, u, { suffix: false })).join(' × ') + ' ' + u });
      }
      if (r.mesh) out.push({ label: 'Triangles', value: r.triangles.toLocaleString(language() === 'nb' ? 'nb-NO' : 'en-US') });
      break;
    case 'face':
      out.push({ label: `${t('Face')} (${t(r.type)})`, value: formatArea(r.area, u), strong: true });
      if (r.radius) out.push({ label: 'Radius', value: formatLength(r.radius, u) });
      break;
    case 'edge':
      out.push({ label: r.curve ? t({ line: 'Line', circle: 'Circle', arc: 'Arc', ellipse: 'Ellipse', spline: 'Spline' }[r.curve] || 'Edge') : `${t('Edge')} (${t(r.type)})`, value: formatLength(r.length, u), strong: true });
      if (r.radius) out.push({ label: 'Radius / diameter', value: `${formatLength(r.radius, u)} / ${formatLength(r.radius * 2, u)}` });
      break;
    case 'point':
      out.push({ label: 'Point', value: r.point.map((v) => formatLength(v, u, { suffix: false })).join(', ') });
      break;
    default:
  }
  return out;
}

export class SectionTool extends Tool {
  get pickKinds() {
    return ['handle', 'face'];
  }

  activate() {
    const s = this.app.section;
    this.state = { axis: s.axis || 'z', offset: s.offset ?? null, flip: !!s.flip, face: (s.enabled && s.face) || null };
    if (this.state.offset === null) {
      const box = this.app.vp.contentBox();
      this.state.offset = box.isEmpty() ? 0 : (box.min.z + box.max.z) / 2;
      if (this.state.axis !== 'z') this.state.offset = 0;
    }
    this.apply();
    this.render();
    this.setHint('Choose a plane and drag the arrow to move it · click a flat face to cut along it');
  }

  deactivate() {
    this.app.vp.overlay.clear('tool');
    this.app.vp.canvas.style.cursor = '';
  }

  render() {
    const st = this.state;
    this.app.panel.show({
      title: 'Section view',
      icon: 'section',
      hint: 'Cuts through the design so you can see inside. It stays on until you turn it off.',
      fields: [
        {
          type: 'choice',
          key: 'axis',
          label: 'Plane',
          value: st.face ? 'face' : st.axis,
          options: [
            { value: 'x', label: 'X' },
            { value: 'y', label: 'Y' },
            { value: 'z', label: 'Z' },
            ...(st.face ? [{ value: 'face', label: 'Face' }] : []),
          ],
        },
        { type: 'length', key: 'offset', label: 'Offset', value: st.offset },
        { type: 'toggle', key: 'flip', label: 'Flip side', value: st.flip },
      ],
      onChange: (k, v) => {
        if (k === 'axis') {
          if (v !== 'face') st.face = null;
          st.axis = v;
          const box = this.app.vp.contentBox();
          if (!box.isEmpty() && v !== 'face') st.offset = (box.min[v] + box.max[v]) / 2;
          this.render();
        } else st[k] = v;
        this.apply();
      },
      onOk: () => this.done(),
      okLabel: 'Keep',
      onCancel: () => {
        this.app.setSection({ enabled: false });
        this.done();
      },
      buttons: [],
    });
  }

  // The plane at offset 0 and the way a larger offset moves it.
  base() {
    const st = this.state;
    if (st.face) return { origin: st.face.center, normal: st.face.normal };
    return { origin: [0, 0, 0], normal: { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[st.axis] };
  }

  apply() {
    const st = this.state;
    const { origin: o, normal: n } = this.base();
    const origin = o.map((c, i) => c + n[i] * (st.offset || 0));
    this.app.setSection({ enabled: true, axis: st.axis, offset: st.offset, flip: st.flip, face: st.face, origin, normal: st.flip ? n.map((v) => -v) : n });
    // The arrow stands in the middle of the cut.
    const box = this.app.vp.contentBox();
    let at = origin;
    if (!box.isEmpty() && !st.face) {
      const c = [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2];
      const off = c.reduce((s, v, i) => s + (v - origin[i]) * n[i], 0);
      at = c.map((v, i) => v - n[i] * off);
    }
    this.arrowAt = at;
    this.app.vp.overlay.arrow('tool-section', at, n, { color: this.app.vp.theme.select, length: 64 });
  }

  onPointerMove(e) {
    if (this.grab) {
      const k = axisParam(e.ray, this.grab.origin, this.grab.normal);
      if (k === null) return;
      let d = k - this.grab.start;
      if (this.app.settings.snap && !e.alt) {
        const step = niceStep(this.app.vp.rig.pixelSize(null, this.app.vp.height) * 6);
        d = Math.round(d / step) * step;
      }
      if (d === this.state.offset) return;
      this.state.offset = d;
      this.app.panel.setValue('offset', d);
      this.apply();
      return;
    }
    const hit = e.pick(this.pickKinds);
    this.app.selection.setHover(hit?.kind === 'face' ? hit : null);
    this.app.vp.canvas.style.cursor = hit?.kind === 'handle' ? 'grab' : '';
  }

  onPointerUp() {
    if (!this.grab) return;
    this.grab = null;
    this.app.vp.canvas.style.cursor = '';
  }

  onPointerDown(e) {
    const hit = e.pick(this.pickKinds);
    if (!hit) return;
    if (hit.kind === 'handle') {
      const { normal } = this.base();
      const k = axisParam(e.ray, this.arrowAt, normal);
      this.grab = { origin: this.arrowAt, normal, start: (k ?? 0) - (this.state.offset || 0) };
      this.app.vp.canvas.style.cursor = 'grabbing';
      return;
    }
    const info = this.app.faceInfo(hit.bodyId, hit.index);
    if (info?.type !== 'plane') return toast('Pick a flat face', { type: 'error' });
    this.state.face = { center: info.center, normal: info.normal.map((n) => -n) };
    this.state.offset = 0;
    this.render();
    this.apply();
  }

  onKeyDown(e) {
    if (e.key === 'Escape' || e.key === 'Enter') {
      this.done();
      return true;
    }
    return false;
  }
}

// Round (or cut off) the corner where two lines of a sketch meet.
import { add, sub, mul, len, dist, dot, angleOf, normAngle, sweep, samePoint } from './geom2d.js';
import { holding, coincidentGroups } from './solver.js';

// The two lines whose ends meet at `at`: [{ en, end, far }], where `end` is
// 'a' or 'b'. null when it is not a plain corner of two lines.
export function cornerAt(entities, at, eps = 1e-6) {
  const ends = [];
  for (const en of entities) {
    if (en.type === 'line') {
      if (samePoint(en.a, at, eps)) ends.push({ en, end: 'a', far: 'b' });
      if (samePoint(en.b, at, eps)) ends.push({ en, end: 'b', far: 'a' });
    } else if (en.type === 'arc') {
      for (const a of [en.a0, en.a1]) if (samePoint([en.c[0] + en.r * Math.cos(a), en.c[1] + en.r * Math.sin(a)], at, eps)) return null;
    } else if (en.type === 'spline' && !en.closed && (samePoint(en.pts[0], at, eps) || samePoint(en.pts.at(-1), at, eps))) return null;
  }
  if (ends.length !== 2 || ends[0].en === ends[1].en) return null;
  const [u, v] = ends.map((s) => sub(s.en[s.far], at));
  // Lines that go straight on, or back over each other, have no corner.
  const c = dot(u, v) / (len(u) * len(v) || 1);
  return Math.abs(c) > 1 - 1e-6 ? null : ends;
}

// Every corner of two lines in a sketch.
export function corners(entities) {
  const byId = new Map(entities.map((en) => [en.id, en]));
  const out = [];
  for (const g of coincidentGroups(entities)) {
    const ens = g.map((r) => byId.get(r.e));
    const i = ens.findIndex((en) => en.type === 'line' && !en.construction);
    if (i >= 0 && cornerAt(ens, ens[i][g[i].p])) out.push(ens[i][g[i].p]);
  }
  return out;
}

// Round the corners `points` with radius `size`, or cut them off straight,
// `size` along each line (cut). newId() names new curves. Sizes that went to
// the sharp corner keep going there: the corner stays as a construction
// point. Returns { entities, constraints }; throws when there is no room.
export function roundCorners(entities, constraints, points, size, { cut = false, newId }) {
  let ents = [...entities];
  let cons = [...(constraints || [])];
  const arcs = [];
  if (!(size > 0)) throw new Error('The radius must be greater than zero');
  for (const at of points) {
    const ends = cornerAt(ents, at);
    if (!ends) throw new Error('Pick a corner where two lines meet');
    const [u, v] = ends.map((s) => {
      const d = sub(s.en[s.far], at);
      return mul(d, 1 / len(d));
    });
    const half = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) / 2;
    const back = cut ? size : size / Math.tan(half);
    if (ends.some((s) => back > dist(s.en[s.far], at) - 1e-6)) throw new Error('There is no room for a corner this big');
    const [p, q] = [add(at, mul(u, back)), add(at, mul(v, back))];
    const both = ends.every((s) => s.en.construction) ? { construction: true } : {};
    let piece;
    if (cut) piece = { id: newId(), type: 'line', a: p, b: q, ...both };
    else {
      const mid = add(u, v);
      const c = add(at, mul(mid, size / Math.sin(half) / len(mid)));
      let a0 = normAngle(angleOf(sub(p, c)));
      let a1 = normAngle(angleOf(sub(q, c)));
      if (sweep(a0, a1) > Math.PI) [a0, a1] = [a1, a0];
      piece = { id: newId(), type: 'arc', c, r: size, a0, a1, ...both };
      arcs.push(piece.id);
    }
    // Constraints that used the sharp corner go on using it.
    const endOf = (r) => ends.find((s) => r?.e === s.en.id && r.p === s.end);
    const line = (id) => ends.find((s) => s.en.id === id);
    const needs = cons.some((k) => endOf(k.p) || endOf(k.p2) || (k.type === 'length' && line(k.e)));
    if (needs) {
      const V = { e: newId(), p: 'p' };
      cons = cons.map((k) => {
        const s = k.type === 'length' && line(k.e);
        if (s) {
          const { e, ...rest } = k;
          return { ...rest, type: 'distance', p: { e, p: s.far }, p2: V };
        }
        if (!endOf(k.p) && !endOf(k.p2)) return k;
        return { ...k, ...(endOf(k.p) ? { p: V } : {}), ...(endOf(k.p2) ? { p2: V } : {}) };
      });
      ents.push({ id: V.e, type: 'point', p: [...at], construction: true });
      for (const s of ends) cons.push({ type: 'onCurve', p: V, e: s.en.id });
    }
    ents = ents.map((en) => {
      const i = ends.findIndex((s) => s.en === en);
      return i < 0 ? en : { ...en, [ends[i].end]: i ? q : p };
    });
    ents.push(piece);
    if (!cut) for (const s of ends) cons.push({ type: 'tangent', e: s.en.id, e2: piece.id });
  }
  // One size for all of them: the first has the number, the others follow.
  if (arcs.length) cons.push({ type: 'radius', e: arcs[0], value: size });
  for (const e2 of arcs.slice(1)) cons.push({ type: 'equal', e: arcs[0], e2 });
  // Constraints the new shape doesn't meet any more (two sides of the same
  // length, one of them shorter now) have to go.
  return { entities: ents, constraints: holding(ents, cons) };
}

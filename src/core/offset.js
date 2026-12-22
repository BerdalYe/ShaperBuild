// Offset of connected lines and arcs as one shape: every piece moves to the
// same side and the corners meet again. Pieces that get no room (a small
// rounding, going inwards) disappear and their neighbours meet.
import { add, sub, mul, len, dist, cross, polar, angleOf, normAngle, sweep, arcEndpoints, samePoint, offsetEntity, sampleEntity, signedArea } from './geom2d.js';

const EPS = 1e-6;

// entities: any sketch curves. d: distance; closed shapes grow with a
// positive one, single circles and arcs get a larger radius, and an open row
// of lines moves to the left of its first line.
// Returns new entities (no ids); nothing for what can't be offset this far.
export function offsetCurves(entities, d) {
  const out = [];
  const linked = entities.filter((e) => e.type === 'line' || e.type === 'arc');
  for (const e of entities) if (!linked.includes(e)) out.push(offsetEntity(e, d));
  for (const chain of chainsOf(linked)) {
    if (chain.segs.length === 1 && !chain.closed) out.push(offsetEntity(chain.segs[0].src, d));
    else out.push(...offsetChain(chain, d));
  }
  return out.filter(Boolean).map(({ id, src, ...rest }) => rest);
}

// A piece walked from a to b. Arcs: turn is 1 (counterclockwise) or -1.
function segOf(ent) {
  if (ent.type === 'line') return { type: 'line', src: ent, a: ent.a, b: ent.b };
  const [a, b] = arcEndpoints(ent);
  return { type: 'arc', src: ent, a, b, c: ent.c, r: ent.r, turn: 1 };
}

const flip = (s) => ({ ...s, a: s.b, b: s.a, ...(s.type === 'arc' ? { turn: -s.turn } : {}) });

// Curves that meet end to end, in walking order. Where three or more meet,
// a chain ends. [{ segs, closed }]
export function chainsOf(entities, eps = EPS) {
  const segs = entities.map(segOf);
  const meets = (p, not) => segs.filter((s) => s !== not && (samePoint(s.a, p, eps) || samePoint(s.b, p, eps)));
  const used = new Set();
  const chains = [];
  // The next piece from the end of `s`, turned to start there.
  const next = (s, from) => {
    const near = meets(s.b, from);
    if (near.length !== 1 || used.has(near[0])) return null;
    return near[0];
  };
  for (const first of segs) {
    if (used.has(first)) continue;
    used.add(first);
    const chain = [first];
    // Forwards from the end, then backwards from the start.
    const walk = (cur, from, put) => {
      for (;;) {
        const n = next(cur, from);
        if (!n) return;
        used.add(n);
        const t = samePoint(n.a, cur.b, eps) ? n : flip(n);
        put(t);
        cur = t;
        from = n;
      }
    };
    walk(first, first, (t) => chain.push(t));
    walk(flip(first), first, (t) => chain.unshift(flip(t)));
    const closed = chain.length > 1 && samePoint(chain[0].a, chain.at(-1).b, eps) && meets(chain[0].a, null).length === 2;
    chains.push({ segs: chain, closed });
  }
  return chains;
}

const outline = (segs) =>
  segs.flatMap((s) => {
    if (s.type === 'line') return [s.a];
    const pts = sampleEntity(entityOf(s), 48);
    return (s.turn > 0 ? pts : pts.reverse()).slice(0, -1);
  });

function entityOf(s) {
  const keep = s.src.construction ? { construction: true } : {};
  if (s.type === 'line') return { type: 'line', a: s.a, b: s.b, ...keep };
  const a0 = normAngle(angleOf(sub(s.a, s.c)));
  const a1 = normAngle(angleOf(sub(s.b, s.c)));
  return { type: 'arc', c: s.c, r: s.r, a0: s.turn > 0 ? a0 : a1, a1: s.turn > 0 ? a1 : a0, ...keep };
}

// How far an arc piece turns on its way from a to b.
const turnOf = (s) => {
  const a0 = angleOf(sub(s.a, s.c));
  const a1 = angleOf(sub(s.b, s.c));
  return s.turn > 0 ? sweep(a0, a1) : sweep(a1, a0);
};

function offsetChain({ segs, closed }, d) {
  // `side`: how far to the left (seen along the walk) everything moves.
  let side = d;
  const area = closed ? signedArea(outline(segs)) : 0;
  if (closed) side = area > 0 ? -d : d;
  else {
    const line = segs.find((s) => s.type === 'line');
    if (line) side = samePoint(line.a, line.src.a) ? d : -d;
    else side = segs[0].turn > 0 ? -d : d;
  }
  let moved = segs.map((s) => ({ ...shift(s, side), was: s }));
  if (!closed && (moved[0].gone || moved.at(-1).gone)) return [];
  moved = moved.filter((s) => !s.gone);
  // Join, drop what turned around, and join the rest again.
  for (;;) {
    if (moved.length < (closed ? 2 : 1)) return [];
    const joined = joinAll(moved, closed, Math.abs(d));
    const bad = joined.findIndex((s) => !s.link && turnedAround(s));
    if (bad < 0) {
      if (closed) {
        const now = signedArea(outline(joined));
        // Turned inside out, or grew when it should shrink: no room.
        const smaller = Math.abs(now) < Math.abs(area);
        if (now * area <= 0 || smaller !== (d < 0)) return [];
      }
      return joined.filter((s) => dist(s.a, s.b) > EPS || s.type === 'arc').map(entityOf);
    }
    moved = moved.filter((m) => m.was !== joined[bad].was);
  }
}

// The whole line or circle a piece lies on, moved to the left by `side`.
function shift(s, side) {
  if (s.type === 'line') {
    const v = sub(s.b, s.a);
    const n = mul([-v[1], v[0]], side / (len(v) || 1));
    return { ...s, a: add(s.a, n), b: add(s.b, n) };
  }
  const r = s.r - s.turn * side;
  if (r < EPS) return { gone: true };
  return { ...s, r, a: polar(s.c, r, angleOf(sub(s.a, s.c))), b: polar(s.c, r, angleOf(sub(s.b, s.c))) };
}

function joinAll(moved, closed, size) {
  const out = moved.map((s) => ({ ...s }));
  const links = new Map();
  const n = out.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const s = out[i];
    const t = out[(i + 1) % n];
    const corner = s.was.b;
    if (dist(s.b, t.a) < EPS * Math.max(1, size)) {
      t.a = s.b;
      continue;
    }
    const hits = crossings(s, t);
    if (hits.length) {
      // Closest to the corner they shared (or to where they are now, if the
      // piece between them is gone).
      const near = samePoint(s.was.b, t.was.a, EPS) ? corner : mul(add(s.b, t.a), 0.5);
      const p = hits.reduce((a, b) => (dist(b, near) < dist(a, near) ? b : a));
      s.b = p;
      t.a = p;
    } else {
      // They no longer reach each other: a straight piece in between.
      links.set(i, { type: 'line', link: true, a: s.b, b: t.a, src: s.src });
    }
  }
  return out.flatMap((s, i) => (links.has(i) ? [s, links.get(i)] : [s]));
}

function turnedAround(s) {
  if (s.type === 'line') {
    const v = sub(s.b, s.a);
    const w = sub(s.was.b, s.was.a);
    return v[0] * w[0] + v[1] * w[1] < 0;
  }
  // An arc whose ends passed each other goes nearly all the way round.
  return turnOf(s) - turnOf(s.was) > Math.PI;
}

// Where the whole lines or circles of two pieces cross.
function crossings(s, t) {
  if (s.type === 'line' && t.type === 'line') {
    const r = sub(s.b, s.a);
    const q = sub(t.b, t.a);
    const den = cross(r, q);
    if (Math.abs(den) < 1e-9 * (len(r) * len(q) || 1)) return [];
    return [add(s.a, mul(r, cross(sub(t.a, s.a), q) / den))];
  }
  if (s.type === 'line') return lineOnCircle(s, t);
  if (t.type === 'line') return lineOnCircle(t, s);
  const D = dist(s.c, t.c);
  if (D < EPS || D > s.r + t.r + EPS || D < Math.abs(s.r - t.r) - EPS) return [];
  const x = (D * D + s.r * s.r - t.r * t.r) / (2 * D);
  const h = Math.sqrt(Math.max(0, s.r * s.r - x * x));
  const u = mul(sub(t.c, s.c), 1 / D);
  const m = add(s.c, mul(u, x));
  return [add(m, [-u[1] * h, u[0] * h]), add(m, [u[1] * h, -u[0] * h])];
}

function lineOnCircle(l, c) {
  const v = sub(l.b, l.a);
  const u = mul(v, 1 / (len(v) || 1));
  const w = sub(c.c, l.a);
  const along = w[0] * u[0] + w[1] * u[1];
  const m = add(l.a, mul(u, along));
  const h2 = c.r * c.r - dist(m, c.c) ** 2;
  if (h2 < -EPS * c.r) return [];
  const h = Math.sqrt(Math.max(0, h2));
  return [add(m, mul(u, h)), add(m, mul(u, -h))];
}

// Offset of connected lines and arcs as one shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offsetCurves, chainsOf } from '../../src/core/offset.js';
import { sampleEntity, signedArea, arcEndpoints } from '../../src/core/geom2d.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);
const L = (a, b, more) => ({ id: `l${a}${b}`, type: 'line', a, b, ...more });
const deg = Math.PI / 180;
const arc = (c, r, a0, a1) => ({ id: `a${c}${a0}`, type: 'arc', c, r, a0: a0 * deg, a1: a1 * deg });
// Area of a closed set of curves, also checking that they still meet.
function area(ents) {
  const chains = chainsOf(ents);
  assert.equal(chains.length, 1, 'one connected shape');
  assert.ok(chains[0].closed, 'closed');
  const pts = chains[0].segs.flatMap((s) => {
    if (s.type === 'line') return [s.a];
    const p = sampleEntity(s.src, 720);
    return (s.turn > 0 ? p : p.reverse()).slice(0, -1);
  });
  return Math.abs(signedArea(pts));
}
const rounded = (w, h, r) => [
  L([r, 0], [w - r, 0]),
  arc([w - r, r], r, 270, 0),
  L([w, r], [w, h - r]),
  arc([w - r, h - r], r, 0, 90),
  L([w - r, h], [r, h]),
  arc([r, h - r], r, 90, 180),
  L([0, h - r], [0, r]),
  arc([r, r], r, 180, 270),
];
const roundedArea = (w, h, r) => w * h - (4 - Math.PI) * r * r;

test('a rounded rectangle grows and shrinks as one shape', () => {
  const s = rounded(40, 20, 4);
  near(area(offsetCurves(s, 3)), roundedArea(46, 26, 7), 0.01);
  near(area(offsetCurves(s, -2)), roundedArea(36, 16, 2), 0.01);
  // The same whatever way each curve was drawn.
  const mixed = s.map((e, i) => (e.type === 'line' && i % 4 ? { ...e, a: e.b, b: e.a } : e)).reverse();
  near(area(offsetCurves(mixed, 3)), roundedArea(46, 26, 7), 0.01);
});

test('roundings with no room left become sharp corners', () => {
  const r = offsetCurves(rounded(40, 20, 4), -5);
  assert.equal(r.length, 4);
  assert.ok(r.every((e) => e.type === 'line'));
  near(area(r), 30 * 10);
  assert.deepEqual(offsetCurves(rounded(40, 20, 4), -11), [], 'nothing is left');
});

test('a half circle on a straight line keeps its corners', () => {
  const half = [arc([0, 0], 10, 0, 180), L([-10, 0], [10, 0])];
  const out = offsetCurves(half, 2);
  assert.equal(out.length, 2);
  const a = out.find((e) => e.type === 'arc');
  const l = out.find((e) => e.type === 'line');
  near(a.r, 12);
  near(l.a[1], -2);
  near(Math.abs(l.a[0]), Math.sqrt(144 - 4));
  const inner = offsetCurves(half, -2);
  near(inner.find((e) => e.type === 'arc').r, 8);
  near(inner.find((e) => e.type === 'line').a[1], 2);
  area(inner);
});

test('an inward notch, and an edge that is too short', () => {
  // An L: growing by 1 and shrinking by 1.
  const p = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];
  const l = p.map((a, i) => L(a, p[(i + 1) % p.length]));
  near(area(offsetCurves(l, 1)), 22 * 12 + 12 * 10);
  near(area(offsetCurves(l, -1)), 18 * 8 + 8 * 10);
  // A small cut corner disappears when it shrinks: (28 x 18 is all that is left).
  const q = [[0, 0], [30, 0], [30, 19], [29, 20], [0, 20]];
  const c = offsetCurves(q.map((a, i) => L(a, q[(i + 1) % q.length])), -3);
  assert.equal(c.length, 4);
  near(area(c), 24 * 14);
});

test('open rows of lines and arcs move to one side and stay joined', () => {
  // Along x, a quarter turn up, then along y.
  const row = [L([0, 0], [10, 0]), arc([10, 5], 5, 270, 0), L([15, 5], [15, 20])];
  const out = offsetCurves(row, 1);
  assert.equal(out.length, 3);
  near(out[0].a[1], 1);
  near(out[1].r, 4);
  near(out[2].a[0], 14);
  const [s, e] = arcEndpoints(out[1]);
  near(Math.hypot(s[0] - out[0].b[0], s[1] - out[0].b[1]), 0);
  near(Math.hypot(e[0] - out[2].a[0], e[1] - out[2].a[1]), 0);
  near(offsetCurves(row, -1)[1].r, 6);
  // No room for the arc: the two lines meet in a corner.
  assert.deepEqual(offsetCurves(row, 5).map((e) => e.type), ['line', 'line']);
});

test('single curves, ids and construction lines', () => {
  assert.deepEqual(offsetCurves([{ id: 'c', type: 'circle', c: [1, 2], r: 5 }], 2), [{ type: 'circle', c: [1, 2], r: 7 }]);
  assert.deepEqual(offsetCurves([{ id: 'c', type: 'circle', c: [1, 2], r: 5 }], -5), []);
  near(offsetCurves([L([0, 0], [10, 0])], 2)[0].a[1], 2);
  const c = offsetCurves([L([0, 0], [10, 0], { construction: true }), L([10, 0], [10, 5])], 1);
  assert.equal(c[0].construction, true);
  assert.equal(c[1].construction, undefined);
  assert.ok(c.every((e) => !e.id));
});

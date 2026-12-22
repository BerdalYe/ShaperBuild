// Rounding and cutting corners of a sketch, with its sizes intact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cornerAt, corners, roundCorners } from '../../src/core/corner.js';
import { solveSketch, definedEntities } from '../../src/core/solver.js';
import { arcEndpoints, sampleEntity } from '../../src/core/geom2d.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);
let n = 0;
const newId = () => `n${++n}`;
const rect = (w = 40, h = 20) => [
  { id: 'l1', type: 'line', a: [0, 0], b: [w, 0] },
  { id: 'l2', type: 'line', a: [w, 0], b: [w, h] },
  { id: 'l3', type: 'line', a: [w, h], b: [0, h] },
  { id: 'l4', type: 'line', a: [0, h], b: [0, 0] },
];
const cons = [
  { id: 'c1', type: 'horizontal', e: 'l1' },
  { id: 'c2', type: 'vertical', e: 'l2' },
  { id: 'c3', type: 'horizontal', e: 'l3' },
  { id: 'c4', type: 'vertical', e: 'l4' },
  { id: 'c5', type: 'length', e: 'l1', value: 40 },
  { id: 'c6', type: 'length', e: 'l2', value: 20, expr: 'h' },
];
const box = (ents) => {
  const p = ents.filter((e) => !e.construction).flatMap((e) => sampleEntity(e, 90));
  const k = (i, f) => f(...p.map((q) => q[i]));
  return [k(0, Math.min), k(1, Math.min), k(0, Math.max), k(1, Math.max)];
};
const joined = (ents) => {
  const ends = ents.filter((e) => !e.construction).flatMap((e) => (e.type === 'line' ? [e.a, e.b] : arcEndpoints(e)));
  for (const p of ends) assert.equal(ends.filter((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-5).length, 2, 'every end meets one other end');
};

test('finds the corners of two lines', () => {
  assert.equal(corners(rect()).length, 4);
  assert.ok(cornerAt(rect(), [40, 0]));
  assert.equal(cornerAt(rect(), [20, 0]), null);
  assert.equal(cornerAt([...rect(), { id: 'x', type: 'line', a: [0, 0], b: [-5, -5] }], [0, 0]), null, 'three lines');
  assert.equal(cornerAt([{ id: 'a', type: 'line', a: [0, 0], b: [5, 0] }, { id: 'b', type: 'line', a: [5, 0], b: [9, 0] }], [5, 0]), null, 'straight on');
});

test('one rounded corner: the arc touches both lines', () => {
  const r = roundCorners(rect(), [], [[40, 20]], 5, { newId });
  const arc = r.entities.find((e) => e.type === 'arc');
  near(arc.c[0], 35);
  near(arc.c[1], 15);
  near(arc.r, 5);
  joined(r.entities);
  assert.deepEqual(r.constraints.map((c) => c.type), ['tangent', 'tangent', 'radius']);
  assert.ok(!r.entities.some((e) => e.type === 'point'), 'no sizes, no corner point');
});

test('all corners rounded: sizes still count to the sharp corners', () => {
  const r = roundCorners(rect(), cons, corners(rect()), 4, { newId });
  joined(r.entities);
  assert.equal(r.entities.filter((e) => e.type === 'arc').length, 4);
  assert.equal(r.constraints.filter((c) => c.type === 'distance').length, 2);
  assert.equal(r.constraints.find((c) => c.id === 'c6').expr, 'h', 'the variable stays');
  // Change the width: 40 -> 60.
  const wider = solveSketch(r.entities, r.constraints.map((c) => (c.id === 'c5' ? { ...c, value: 60 } : c)));
  assert.ok(wider.ok, `residual ${wider.residual}`);
  const b = box(wider.entities);
  near(b[2] - b[0], 60, 1e-4);
  near(b[3] - b[1], 20, 1e-4);
  joined(wider.entities);
  // Change the radius: all four follow.
  const softer = solveSketch(r.entities, r.constraints.map((c) => (c.type === 'radius' ? { ...c, value: 7 } : c)));
  assert.ok(softer.ok);
  for (const e of softer.entities) if (e.type === 'arc') near(e.r, 7, 1e-5);
  const s = box(softer.entities);
  near(s[2] - s[0], 40, 1e-3);
  joined(softer.entities);
  // Fixed in one corner, everything is defined.
  const at = r.entities.find((e) => e.type === 'point');
  const all = definedEntities(r.entities, [...r.constraints, { type: 'fix', p: { e: at.id, p: 'p' }, value: at.p }]);
  assert.equal(all.size, r.entities.length, `${[...all]}`);
});

test('dragging a side of a rounded rectangle keeps it rounded', () => {
  const r = roundCorners(rect(), cons.slice(0, 4), corners(rect()), 4, { newId });
  const d = solveSketch(r.entities, r.constraints, { drags: [{ ref: { e: 'l2', p: 'a' }, to: [52, 6] }] });
  assert.ok(d.ok);
  joined(d.entities);
  for (const e of d.entities) if (e.type === 'arc') near(e.r, 4, 1e-4);
});

test('cut corners, sharp angles and constraints that no longer hold', () => {
  const cut = roundCorners(rect(), [...cons, { id: 'q', type: 'equal', e: 'l1', e2: 'l3' }], [[40, 20]], 5, { cut: true, newId });
  joined(cut.entities);
  assert.equal(cut.entities.filter((e) => e.type === 'line').length, 5);
  assert.ok(!cut.constraints.some((c) => c.id === 'q'), 'the two sides are not equal any more');
  assert.ok(cut.constraints.some((c) => c.id === 'c1'));
  const tri = [
    { id: 'a', type: 'line', a: [0, 0], b: [30, 0] },
    { id: 'b', type: 'line', a: [30, 0], b: [0, 12] },
    { id: 'c', type: 'line', a: [0, 12], b: [0, 0] },
  ];
  joined(roundCorners(tri, [], corners(tri), 2, { newId }).entities);
});

test('no room, or not a corner', () => {
  assert.throws(() => roundCorners(rect(), [], [[40, 20]], 25, { newId }), /no room/);
  assert.throws(() => roundCorners(rect(), [], corners(rect()), 11, { newId }), /no room/);
  assert.throws(() => roundCorners(rect(), [], [[3, 3]], 2, { newId }), /two lines meet/);
  assert.throws(() => roundCorners(rect(), [], [[40, 20]], 0, { newId }), /greater than zero/);
});

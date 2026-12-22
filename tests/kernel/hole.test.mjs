// Holes drilled into flat faces: sizes, heads, depth, history.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import OC from '../../node_modules/replicad-opencascadejs/dist/replicad_single.js';
import ManifoldModule from '../../src/vendor/manifold/manifold.js';
import { Kernel } from '../../src/kernel/kernel.js';
import { SCREWS, screwKey, screwName, screwHole } from '../../src/core/screws.js';

let k;
before(async () => {
  const oc = await OC();
  const mf = await ManifoldModule();
  mf.setup();
  k = new Kernel(oc, mf);
});

const volume = (id) => k.measure({ items: [{ kind: 'body', id }] }).items[0].volume;
const valid = (id) => new k.oc.BRepCheck_Analyzer(k.get(id).shape, true, false).IsValid();
const near = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);
const block = () => k.primitive({ type: 'box', params: { width: 40, depth: 30, height: 10 } }).bodies[0].id;
const TOP = { origin: [0, 0, 10], normal: [0, 0, 1] };

test('a hole goes all the way through, or as deep as asked', () => {
  const id = block();
  const through = k.hole({ id, points: [[5, 0, 10]], plane: TOP, diameter: 4 });
  assert.equal(through.bodies.length, 1);
  assert.equal(through.bodies[0].replaces, id);
  assert.ok(valid(through.bodies[0].id));
  near(volume(id) - volume(through.bodies[0].id), Math.PI * 4 * 10);
  const blind = k.hole({ id, points: [[5, 0, 10]], plane: TOP, diameter: 4, through: false, depth: 6 });
  near(volume(id) - volume(blind.bodies[0].id), Math.PI * 4 * 6);
});

test('several holes at once, with the points moved onto the face', () => {
  const id = block();
  // Points noted before the face moved up: they follow it.
  const r = k.hole({ id, points: [[-15, -10, 3], [15, -10, 3], [15, 10, 3], [-15, 10, 3]], plane: TOP, diameter: 3.4 });
  near(volume(id) - volume(r.bodies[0].id), 4 * Math.PI * 1.7 ** 2 * 10);
});

test('counterbore and countersink leave room for the head', () => {
  const id = block();
  const cb = k.hole({ id, points: [[0, 0, 10]], plane: TOP, kind: 'counterbore', diameter: 3.4, headDiameter: 6.5, headDepth: 3.4 });
  near(volume(id) - volume(cb.bodies[0].id), Math.PI * (3.25 ** 2 * 3.4 + 1.7 ** 2 * 6.6));
  const cs = k.hole({ id, points: [[0, 0, 10]], plane: TOP, kind: 'countersink', diameter: 4, headDiameter: 8, angle: 90 });
  // A 90° cone from 8 to 4 mm wide is 2 mm deep.
  const cone = (Math.PI * 2 * (16 + 8 + 4)) / 3;
  near(volume(id) - volume(cs.bodies[0].id), cone + Math.PI * 4 * 8);
  assert.ok(valid(cb.bodies[0].id) && valid(cs.bodies[0].id));
});

test('holes in a side face, and in a mesh', () => {
  const id = block();
  const side = k.hole({ id, points: [[20, 0, 5]], plane: { origin: [20, 0, 5], normal: [1, 0, 0] }, diameter: 5 });
  near(volume(id) - volume(side.bodies[0].id), Math.PI * 6.25 * 40);
  const m = k.tessellate(id);
  const mesh = k.importMesh({ positions: m.positions, indices: m.indices }).bodies[0].id;
  const r = k.hole({ id: mesh, points: [[0, 0, 10]], plane: TOP, diameter: 10 });
  assert.equal(k.get(r.bodies[0].id).kind, 'mesh');
  near((volume(mesh) - volume(r.bodies[0].id)) / (Math.PI * 25 * 10), 1, 0.02);
});

test('what cannot be drilled is explained', () => {
  const id = block();
  const hole = (o) => () => k.hole({ id, points: [[0, 0, 10]], plane: TOP, diameter: 4, ...o });
  assert.throws(hole({ diameter: 0 }), /diameter must be greater/);
  assert.throws(hole({ through: false, depth: 0 }), /depth must be greater/);
  assert.throws(hole({ kind: 'counterbore', headDiameter: 3, headDepth: 2 }), /wider than the hole/);
  assert.throws(hole({ kind: 'counterbore', headDiameter: 8, headDepth: 5, through: false, depth: 4 }), /deeper than the screw head/);
  assert.throws(hole({ points: [[100, 0, 10]] }), /nothing to drill/);
  assert.throws(hole({ diameter: 200 }), /wider than the body/);
  assert.throws(hole({ points: [] }), /Click where/);
});

test('screw sizes', () => {
  assert.equal(screwKey('m3'), 'M3');
  assert.equal(screwKey('M2,5'), 'M2_5');
  assert.equal(screwKey('2.5'), 'M2_5');
  assert.equal(screwKey('M7'), null);
  assert.equal(screwName('M2_5'), 'M2.5');
  assert.equal(screwHole('M3').diameter, 3.4);
  assert.equal(screwHole('M3', 'bite').diameter, 2.5);
  let last = 0;
  for (const s of Object.values(SCREWS)) {
    assert.ok(s.bite < s.pass && s.pass < s.head && s.pass < s.cone, 'thread < hole < head');
    assert.ok(s.pass > last, 'sizes grow');
    last = s.pass;
  }
});

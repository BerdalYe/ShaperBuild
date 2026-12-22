// SVG drawings → sketch curves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSVG } from '../../src/core/svg.js';
import { arcEndpoints, arcMidpoint, sweep } from '../../src/core/geom2d.js';
import { chainsOf } from '../../src/core/offset.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
const PX = 25.4 / 96;
const points = (ents) => ents.flatMap((e) => (e.type === 'line' ? [e.a, e.b] : e.pts));

test('sizes follow the width in mm over the viewBox; y points up; centred', () => {
  const { entities, width, height } = parseSVG('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 200 100"><rect x="0" y="0" width="200" height="100"/><rect x="0" y="0" width="20" height="10"/></svg>');
  assert.equal(entities.length, 8);
  assert.ok(entities.every((e) => e.type === 'line'));
  near(width, 100);
  near(height, 50);
  const pts = points(entities);
  near(Math.min(...pts.map((p) => p[0])), -50);
  near(Math.max(...pts.map((p) => p[1])), 25);
  // The small rect is in the top-left corner of the picture: top-left here too.
  const small = entities.slice(4);
  assert.ok(points(small).every((p) => p[0] <= -40 + 1e-9 && p[1] >= 20 - 1e-9));
});

test('circles stay circles, stretched ones become ellipses; no size means pixels', () => {
  const { entities } = parseSVG('<svg><circle cx="50" cy="50" r="10"/></svg>');
  assert.equal(entities.length, 1);
  assert.equal(entities[0].type, 'circle');
  near(entities[0].r, 10 * PX);
  near(Math.hypot(...entities[0].c), 0);
  const { entities: more, width } = parseSVG('<svg><circle transform="rotate(30) scale(3 1)" r="10"/><ellipse rx="4" ry="2" transform="scale(1 2)"/><path d="M-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z"/></svg>');
  assert.deepEqual(more.map((e) => e.type), ['ellipse', 'circle', 'circle'], 'and two half circles are one');
  near(more[0].rx, 30 * PX);
  near(more[0].ry, 10 * PX);
  near(Math.abs(Math.tan(more[0].rot)), Math.tan(Math.PI / 6));
  assert.ok(more[0].rot < 0 || more[0].rot > Math.PI / 2, 'y is up here');
  near(more[1].r, 4 * PX);
  near(more[2].r, 5 * PX);
  near(width, 2 * Math.hypot(30 * Math.cos(Math.PI / 6), 10 * Math.sin(Math.PI / 6)) * PX);
});

test('circles drawn as arcs: two halves, or one that almost closes', () => {
  const half = parseSVG('<svg viewBox="0 0 100 100" width="100mm"><path d="M10 30a20 20 0 1 0 40 0a20 20 0 1 0 -40 0z"/></svg>');
  near(half.width, 40);
  near(half.height, 40);
  assert.deepEqual(half.entities.map((e) => e.type), ['circle']);
  near(Math.hypot(...half.entities[0].c), 0);
  for (const d of ['M50 10A40 40 0 1 1 49.9999 10Z', 'M50 10A40 40 0 1 1 49.99999 10', 'M50 10A40 40 0 1 1 49.9 10Z']) {
    const { entities, width, height } = parseSVG(`<svg viewBox="0 0 100 100" width="100mm"><path d="${d}"/></svg>`);
    const round = entities[0];
    assert.equal(round.type, d.includes('49.9 ') ? 'arc' : 'circle', d);
    near(round.r, 40, 1e-6);
    near(width, 80, 1e-3);
    near(height, 80, 1e-3);
    near(Math.hypot(...round.c), 0, 1e-3);
  }
});

test('arcs follow when their ends are joined to a neighbour', () => {
  // The lines stop 0.0005 short of the half circle.
  const { entities } = parseSVG('<svg viewBox="0 0 100 100" width="100mm"><path d="M10 10L60 10"/><path d="M60 10.0005A19 19 0 0 1 60 50"/><path d="M60 49.9995L10 50L10 10"/></svg>');
  const [chain] = chainsOf(entities.map((e, i) => ({ ...e, id: `e${i}` })));
  assert.ok(chain.closed);
  const arc = entities.find((e) => e.type === 'arc');
  near(arc.r, 20, 1e-3);
  near(sweep(arc.a0, arc.a1), Math.PI, 1e-3);
});

test('rounded rectangles are lines and arcs that meet', () => {
  const { entities } = parseSVG('<svg viewBox="0 0 100 100" width="100mm"><rect x="10" y="10" width="40" height="20" rx="5"/></svg>');
  assert.equal(entities.filter((e) => e.type === 'line').length, 4);
  const arcs = entities.filter((e) => e.type === 'arc');
  assert.equal(arcs.length, 4);
  for (const e of arcs) near(e.r, 5);
  const [chain] = chainsOf(entities.map((e, i) => ({ ...e, id: `e${i}` })));
  assert.ok(chain.closed && chain.segs.length === 8);
  // Mirrored and turned: still round.
  const m = parseSVG('<svg viewBox="0 0 100 100" width="100mm"><g transform="matrix(-1 0 0 1 0 0) rotate(20)"><rect width="40" height="20" rx="5"/></g></svg>').entities;
  assert.equal(m.filter((e) => e.type === 'arc').length, 4);
  assert.ok(chainsOf(m.map((e, i) => ({ ...e, id: `e${i}` })))[0].closed);
});

test('copies of an element elsewhere in the file (use, symbol)', () => {
  const svg = `<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100" width="100mm">
    <defs><g id="pair"><circle r="2"/><circle cx="10" r="2"/></g><symbol id="s" viewBox="0 0 10 10"><rect width="10" height="10"/></symbol></defs>
    <use xlink:href="#pair" x="20" y="20"/><use href="#pair" transform="translate(50 50) scale(2)"/>
    <use href="#s" x="0" y="80" width="20" height="20"/><g id="loop"><use href="#loop"/></g>
  </svg>`;
  const { entities } = parseSVG(svg, { place: 'origin' });
  assert.deepEqual(entities.filter((e) => e.type === 'circle').map((e) => +e.r.toFixed(6)), [2, 2, 4, 4]);
  const lines = entities.filter((e) => e.type === 'line');
  assert.equal(lines.length, 4);
  const xs = points(lines).map((p) => p[0]);
  near(Math.max(...xs) - Math.min(...xs), 20);
});

test('a drawing with very many pieces is read quickly', () => {
  let d = 'M0 0';
  for (let i = 1; i <= 60000; i++) d += `L${i % 400} ${(i / 400) | 0}.${i % 7}`;
  const t = performance.now();
  assert.ok(parseSVG(`<svg viewBox="0 0 400 200" width="400mm"><path d="${d}"/></svg>`).entities.length > 50000);
  const ms = performance.now() - t;
  assert.ok(ms < 4000, `${ms} ms`);
});

test('paths: relative moves, repeats, arcs with packed flags, curves, transforms and groups', () => {
  const svg = `<svg width="100" height="100" viewBox="0 0 100 100">
    <g transform="translate(10 0) scale(2)">
      <path d="m0 0 10 0 0 10z"/>
    </g>
    <path transform="rotate(90)" d="M0,0 L10,0"/>
    <path d="M0 0a5 5 0 105 5"/>
    <path d="M0 0 C 0 10 10 10 10 0 S 20 -10 20 0"/>
    <defs><circle r="99"/></defs>
    <rect width="5" height="5" style="display: none"/>
  </svg>`;
  const { entities } = parseSVG(svg, { place: 'origin' });
  const lines = entities.filter((e) => e.type === 'line');
  const splines = entities.filter((e) => e.type === 'spline');
  assert.equal(lines.length, 4, 'triangle (3) and the turned line (1)');
  assert.equal(splines.length, 1, 'the two smooth curves are one');
  // The triangle was scaled 2× and moved 10 right: 20 px wide.
  const tri = lines.slice(0, 3);
  const xs = points(tri).map((p) => p[0]);
  near((Math.max(...xs) - Math.min(...xs)) / PX, 20, 1e-6);
  // The turned line runs along y.
  const turned = lines[3];
  near(turned.a[0], turned.b[0], 1e-9);
  near(Math.abs(turned.b[1] - turned.a[1]) / PX, 10, 1e-9);
  // The large arc ends where the path says: 5 right and 5 down from its start.
  const arc = entities.find((e) => e.type === 'arc');
  near(arc.r / PX, 5, 1e-6);
  const [p, q] = arcEndpoints(arc);
  assert.deepEqual([q[0] - p[0], q[1] - p[1]].map((v) => Math.round(v / PX)).join() === '5,-5' || [p[0] - q[0], p[1] - q[1]].map((v) => Math.round(v / PX)).join() === '5,-5', true);
  near(sweep(arc.a0, arc.a1), (3 / 2) * Math.PI, 1e-6);
});

test('a shape with corners and curves keeps its corners and closes', () => {
  // A D shape: a straight side and a half circle.
  const { entities } = parseSVG('<svg viewBox="0 0 20 20" width="20mm"><path d="M0 0 L0 20 A10 10 0 0 0 0 0 Z"/></svg>');
  assert.deepEqual(entities.map((e) => e.type).sort(), ['arc', 'line']);
  const [l] = entities.filter((e) => e.type === 'line');
  const s = entities.find((e) => e.type === 'arc');
  for (const p of [l.a, l.b]) assert.ok(arcEndpoints(s).some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9), 'the ends meet');
  const mid = arcMidpoint(s);
  assert.ok(mid[0] > l.a[0] + 9, 'the arc bulges to the right');
});

test('nothing to draw gives no curves', () => {
  assert.deepEqual(parseSVG('<svg><text>hi</text></svg>').entities, []);
});

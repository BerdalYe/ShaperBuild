// SVG and DXF drawings: their outlines close into regions to extrude.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import OC from '../../node_modules/replicad-opencascadejs/dist/replicad_single.js';
import ManifoldModule from '../../src/vendor/manifold/manifold.js';
import { Kernel } from '../../src/kernel/kernel.js';
import { parseSVG } from '../../src/core/svg.js';
import { parseDXF } from '../../src/core/dxf.js';

let k;
before(async () => {
  const oc = await OC();
  const mf = await ManifoldModule();
  mf.setup();
  k = new Kernel(oc, mf);
});

const areas = (entities) =>
  k
    .sketchRegions({ id: 's', plane: { origin: [0, 0, 0], normal: [0, 0, 1], xDir: [1, 0, 0] }, entities: entities.map((e, i) => ({ ...e, id: `e${i}` })) })
    .regions.map((r) => r.area)
    .sort((a, b) => b - a);
const svg = (inside) => areas(parseSVG(`<svg viewBox="0 0 100 100" width="100mm">${inside}</svg>`).entities);
const near = (list, want, tol = 1e-3) => {
  assert.equal(list.length, want.length, `${list}`);
  want.forEach((v, i) => assert.ok(Math.abs(list[i] - v) < tol, `${list[i]} != ${v}`));
};

test('SVG: rounded, turned, mirrored and stretched shapes', () => {
  const round = 40 * 20 - (4 - Math.PI) * 25;
  near(svg('<rect x="10" y="10" width="40" height="20" rx="5"/>'), [round]);
  near(svg('<g transform="rotate(33) scale(-1.5 1.5)"><rect width="40" height="20" rx="5"/></g>'), [round * 2.25]);
  near(svg('<g transform="scale(2 1)"><circle cx="20" cy="20" r="10"/></g>'), [Math.PI * 200], 0.01);
  near(svg('<g transform="scale(2 1)"><rect width="40" height="20" rx="5"/></g>'), [round * 2], 0.05);
  near(svg('<path d="M50 10A40 40 0 1 1 49.9999 10Z"/>'), [Math.PI * 1600], 0.01);
  // Lines and an arc that stop just short of each other.
  near(svg('<path d="M10 10L60 10"/><path d="M60 10.0005A19 19 0 0 1 60 50"/><path d="M60 49.9995L10 50L10 10"/>'), [2000 + Math.PI * 200], 0.1);
});

test('DXF: a slot in a block, placed turned, mirrored and stretched', () => {
  const slot = [0, 'LINE', 10, 0, 20, -2, 11, 10, 21, -2, 0, 'ARC', 10, 10, 20, 0, 40, 2, 50, 270, 51, 90, 0, 'LINE', 10, 10, 20, 2, 11, 0, 21, 2, 0, 'ARC', 10, 0, 20, 0, 40, 2, 50, 90, 51, 270];
  const file = (insert) => ['0', 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 2, 'SLOT', 10, 0, 20, 0, ...slot, 0, 'ENDBLK', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', 0, 'INSERT', 2, 'SLOT', ...insert, 0, 'ENDSEC', 0, 'EOF'].join('\n');
  const area = 40 + Math.PI * 4;
  near(areas(parseDXF(file([10, 5, 20, 5])).entities), [area]);
  near(areas(parseDXF(file([10, 5, 20, 5, 50, 30, 41, -3, 42, 3])).entities), [area * 9]);
  near(areas(parseDXF(file([10, 5, 20, 5, 50, 30, 230, -1])).entities), [area]);
  near(areas(parseDXF(file([10, 5, 20, 5, 41, 2, 42, 1])).entities), [area * 2], 0.05);
});

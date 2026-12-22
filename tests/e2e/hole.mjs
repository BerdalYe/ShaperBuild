// End-to-end: the Hole tool — a hole in the middle of a face, screw sizes,
// heads, exact positions, several faces in one go, changing it in History,
// holes in a mesh, and starting the last tool again with Enter.
import assert from 'node:assert/strict';
import { launch, shot } from './harness.mjs';

const { win, errors, close } = await launch();
const step = (msg) => console.log(`• ${msg}`);
const A = (fn, arg) => win.evaluate(fn, arg);
const near = (a, b, tol = 0.05) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);
const at = (p) =>
  A((p) => {
    const a = window.__shaper;
    const s = a.vp.worldToScreen(p);
    const r = a.vp.canvas.getBoundingClientRect();
    return [r.left + s[0], r.top + s[1]];
  }, p);
async function idle() {
  await win.waitForTimeout(120);
  await win.waitForFunction(() => window.__shaper.kernel.busy === 0, null, { timeout: 60000 });
  await win.waitForTimeout(150);
}
async function clickAt(p) {
  const [x, y] = await at(p);
  await win.mouse.move(x, y, { steps: 3 });
  await win.waitForTimeout(80);
  await win.mouse.click(x, y);
  await idle();
}
const vol = (i = 0) =>
  A(async (i) => {
    const a = window.__shaper;
    const r = await a.kernel.call('measure', { items: [{ kind: 'body', id: a.doc.bodies[i].shapeId }] });
    return Math.abs(r.items[0].volume);
  }, i);
const steps = () => A(() => window.__shaper.doc.state.history.map((f) => f.label));
const field = (key) => win.locator(`#tool-panel [data-key="${key}"]`);
const screw = () => win.locator('#tool-panel select').first();
async function type(key, value) {
  await field(key).fill(value);
  await field(key).press('Tab');
  await idle();
}
const SOLID = 60 * 40 * 10;

try {
  await A(async () => {
    const a = window.__shaper;
    a.home.hide();
    const r = await a.kernel.call('primitive', { type: 'box', params: { width: 60, depth: 40, height: 10 } });
    a.cmd.applyResult('Box', r);
    a.vp.setView('iso', { fit: true });
    a.vp.rig.tick(performance.now() + 60000);
  });
  await idle();

  step('select a face, press Hole: a hole in the middle, with a screw size');
  await clickAt([12, 8, 10]);
  assert.equal(await A(() => window.__shaper.selection.list[0].kind), 'face');
  await win.locator('.cb-btn', { hasText: 'Hole' }).click();
  await idle();
  assert.equal(await A(() => window.__shaper.tools.active.holes.length), 1);
  await screw().selectOption('M3');
  await idle();
  assert.equal(await field('diameter').inputValue(), '3.4');
  await win.locator('#tool-panel .chip', { hasText: 'Counterbore' }).click();
  await idle();
  assert.equal(await field('headDiameter').inputValue(), '6.5');
  await shot(win, '110-hole-tool');

  step('typing another diameter keeps the caret and becomes an own size');
  await field('diameter').click();
  await field('diameter').press('Control+a');
  await win.keyboard.type('3.65', { delay: 30 });
  assert.equal(await field('diameter').inputValue(), '3.65');
  await win.waitForTimeout(250);
  assert.equal(await field('diameter').inputValue(), '3.65');
  assert.equal(await screw().inputValue(), 'custom');
  assert.equal(await win.locator('#tool-panel select').count(), 1, 'an own size has no screw to fit');
  await screw().selectOption('M3');
  await idle();

  step('more holes with a click, an exact position, and a click to take one away');
  await clickAt([20, 12, 10]);
  await type('px', '25');
  await type('py', '-15');
  assert.deepEqual(await A(() => window.__shaper.tools.active.holes.map((p) => p.map((v) => +v.toFixed(3)))), [
    [0, 0],
    [25, -15],
  ]);
  await clickAt([-20, 10, 10]);
  assert.equal(await A(() => window.__shaper.tools.active.holes.length), 3);
  await clickAt(await A(() => { const t = window.__shaper.tools.active; const p = t.holes[2]; const f = t.at.frame; return f.o.map((o, i) => o + f.x[i] * p[0] + f.y[i] * p[1]); }));
  assert.equal(await A(() => window.__shaper.tools.active.holes.length), 2);
  await win.mouse.move(400, 700);
  await shot(win, '111-hole-two');
  const one = Math.PI * (3.25 ** 2 * 3.4 + 1.7 ** 2 * 6.6);

  step('a click on another face finishes these and goes on there');
  await clickAt([10, -20, 5]);
  assert.deepEqual(await steps(), ['Box', 'Hole']);
  near(await vol(), SOLID - 2 * one);
  assert.equal(await A(() => window.__shaper.tools.active.holes.length), 1);
  await win.locator('#tool-panel .chip', { hasText: 'Plain' }).click();
  await win.locator('#tool-panel .toggle', { hasText: 'All the way through' }).click();
  await type('depth', '4');
  await win.keyboard.press('Escape');
  assert.equal(await A(() => window.__shaper.tools.activeId), 'select');
  assert.deepEqual(await steps(), ['Box', 'Hole'], 'Esc drops only the holes that were not made yet');

  step('Enter starts the last tool again, Enter makes the hole');
  await win.waitForTimeout(450);
  await A(() => document.activeElement.blur());
  await win.keyboard.press('Enter');
  assert.equal(await A(() => window.__shaper.tools.activeId), 'hole');
  await clickAt([-15, -20, 5]);
  await win.keyboard.press('Enter');
  await idle();
  assert.equal(await A(() => window.__shaper.tools.activeId), 'select');
  assert.deepEqual(await steps(), ['Box', 'Hole', 'Hole']);
  near(await vol(), SOLID - 2 * one - Math.PI * 1.7 ** 2 * 4);

  step('change the holes later in History');
  await A(async () => {
    const a = window.__shaper;
    const f = a.doc.state.history[1];
    const { withParams } = await import('./core/replay.js');
    a.history.replaceStep(f.id, withParams(f, { diameter: 4 }), { label: 'Edit Hole' });
  });
  await win.waitForTimeout(300);
  await A(() => window.__shaper.history.settle());
  await idle();
  near(await vol(), SOLID - 2 * Math.PI * (3.25 ** 2 * 3.4 + 4 * 6.6) - Math.PI * 1.7 ** 2 * 4);

  step('holes in an imported mesh');
  await A(async () => {
    const a = window.__shaper;
    const box = (await a.kernel.call('primitive', { type: 'box', params: { width: 60, depth: 40, height: 10 } })).bodies[0].mesh;
    const r = await a.kernel.call('importMesh', { positions: box.positions, indices: box.indices });
    a.cmd.deleteItems([{ kind: 'body', bodyId: a.doc.bodies[0].id }]);
    a.cmd.applyResult('Import', r);
    a.tools.activate('hole', { force: true });
    a.tools.active.values.kind = 'simple';
    a.tools.active.onParam('kind', 'simple');
    a.tools.active.values.through = true;
    a.tools.active.onParam('through', true);
  });
  await idle();
  await clickAt([12, 8, 10]);
  await clickAt([-12, -8, 10]);
  assert.equal(await A(() => window.__shaper.tools.active.holes.length), 2, 'both clicks are on the same flat side');
  await win.keyboard.press('Enter');
  await idle();
  const v = await vol();
  near(v / (SOLID - 2 * Math.PI * 1.7 ** 2 * 10), 1, 0.002);

  assert.deepEqual(errors, []);
  console.log('\nhole: all steps passed');
} catch (err) {
  await shot(win, '119-hole-failed').catch(() => {});
  console.error('\nFAILED:', err);
  if (errors.length) console.error('page errors:', errors);
  process.exitCode = 1;
} finally {
  await close();
}

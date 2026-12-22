// End-to-end: rounding and cutting corners of a sketch, and offsetting
// connected lines and arcs in one piece.
import assert from 'node:assert/strict';
import { launch, shot } from './harness.mjs';

const { win, errors, close } = await launch();
const step = (msg) => console.log(`• ${msg}`);
const A = (fn, arg) => win.evaluate(fn, arg);
const near = (a, b, tol = 0.05) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);
async function idle() {
  await win.waitForTimeout(120);
  await win.waitForFunction(() => window.__shaper.kernel.busy === 0, null, { timeout: 60000 });
  await win.waitForTimeout(150);
}
// Click a point on the ground.
async function clickAt(p, opts) {
  const [x, y] = await A((p) => {
    const a = window.__shaper;
    const s = a.vp.worldToScreen([p[0], p[1], 0]);
    const r = a.vp.canvas.getBoundingClientRect();
    return [r.left + s[0], r.top + s[1]];
  }, p);
  await win.mouse.move(x, y, { steps: 3 });
  await win.waitForTimeout(80);
  await win.mouse.click(x, y, opts);
  await idle();
}
const field = (key) => win.locator(`#tool-panel [data-key="${key}"]`);
async function type(key, value) {
  await field(key).fill(value);
  await field(key).press('Tab');
  await idle();
}
const sketch = (i = 0) => A((i) => window.__shaper.doc.sketches[i], i);
const types = (sk) => sk.entities.filter((e) => !e.construction).map((e) => e.type).sort().join(' ');
const areas = () =>
  A(async () => {
    const a = window.__shaper;
    const id = a.doc.sketches[0].id;
    await a.ensureRegions([{ kind: 'region', sketchId: id, index: 0 }]);
    return a.regionCache.get(id).data.regions.map((r) => r.area);
  });
const undo = async () => {
  await A(() => window.__shaper.doc.undo());
  await idle();
};

try {
  // A 60 x 40 rectangle with its sizes.
  await A(() => {
    const a = window.__shaper;
    a.home.hide();
    a.settings.corner = { kind: 'round', size: 3 };
    const plane = { origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, 0, 1] };
    const p = [[0, 0], [60, 0], [60, 40], [0, 40]];
    a.cmd.addSketchEntities(
      plane,
      null,
      p.map((q, i) => ({ type: 'line', a: q, b: p[(i + 1) % 4] })),
      'Rectangle',
      [
        { type: 'horizontal', e: '#0' },
        { type: 'vertical', e: '#1' },
        { type: 'horizontal', e: '#2' },
        { type: 'vertical', e: '#3' },
        { type: 'length', e: '#0', value: 60 },
        { type: 'length', e: '#1', value: 40 },
      ],
    );
    a.vp.setView('top', { fit: true });
    a.vp.rig.tick(performance.now() + 60000);
  });
  await idle();

  step('click a corner of the sketch: the bar offers to round it');
  await clickAt([60, 40]);
  assert.equal(await A(() => window.__shaper.selection.list[0]?.kind), 'spoint');
  await win.locator('.cb-btn', { hasText: 'Round corner' }).click();
  await idle();
  assert.equal(await A(() => window.__shaper.tools.active.chosen.length), 1);

  step('more corners: click one, or take all');
  await clickAt([60, 0]);
  assert.equal(await A(() => window.__shaper.tools.active.chosen.length), 2);
  await clickAt([60, 0]);
  assert.equal(await A(() => window.__shaper.tools.active.chosen.length), 1);
  await win.locator('#tool-panel button', { hasText: 'All corners' }).click();
  assert.equal(await A(() => window.__shaper.tools.active.chosen.length), 4);

  step('no room for the size: says so, and nothing is made');
  await type('size', '25');
  assert.match(await win.locator('#tool-panel').innerText(), /no room/i);
  await win.keyboard.press('Enter');
  await idle();
  assert.equal((await sketch()).entities.length, 4);
  await type('size', '8');
  await shot(win, '112-round-corner');
  await field('size').press('Enter');
  await idle();
  let sk = await sketch();
  assert.equal(await A(() => window.__shaper.tools.activeId), 'select');
  assert.equal(types(sk), 'arc arc arc arc line line line line');
  near((await areas())[0], 60 * 40 - (4 - Math.PI) * 64);

  step('the sizes still count from corner to corner, and the radius can change');
  const set = (test, value) =>
    A(
      ([test, value]) => {
        const a = window.__shaper;
        const sk = a.doc.sketches[0];
        const c = sk.constraints.find((c) => c.type === test.type && (!test.value || c.value === test.value));
        return a.cmd.setConstraintValue(sk.id, c.id, value);
      },
      [test, value],
    );
  assert.equal(await set({ type: 'distance', value: 60 }, 80), true);
  await idle();
  near((await areas())[0], 80 * 40 - (4 - Math.PI) * 64);
  assert.equal(await set({ type: 'radius' }, 5), true);
  await idle();
  near((await areas())[0], 80 * 40 - (4 - Math.PI) * 25);
  await A(() => window.__shaper.vp.setView('top', { fit: true }));
  await A(() => window.__shaper.vp.rig.tick(performance.now() + 60000));
  await idle();
  await shot(win, '113-rounded-sizes');

  step('offset takes the whole outline, arcs and all');
  await A(() => {
    const a = window.__shaper;
    a.settings.offsetWhole = true;
    a.selection.clear();
    a.tools.activate('offset');
  });
  await clickAt([(await sketch()).entities[0].a[0] + 30, (await sketch()).entities[0].a[1]]);
  assert.equal(await A(() => window.__shaper.tools.active.curves().length), 8);
  await type('distance', '4');
  await shot(win, '114-offset-outline');
  await field('distance').press('Enter');
  await idle();
  sk = await sketch();
  assert.equal(sk.entities.filter((e) => !e.construction).length, 16);
  const all = await areas();
  assert.equal(all.length, 2, 'the shape, and the band around it');
  near(all[0] + all[1], 88 * 48 - (4 - Math.PI) * 81, 0.1);
  await undo();

  step('inwards past the rounding: sharp corners; too far: says so');
  await A(() => {
    const a = window.__shaper;
    a.selection.set([{ kind: 'curve', sketchId: a.doc.sketches[0].id, entityId: a.doc.sketches[0].entities[0].id }]);
    a.tools.activate('offset');
  });
  await type('distance', '-30');
  await field('distance').press('Enter');
  await idle();
  assert.equal(await A(() => window.__shaper.tools.activeId), 'offset', 'still open');
  await type('distance', '-7');
  await field('distance').press('Enter');
  await idle();
  sk = await sketch();
  assert.equal(types(sk), 'arc arc arc arc ' + Array(8).fill('line').join(' '));
  await undo();

  step('cut a corner off, between two selected lines');
  await undo(); // radius
  await undo(); // width
  await undo(); // rounding
  assert.equal((await sketch()).entities.length, 4);
  await A(() => {
    const a = window.__shaper;
    const s = a.doc.sketches[0];
    a.selection.set([0, 1].map((i) => ({ kind: 'curve', sketchId: s.id, entityId: s.entities[i].id })));
  });
  await win.locator('.cb-btn', { hasText: 'Round corner' }).click();
  await idle();
  await win.locator('#tool-panel .chip', { hasText: 'Cut off' }).click();
  await type('size', '10');
  await win.locator('#tool-panel .btn.primary').click();
  await idle();
  assert.equal(types(await sketch()), 'line line line line line');
  near((await areas())[0], 60 * 40 - 50);

  assert.deepEqual(errors, [], 'no errors in the window');
  console.log('sketching: all steps passed');
} catch (err) {
  console.error(err);
  console.error(errors);
  await shot(win, 'sketching-fail').catch(() => {});
  process.exitCode = 1;
} finally {
  await close();
}

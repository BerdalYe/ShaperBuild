// End-to-end: things that went wrong once and must stay right — saving
// while working, damaged files, double presses, box selection, measuring
// curves, copies, the section arrow, and starting again after a crash.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch, shot, waitForReady, OUT } from './harness.mjs';

const dir = fs.mkdtempSync(path.join(OUT, 'fixes-'));
const profile = fs.mkdtempSync(path.join(OUT, 'profile-'));
const { win, errors, close, app } = await launch({ userData: profile });
const step = (msg) => console.log(`• ${msg}`);
const A = (fn, arg) => win.evaluate(fn, arg);
async function idle() {
  await win.waitForTimeout(120);
  await win.waitForFunction(() => window.__shaper.kernel.busy === 0, null, { timeout: 60000 });
  await win.waitForTimeout(150);
}
const at = (p) =>
  A((p) => {
    const a = window.__shaper;
    const s = a.vp.worldToScreen(p);
    const r = a.vp.canvas.getBoundingClientRect();
    return [r.left + s[0], r.top + s[1]];
  }, p);
async function clickAt(p, opts) {
  const [x, y] = await at(p);
  await win.mouse.move(x, y, { steps: 3 });
  await win.waitForTimeout(80);
  await win.mouse.click(x, y, opts);
  await idle();
}
async function drag(from, to) {
  await win.mouse.move(...from, { steps: 2 });
  await win.waitForTimeout(80);
  await win.mouse.down();
  await win.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await win.mouse.move(...to, { steps: 4 });
  await win.waitForTimeout(80);
  await win.mouse.up();
  await idle();
}
const view = (dir = 'iso') =>
  A((dir) => {
    window.__shaper.vp.setView(dir, { fit: true });
    window.__shaper.vp.rig.tick(performance.now() + 60000);
  }, dir);
const box = (size) =>
  A(async ([width, depth, height]) => {
    const a = window.__shaper;
    a.cmd.applyResult('Box', await a.kernel.call('primitive', { type: 'box', params: { width, depth, height } }));
  }, size);
const count = () => A(() => window.__shaper.doc.bodies.length);
const fresh = async () => {
  await A(async () => {
    const a = window.__shaper;
    a.doc.markSaved();
    await a.files.newDesign();
    a.home.hide();
    a.settings.selectFilter = 'all';
  });
  await idle();
};

try {
  await A(() => window.__shaper.home.hide());
  await box([30, 20, 10]);
  await view();

  step('a change made while the file is being written stays unsaved');
  const file = path.join(dir, 'Part.shaperbuild');
  const r = await A(async (file) => {
    const a = window.__shaper;
    a.files.cloud = { id: 'x', updatedAt: 'y' };
    const saving = a.files.save({ path: file });
    const id = a.doc.bodies[0].id;
    a.doc.apply('Rename', (d) => d.updateBody(id, { name: 'Changed later' }));
    const ok = await saving;
    const out = { ok, dirty: a.doc.dirty, cloud: a.files.cloud, path: a.files.path };
    await a.files.save();
    out.after = a.doc.dirty;
    return out;
  }, file);
  assert.deepEqual(r, { ok: true, dirty: true, cloud: null, path: file, after: false });
  assert.deepEqual(fs.readdirSync(dir), ['Part.shaperbuild'], 'no half-written files are left');

  step('a damaged file leaves the open design alone');
  const whole = fs.readFileSync(file);
  for (const bytes of [[1, 2, 3], [...whole.subarray(0, whole.length >> 1)], [...Buffer.from('{"format":"other"}')]]) {
    const res = await A(async (bytes) => {
      const a = window.__shaper;
      const ok = await a.files.loadProject(new Uint8Array(bytes), null, 'Broken.shaperbuild');
      return { ok, bodies: a.doc.bodies.map((b) => b.name), path: a.files.path };
    }, bytes);
    assert.deepEqual(res, { ok: false, bodies: ['Changed later'], path: file });
  }
  await idle();
  assert.ok(await A(async () => !!(await window.__shaper.kernel.call('measure', { items: [{ kind: 'body', id: window.__shaper.doc.bodies[0].shapeId }] }))), 'its shapes still work');

  step('a dropped file knows where it lives on disk');
  await A(() => {
    const el = document.createElement('input');
    el.type = 'file';
    el.id = 'test-file';
    document.body.append(el);
  });
  await win.locator('#test-file').setInputFiles(file);
  assert.equal(await A(() => window.native.pathOf(document.querySelector('#test-file').files[0])), file);
  await A(() => document.querySelector('#test-file').remove());

  step('pictures show the design without selection colours');
  const same = await A(() => {
    const a = window.__shaper;
    const pic = () => {
      const c = a.vp.capture({ width: 320, height: 200 });
      return typeof c === 'string' ? c : c.toDataURL();
    };
    a.selection.clear();
    const plain = pic();
    a.selection.set([{ kind: 'body', bodyId: a.doc.bodies[0].id }]);
    const picked = pic();
    return plain === picked && !!a.vp.bodyViews.get(a.doc.bodies[0].id).highlight;
  });
  assert.ok(same);

  step('Fillet: a second edge can be clicked while the preview is showing');
  await A(() => {
    window.__shaper.selection.clear();
    window.__shaper.tools.activate('fillet');
  });
  await clickAt([-15, -10, 5]);
  await clickAt([15, -10, 5]);
  assert.equal(await A(() => window.__shaper.tools.active.slots[0].items.length), 2);
  await shot(win, '115-fillet-two');

  step('Enter twice makes it once');
  const had = await A(() => window.__shaper.doc.state.history.length);
  await A(() => {
    const tool = window.__shaper.tools.active;
    tool.apply();
    tool.apply();
  });
  await idle();
  assert.equal(await A(() => window.__shaper.doc.state.history.length), had + 1);

  step('a double-click places one shape');
  await fresh();
  await view();
  await A(() => window.__shaper.tools.activate('cylinder'));
  const spot = await at([5, 5, 0]);
  await win.mouse.move(...spot, { steps: 3 });
  await win.mouse.dblclick(...spot);
  await idle();
  assert.equal(await count(), 1);
  await win.keyboard.press('Escape');

  step('box selection takes edges it crosses');
  await fresh();
  await box([40, 40, 20]);
  await view('top');
  await A(() => (window.__shaper.settings.selectFilter = 'edges'));
  // Right to left over the middle of the right-hand side: touches, but holds
  // no end of any edge.
  await drag(await at([30, 5, 20]), await at([15, -5, 20]));
  const picked = await A(() => window.__shaper.selection.list.map((it) => it.kind));
  assert.ok(picked.length > 0 && picked.every((k) => k === 'edge'), `${picked}`);
  await A(() => (window.__shaper.settings.selectFilter = 'all'));

  step('Measure tells the length of a sketch curve');
  await fresh();
  await A(() => {
    const a = window.__shaper;
    a.cmd.addSketchEntities({ origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, 0, 1] }, null, [
      { type: 'line', a: [0, 0], b: [30, 40] },
      { type: 'circle', c: [60, 0], r: 10 },
    ]);
  });
  await view('top');
  await A(() => window.__shaper.tools.activate('measure'));
  await clickAt([15, 20, 0]);
  assert.match(await win.locator('#tool-panel').innerText(), /50(\.0+)?\s*mm/);
  await win.keyboard.press('Escape');

  step('the section arrow moves the cut');
  await fresh();
  await box([40, 40, 40]);
  await view('front');
  await A(() => window.__shaper.tools.activate('section'));
  await idle();
  const before = await A(() => ({ offset: window.__shaper.tools.active.state.offset, at: window.__shaper.tools.active.arrowAt }));
  const tip = await at(before.at);
  await drag([tip[0], tip[1] - 30], [tip[0], tip[1] - 90]);
  const after = await A(() => window.__shaper.tools.active.state.offset);
  assert.ok(after > before.offset + 1, `${before.offset} -> ${after}`);
  await A(() => {
    window.__shaper.tools.activate('select');
    window.__shaper.setSection({ enabled: false });
  });

  step('Duplicate hands the copy to Move');
  await view();
  await A(async () => {
    const a = window.__shaper;
    a.selection.set([{ kind: 'body', bodyId: a.doc.bodies[0].id }]);
    await a.cmd.duplicate();
  });
  await idle();
  assert.equal(await count(), 2);
  assert.equal(await A(() => window.__shaper.tools.activeId), 'move');
  assert.deepEqual(await A(() => window.__shaper.tools.active.slots[0].items.map((it) => it.bodyId)), [await A(() => window.__shaper.doc.bodies[1].id)]);
  await win.keyboard.press('Escape');

  step('the bar at the bottom makes way for a tool, and comes back after it');
  await fresh();
  await box([20, 20, 20]);
  const bar = () => A(() => !document.getElementById('context-bar').hidden);
  await A(() => window.__shaper.selection.set([{ kind: 'body', bodyId: window.__shaper.doc.bodies[0].id }]));
  assert.equal(await bar(), true);
  await A(() => window.__shaper.tools.activate('move', { force: true }));
  assert.equal(await bar(), false);
  await A(() => window.__shaper.tools.cancel());
  assert.equal(await bar(), true);

  step('undo while shapes of a sketch are being found shows the right ones');
  await fresh();
  const areas = await A(async () => {
    const a = window.__shaper;
    const plane = { origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, 0, 1] };
    const id = a.cmd.addSketchEntities(plane, null, [{ type: 'circle', c: [0, 0], r: 10 }]);
    const want = [{ kind: 'region', sketchId: id, index: 0 }];
    await a.ensureRegions(want);
    a.doc.apply('Edit', (d) => d.updateSketch(id, (s) => ({ entities: [{ ...s.entities[0], r: 20 }] })));
    const p = a.ensureRegions(want);
    a.doc.undo();
    await Promise.all([p, a.ensureRegions(want)]);
    await new Promise((r) => setTimeout(r, 300));
    await a.ensureRegions(want);
    return a.regionCache.get(id).data.regions.map((r) => Math.round(r.area));
  });
  assert.deepEqual(areas, [Math.round(Math.PI * 100)]);

  assert.deepEqual(errors, [], 'no errors in the window');

  step('the geometry engine stops: ShaperBuild says so and brings the work back');
  await fresh();
  await box([12, 12, 12]);
  await A(async () => {
    const a = window.__shaper;
    await a.files.autosave();
    a.kernel.call('primitive', { type: 'box', params: { width: 1, depth: 1, height: 1 } }).catch((e) => (window.name = e.message));
    a.kernel.worker.onerror({ message: 'test' });
  });
  await win.waitForSelector('.modal');
  assert.match(await win.locator('.modal').innerText(), /geometry engine stopped/);
  assert.match(await A(() => window.name), /stopped working/);
  await win.locator('.modal .btn.primary').click();
  await win.waitForFunction(() => /Recover unsaved work/.test(document.querySelector('.modal')?.innerText || ''), null, { timeout: 90000 });
  await win.locator('.modal .btn.primary').click();
  await waitForReady(win);
  assert.equal(await count(), 1);

  step('the window itself stops: it starts again and offers the work');
  await A(() => window.__shaper.files.autosave());
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
  // (The test driver has lost its page now, so ask through the main process.)
  const text = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(`document.querySelector('.modal')?.innerText || ''`).catch(() => ''));
  let seen = '';
  for (let i = 0; i < 90 && !/Recover unsaved work/.test(seen); i++) {
    await new Promise((r) => setTimeout(r, 700));
    seen = await Promise.race([text(), new Promise((r) => setTimeout(() => r(''), 3000))]);
  }
  assert.match(seen, /Recover unsaved work/);

  console.log('\nfixes: all steps passed');
} catch (err) {
  await shot(win, '119-fixes-failed').catch(() => {});
  console.error('\nFAILED:', err);
  if (errors.length) console.error('page errors:', errors);
  process.exitCode = 1;
} finally {
  await close();
  fs.rmSync(dir, { recursive: true, force: true });
}

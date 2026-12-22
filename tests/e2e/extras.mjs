// End-to-end: project edges, draft, autosave + recovery, window state.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch, shot, waitForReady, OUT } from './harness.mjs';

const step = (msg) => console.log(`• ${msg}`);
const profile = fs.mkdtempSync(path.join(OUT, 'profile-extras-'));
let { win, errors, close, app } = await launch({ userData: profile });
const A = (fn, arg) => win.evaluate(fn, arg);
const idle = async () => {
  await win.waitForFunction(() => window.__shaper.kernel.busy === 0, null, { timeout: 60000 });
  await win.waitForTimeout(150);
};

try {
  await A(() => window.__shaper.home.hide());
  await A(async () => {
    const a = window.__shaper;
    const r = await a.kernel.call('primitive', { type: 'cylinder', params: { radius: 10, height: 20 } });
    a.cmd.applyResult('Cylinder', r);
    const b = await a.kernel.call('primitive', { type: 'box', params: { width: 20, depth: 20, height: 10 }, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 40, 0, 0, 1] });
    a.cmd.applyResult('Box', b);
    a.vp.fit();
  });
  await idle();

  step('project the cylinder top edge (a circle) and a box edge onto the ground');
  const sel = await A(() => {
    const a = window.__shaper;
    const [cyl, box] = a.doc.bodies;
    const ce = a.bodyMesh(cyl.id).edgeInfo.findIndex((e) => e.type === 'circle' && e.center[2] > 19);
    const be = a.bodyMesh(box.id).edgeInfo.findIndex((e) => e.type === 'line' && e.a[2] > 9 && e.b[2] > 9);
    a.selection.set([
      { kind: 'edge', bodyId: cyl.id, index: ce, shapeId: cyl.shapeId },
      { kind: 'edge', bodyId: box.id, index: be, shapeId: box.shapeId },
    ]);
    a.tools.activate('project');
    return [ce, be];
  });
  assert.ok(sel.every((i) => i >= 0));
  await win.waitForTimeout(200);
  await win.locator('#tool-panel .btn.primary').click();
  await idle();
  const sk = await A(() => JSON.parse(JSON.stringify(window.__shaper.doc.sketches.at(-1))));
  assert.deepEqual(sk.entities.map((e) => e.type).sort(), ['circle', 'line']);
  const circle = sk.entities.find((e) => e.type === 'circle');
  assert.ok(Math.abs(circle.r - 10) < 1e-6 && Math.abs(circle.c[0]) < 1e-6);
  assert.deepEqual(sk.plane.normal, [0, 0, 1]);

  step('draft the four sides of the box by 5°');
  await A(() => {
    const a = window.__shaper;
    const box = a.doc.bodies[1];
    const sides = a.bodyMesh(box.id).faceInfo.map((f, i) => ({ f, i })).filter(({ f }) => f.type === 'plane' && Math.abs(f.normal[2]) < 0.01);
    a.selection.set(sides.map(({ i }) => ({ kind: 'face', bodyId: box.id, index: i, shapeId: box.shapeId })));
    a.tools.activate('draft');
  });
  await idle();
  await win.waitForTimeout(300);
  await win.locator('#tool-panel .btn.primary').click();
  await idle();
  const v = await A(async () => {
    const a = window.__shaper;
    const r = await a.kernel.call('measure', { items: [{ kind: 'body', id: a.doc.bodies[1].shapeId }] });
    return r.items[0].volume;
  });
  assert.ok(v < 4000 && v > 3000, `draft volume ${v}`);
  await shot(win, '50-project-draft');

  step('autosave writes a recovery copy; a crash offers to restore it');
  await A(() => window.__shaper.files.autosave());
  assert.ok(fs.existsSync(path.join(profile, 'recovery.shaperbuild')));
  // Simulate a crash: kill the process without closing the window.
  app.process().kill('SIGKILL');
  await new Promise((r) => setTimeout(r, 1500));
  // The app reports ready only after the recovery question is answered.
  ({ win, errors, close, app } = await launch({ userData: profile, waitReady: false }));
  await win.waitForSelector('.modal', { timeout: 90000 });
  assert.match(await win.locator('.modal').innerText(), /Recover unsaved work/);
  await win.locator('.modal .btn.primary').click();
  await waitForReady(win);
  await win.waitForFunction(() => window.__shaper.doc.bodies.length === 2, null, { timeout: 60000 });
  assert.equal(await A(() => window.__shaper.doc.dirty), true);
  assert.ok(fs.existsSync(path.join(profile, 'recovery.shaperbuild')), 'the copy stays until the design is saved, in case it closes again');

  step('window size is remembered');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 30, y: 40, width: 1200, height: 760 }));
  await new Promise((r) => setTimeout(r, 800));
  await close();
  ({ win, errors, close, app } = await launch({ userData: profile }));
  const b = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  assert.equal(b.width, 1200);
  assert.equal(b.height, 760);

  step('subtract keeps the big body even when the small one was picked first; Swap turns it round');
  await A(async () => {
    const a = window.__shaper;
    a.doc.markSaved();
    await a.files.newDesign();
  });
  await A(async () => {
    const a = window.__shaper;
    a.home.hide();
    await a.ai.run('add_shape', { shape: 'box', width: 60, depth: 40, height: 20, position: [0, 0, 0] });
    await a.ai.run('add_shape', { shape: 'cylinder', radius: 10, height: 40, position: [0, 0, -10] });
    a.vp.fit(a.vp.contentBox());
  });
  await idle();
  await win.waitForTimeout(400);
  const at = (p) =>
    A((p) => {
      const a = window.__shaper;
      const s = a.vp.worldToScreen(p);
      const r = a.vp.canvas.getBoundingClientRect();
      return [r.left + s[0], r.top + s[1]];
    }, p);
  const [boxId, cylId] = await A(() => window.__shaper.doc.bodies.slice(-2).map((b) => b.id));
  await win.mouse.dblclick(...(await at([0, 0, 30]))); // the cylinder first
  await win.waitForTimeout(300);
  await win.mouse.dblclick(...(await at([25, -15, 20])));
  await win.waitForTimeout(300);
  assert.deepEqual(await A(() => window.__shaper.selection.list.map((it) => it.bodyId)), [cylId, boxId]);
  await win.locator('#context-bar button', { hasText: 'Subtract' }).click();
  const keep = () => A(() => window.__shaper.tools.active.slots.map((s) => s.items.map((it) => it.bodyId)));
  assert.deepEqual(await keep(), [[boxId], [cylId]], 'the box is kept, the cylinder cuts');
  await win.locator('#tool-panel button', { hasText: 'Swap' }).click();
  assert.deepEqual(await keep(), [[cylId], [boxId]]);
  await win.locator('#tool-panel button', { hasText: 'Swap' }).click();
  await win.keyboard.press('Enter');
  await idle();
  const left = await A(async () => {
    const a = window.__shaper;
    return Promise.all(a.doc.bodies.map(async (b) => (await a.kernel.call('measure', { items: [{ kind: 'body', id: b.shapeId }] })).items[0].volume));
  });
  assert.equal(left.length, 1);
  assert.ok(Math.abs(left[0] - (60 * 40 * 20 - Math.PI * 100 * 20)) < 1, `a box with a hole: ${left[0]}`);

  step('a mesh becomes a solid body: offered on import, from a tool that needs a solid, and found by searching');
  await A(async () => {
    const a = window.__shaper;
    a.doc.markSaved();
    await a.files.newDesign();
    a.home.hide();
  });
  // An STL of a 30 x 20 x 10 block, made by the app itself.
  const stl = await A(async () => {
    const a = window.__shaper;
    const r = await a.kernel.call('primitive', { type: 'box', params: { width: 30, depth: 20, height: 10 } });
    const { parts } = await a.kernel.call('exportMeshes', { ids: [r.bodies[0].id] });
    const { writeSTL } = await import('./core/formats.js');
    return [...writeSTL(parts, { binary: true })];
  });
  await A(async (bytes) => window.__shaper.files.openData('block.stl', new Uint8Array(bytes), null), stl);
  await idle();
  assert.equal(await A(() => window.__shaper.doc.bodies.at(-1).kind), 'mesh');
  const offer = win.locator('.toast .toast-action', { hasText: 'Convert to solid' });
  assert.equal(await offer.count(), 1, 'the import message offers to convert');
  // Fillet needs edges, which a mesh has none of: clicking it says why and offers the fix.
  await A(() => document.querySelectorAll('.toast').forEach((el) => el.remove()));
  await A(() => window.__shaper.tools.activate('fillet'));
  await win.mouse.click(...(await at([0, 0, 10])));
  await win.waitForSelector('.toast:has-text("is a mesh")');
  await win.locator('.toast .toast-action', { hasText: 'Convert to solid' }).click();
  await win.waitForFunction(() => window.__shaper.doc.bodies.at(-1).kind === 'solid', null, { timeout: 30000 });
  await idle();
  assert.equal(await A(() => window.__shaper.tools.activeId), 'fillet', 'still in the Fillet tool, ready to pick edges');
  await win.keyboard.press('Escape');
  // Searching in your own words finds it.
  for (const words of ['body', 'make solid']) {
    await win.keyboard.press('Control+k');
    await win.keyboard.type(words);
    await win.waitForTimeout(200);
    const found = await win.locator('.ts-results').innerText();
    assert.ok(/Mesh → Solid/.test(found), `"${words}" finds Mesh → Solid: ${found.slice(0, 200)}`);
    await win.keyboard.press('Escape');
  }

  step('the drop hint shows only for files from outside, and never stays behind');
  const hintAfter = (kind) =>
    win.evaluate((kind) => {
      const fire = (type, files) => {
        const dt = new DataTransfer();
        if (files) dt.items.add(new File(['x'], 'part.stl'));
        else dt.setData('text/plain', 'row');
        window.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
      };
      if (kind === 'inside') fire('dragstart', false);
      fire('dragover', true);
      const shown = !!document.querySelector('.drop-hint');
      if (kind === 'inside') fire('dragend', false);
      return shown;
    }, kind);
  assert.equal(await hintAfter('outside'), true, 'a file dragged in shows the hint');
  await win.waitForFunction(() => !document.querySelector('.drop-hint'), null, { timeout: 3000 });
  assert.equal(await hintAfter('inside'), false, 'dragging a picture inside the app does not');

  assert.deepEqual(errors, [], `renderer errors:\n${errors.join('\n')}`);
  console.log('\nextras: all steps passed');
} catch (err) {
  await shot(win, 'zz-extras-failure').catch(() => {});
  console.error('\nextras FAILED:', err.stack || err.message);
  if (errors.length) console.error('renderer errors:\n' + errors.join('\n'));
  process.exitCode = 1;
} finally {
  await close();
}

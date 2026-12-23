// End-to-end: what the web version does in place of the desktop shell:
// designs kept on the device, files in and out, no internet, newer versions
// and accounts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { OUT, ROOT } from './harness.mjs';
import { site, openPage } from './webharness.mjs';
import { fakeSupabase } from './fakesupabase.mjs';

fs.mkdirSync(OUT, { recursive: true });
const step = (msg) => console.log(`• ${msg}`);
const PASS = `pw-${Date.now().toString(36)}`; // for the stand-in server only
const supa = await fakeSupabase();
const web = await site({ cloud: supa });
const T = await openPage(web.url, 'ipad');
const failed = async (err) => {
  console.error('\nweb FAILED:', err, T.errors.join('\n'));
  await T.shot('failed').catch(() => {});
  process.exit(1);
};
const { page, app, press } = T;
const cards = () => page.locator('.home-main .recent-card[data-path], .recent-card[data-path]').count();
const button = (text) => press(page.locator('.modal .btn', { hasText: text }).first());
const addBox = (name) => app((a, n) => a.ai.run('add_shape', { shape: 'box', width: 30, depth: 20, height: 10, name: n }), name);

try {
  step('a new design is saved on the device and shows on the home screen');
  await app((a) => a.home.hide());
  await addBox('Block');
  await press('#btn-save');
  await page.locator('.modal input[type=text]').fill('Bracket / v1');
  await button('Save');
  await page.waitForFunction(() => !window.__shaper.doc.dirty);
  assert.equal(await app((a) => a.files.name), 'Bracket v1', 'characters files can’t have are left out');
  await addBox('Second');
  await press('#btn-save');
  await page.waitForFunction(() => !window.__shaper.doc.dirty);
  assert.equal(await page.locator('.modal').count(), 0, 'saving again does not ask');
  await app((a) => a.home.show());
  await page.waitForSelector('.recent-card[data-path]');
  assert.equal(await cards(), 1);

  step('it is still there after the page is closed, with its earlier version');
  await page.reload();
  await T.ready();
  await press('.recent-card[data-path]');
  await page.waitForFunction(() => window.__shaper.doc.bodies.length === 2);
  const versions = await page.evaluate(async () => (await window.native.listVersions(window.__shaper.files.path)).length);
  assert.equal(versions, 1);

  step('the same name asks before replacing; a copy, a new name and deleting work');
  await app((a) => a.files.newDesign());
  await addBox('Other');
  await press('#btn-save');
  await page.locator('.modal input[type=text]').fill('Bracket v1');
  await button('Save');
  await page.locator('.modal-head', { hasText: 'Replace it?' }).waitFor();
  await button('Use another name');
  await page.locator('.modal input[type=text]').fill('Other part');
  await button('Save');
  await page.waitForFunction(() => window.__shaper.files.name === 'Other part' && !window.__shaper.doc.dirty);
  await app((a) => a.files.newDesign());
  await app((a) => a.home.show());
  await page.waitForFunction(() => document.querySelectorAll('.recent-card[data-path]').length === 2);
  const card = (name) => page.locator('.recent-card[data-path]', { hasText: name });
  const cardMenu = async (name, item) => {
    await press(card(name).first().locator('.rc-more'));
    await press(page.locator('.menu button', { hasText: item }));
  };
  await cardMenu('Other part', 'Duplicate');
  await page.waitForFunction(() => document.querySelectorAll('.recent-card[data-path]').length === 3);
  await cardMenu('Other part copy', 'Rename');
  await page.locator('.modal input').fill('Third');
  await button('Rename');
  await card('Third').waitFor();
  const download = page.waitForEvent('download');
  await cardMenu('Third', 'Save a copy as a file');
  assert.equal((await download).suggestedFilename(), 'Third.shaperbuild');
  const file = path.join(OUT, 'Third.shaperbuild');
  await (await download).saveAs(file);
  await cardMenu('Third', 'Delete');
  await button('Delete');
  await page.waitForFunction(() => document.querySelectorAll('.recent-card[data-path]').length === 2);

  step('designs can still be read and saved after the browser closed the storage');
  const again = await page.evaluate(async () => {
    const { database } = await import('./platform/database.js');
    const open = indexedDB.open.bind(indexedDB);
    const opened = [];
    indexedDB.open = (...a) => {
      const req = open(...a);
      req.addEventListener('success', () => opened.push(req.result));
      return req;
    };
    const db = await database('test');
    const design = { path: 'device:/A.shaperbuild', bytes: new Uint8Array([1, 2, 3]), time: 5 };
    opened.at(-1).close();
    await db.put('files', design);
    opened.at(-1).close();
    const got = [await db.times(), [...(await db.get('files', design.path)).bytes]];
    indexedDB.open = open;
    opened.at(-1).close();
    indexedDB.deleteDatabase('test');
    return [...got, opened.length];
  });
  assert.deepEqual(again, [[['device:/A.shaperbuild', 5]], [1, 2, 3], 3]);

  step('the licences can be read');
  await app((a) => void a.dialogs.licences());
  for (const name of await page.locator('.lic-row b').allTextContents()) {
    await press(page.locator('.lic-row', { hasText: name }));
    await page.waitForFunction(() => document.querySelector('.lic-row.on') && document.querySelector('.lic-text').textContent.length > 60);
    if (!name.startsWith('fflate')) assert.match(await page.locator('.lic-text').textContent(), /licen[sc]e/i, name);
  }
  await button('Close');

  step('files come in through the file picker');
  const pick = async (what, files) => {
    const chooser = page.waitForEvent('filechooser');
    await app(what);
    await (await chooser).setFiles(files);
  };
  await pick((a) => void a.files.openDialog(), file);
  await page.waitForFunction(() => window.__shaper.doc.bodies.length === 1 && window.__shaper.home.el.hidden);
  assert.equal(await app((a) => a.doc.bodies[0].name), 'Other');

  step('a print file and a 2D drawing go out as downloads');
  const saved = async (what, name) => {
    const d = page.waitForEvent('download');
    await app(what);
    const out = path.join(OUT, `web-${name}`);
    await (await d).saveAs(out);
    return fs.readFileSync(out);
  };
  const stl = await saved((a) => void a.files.exportDialog('stl'), 'part.stl');
  assert.ok(stl.length === 84 + 50 * stl.readUInt32LE(80), 'a whole STL file');
  assert.equal(await page.locator('.toast', { hasText: /Exported|Saved/ }).count(), 1, 'one message about it');
  await pick((a) => void a.files.importDialog(), path.join(OUT, 'web-part.stl'));
  await page.waitForFunction(() => window.__shaper.doc.bodies.length === 2);
  const pdf = await page.evaluate(async () => {
    const bytes = await window.native.drawingPDF({ svg: '<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210"><rect x="20" y="20" width="100" height="50" fill="none" stroke="black"/></svg>', width: 297, height: 210 });
    return new TextDecoder('latin1').decode(bytes);
  });
  assert.match(pdf.slice(0, 900), /^%PDF-1\./);
  assert.match(pdf.slice(0, 900), /MediaBox \[0 0 841\.89 595\.276\]/);

  step('unsaved work is offered again after the page was closed in the background');
  await app((a) => void a.files.newDesign());
  await button('Don');
  await page.waitForFunction(() => !window.__shaper.doc.bodies.length);
  await addBox('Unsaved');
  await app((a) => a.files.autosave());
  await page.evaluate(() => window.native.reloading());
  await page.reload();
  await page.locator('.modal').waitFor();
  await press('.modal .btn.primary');
  await T.ready();
  await page.waitForFunction(() => window.__shaper.doc.bodies.some((b) => b.name === 'Unsaved'));

  step('an account: sign up, save to the cloud, open it again');
  await app((a) => a.home.show());
  await press('.acct-btn');
  await press(page.locator('.acct-links .link-btn', { hasText: 'Create an account' }));
  assert.equal(await page.locator('.acct-google').count(), 0, 'Google sign-in is for the desktop app');
  await page.locator('.acct-form input[type=email]').fill('maker@example.com');
  await page.locator('.acct-form input[type=password]').fill(PASS);
  await press('.acct-submit');
  await page.waitForFunction(() => /maker@example\.com/.test(document.querySelector('.acct-btn')?.textContent || ''));
  await app((a) => a.home.hide());
  assert.equal(await app((a) => a.files.saveToCloud()), true);
  assert.equal(supa.rows.size, 1);
  await app((a) => a.home.show());
  await press('.cloud-card');
  await page.waitForFunction(() => window.__shaper.home.el.hidden && window.__shaper.files.cloud);

  step('without internet everything but the cloud still works');
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
  await T.context.setOffline(true);
  web.close();
  await page.reload();
  await T.ready();
  await addBox('Offline');
  await page.waitForFunction(() => window.__shaper.doc.bodies.some((b) => b.name === 'Offline'));
  assert.match(await page.evaluate(() => document.fonts.ready.then(() => getComputedStyle(document.body).fontFamily)), /Inter/);
  await T.context.setOffline(false);
  // (The account server can't be reached: the browser says so in its console.)
  const errors = T.errors.filter((e) => !/ERR_FAILED \S*\/account\//.test(e));
  assert.deepEqual(errors, []);
  await T.close();
} catch (err) {
  await failed(err);
}

step('a newer version waits for “Restart to update”, and the open design stays open');
{
  const web = await site();
  const T = await openPage(web.url, 'tall');
  await T.page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
  await T.page.reload();
  await T.ready();
  await T.app(async (a) => {
    a.home.hide();
    await a.ai.run('add_shape', { shape: 'box', width: 10, depth: 10, height: 10, name: 'Stays' });
  });
  // The next version: one text is different.
  const app = path.join(web.dir, 'app.js');
  fs.writeFileSync(app, `${fs.readFileSync(app, 'utf8')}\nglobalThis.__next = true;\n`);
  const sw = path.join(web.dir, 'sw.js');
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace(/const VERSION = "([^"]*)"/, 'const VERSION = "$1-next"'));
  await T.app((a) => a.updates.check());
  await T.page.waitForSelector('#update-pill.restart');
  assert.equal(await T.page.evaluate(() => globalThis.__next), undefined);
  await T.shot('update');
  await Promise.all([T.page.waitForEvent('load'), T.press('#update-pill')]);
  await T.ready();
  assert.equal(await T.page.evaluate(() => globalThis.__next), true);
  assert.deepEqual(await T.app((a) => a.doc.bodies.map((b) => b.name)), ['Stays']);
  assert.equal(await T.page.evaluate(async () => (await caches.keys()).length), 1, 'the old files are gone');
  assert.deepEqual(T.errors, []);
  await T.close();
  web.close();
}

step('every file of the web version is there, and none points outside it');
{
  const dir = path.join(OUT, `web-android-${process.pid}`);
  execFileSync(process.execPath, [path.join(ROOT, 'tools/build-web.mjs'), '--android', '--out', dir]);
  assert.ok(!fs.existsSync(path.join(dir, 'sw.js')), 'the Android app has its files already');
  for (const f of fs.readdirSync(dir, { recursive: true })) {
    if (!/\.(js|mjs|html|css)$/.test(f)) continue;
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.doesNotMatch(text, /['"(]\/(node_modules|src)\//, f);
    if (/\.m?js$/.test(f)) for (const [, from] of text.matchAll(/^\s*(?:import|export)\b[^'";]*?from\s*'(\.[^']+)'/gm)) assert.ok(fs.existsSync(path.join(dir, path.dirname(f), from)), `${f} → ${from}`);
  }
}
supa.close?.();
console.log('\nWeb: all passed');
process.exit(0);

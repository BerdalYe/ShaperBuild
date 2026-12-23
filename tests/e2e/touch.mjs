// End-to-end: the web version on a phone and a tablet, used with fingers only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OUT } from './harness.mjs';
import { site, openPage } from './webharness.mjs';

fs.mkdirSync(OUT, { recursive: true });
const web = await site();
const selected = (T) => T.app((a) => a.selection.list.map((s) => s.kind));
const bodies = (T) => T.app((a) => a.doc.bodies.length);
const camera = (T) => T.app((a) => JSON.stringify(a.vp.rig.toJSON()));
const done = '.touch-actions .touch-btn.primary';

// Two bodies side by side, seen from a corner.
async function twoBodies(T) {
  await T.app(async (a) => {
    a.home.hide();
    await a.ai.run('add_shape', { shape: 'box', width: 40, depth: 30, height: 20, position: [0, 0, 0], name: 'Box' });
    await a.ai.run('add_shape', { shape: 'cylinder', radius: 8, height: 34, position: [40, 0, 0], name: 'Post' });
    a.vp.setView('iso', { fit: true });
  });
  await T.wait(900);
}

// Nothing sticks out sideways, and what can be pressed is big enough.
async function layout(T, where) {
  const bad = await T.page.evaluate(() => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} px wide`);
    for (const el of document.querySelectorAll('button, select, .hs-btn')) {
      if (!el.offsetParent || el.closest('.view-cube, .tb-tabs, .items-list')) continue;
      const r = el.getBoundingClientRect();
      const label = `"${el.title || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 30)}" (${el.className})`;
      if (r.width < 30 || r.height < 30) out.push(`${label} is ${Math.round(r.width)}×${Math.round(r.height)}`);
      if (el.closest('.topbar, .modal') && (r.left < -1 || r.right > innerWidth + 1)) out.push(`${label} is outside the screen`);
    }
    return out;
  });
  assert.deepEqual(bad, [], where);
}

const runs = {
  async drawing(step) {
    const T = await openPage(web.url, 'phone', { first: true });
    const { page, app, press, tap, drag, at } = T;
    step('the first start asks for the language and offers the tutorial');
    await page.waitForSelector('.wl-choice');
    await press('.wl-choice[data-lang="en"]');
    await T.ready();
    assert.match(await page.locator('body').getAttribute('class'), /\btouch\b/);
    assert.match(await page.locator('body').getAttribute('class'), /\bphone\b/);
    await T.wait(500);
    await layout(T, 'first start');
    await T.shot('phone-first');
    await page.locator('#modal-root .btn').first().waitFor();
    await press(page.locator('#modal-root .btn').first()); // not now
    await app((a) => {
      a.home.hide();
    });

    step('a finger draws a rectangle from corner to corner');
    await press('.tool-btn[data-tool="rect"]');
    await drag([[await at([-20, -15, 0]), await at([25, 20, 0])]]);
    assert.deepEqual(await app((a) => a.doc.sketches.map((s) => s.entities.length)), [4]);

    step('for exact sizes: tap a corner, type them, Done');
    await tap(await at([40, -15, 0]));
    const boxes = page.locator('.dim-input input');
    await press(boxes.nth(0));
    await page.keyboard.type('30');
    await press(boxes.nth(1));
    await page.keyboard.type('12');
    await press(done);
    const sizes = await app((a) => a.doc.sketches[0].constraints.filter((c) => c.value > 1).map((c) => c.value).sort((x, y) => x - y));
    assert.deepEqual(sizes, [12, 30]);
    await press(done);
    assert.equal(await app((a) => a.tools.isSelect), true);

    step('extrude from the bar at the bottom; its settings slide up and don’t cover the design');
    await tap(await at([0, 0, 0]));
    assert.deepEqual(await selected(T), ['region']);
    await press(page.locator('#context-bar .cb-btn', { hasText: 'Extrude' }));
    await T.idle();
    await layout(T, 'extrude');
    const shown = await page.evaluate(() => document.getElementById('tool-panel').getBoundingClientRect().top);
    assert.ok((await at([0, 0, 0]))[1] < shown, 'what is being extruded is above the settings');
    await press('#tool-panel .num-input');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('15');
    await T.wait(400);
    await T.idle();
    await T.shot('phone-extrude');
    await press('#tool-panel [data-ok]');
    await T.idle();
    await page.waitForFunction(() => window.__shaper.doc.bodies.length === 1);
    return T;
  },

  async selecting(step) {
    const T = await openPage(web.url, 'phone');
    const { page, app, press, tap, drag, at } = T;
    await twoBodies(T);
    const box = await at([0, 0, 20]);
    const post = await at([40, 0, 34]);
    const ground = [200, 200];

    step('a tap selects a face, a double tap its body');
    await tap(box);
    assert.deepEqual(await selected(T), ['face']);
    await tap(box, { times: 2 });
    assert.deepEqual(await selected(T), ['body']);

    step('“Select more” adds to the selection until it is turned off');
    await press('.select-more');
    const adds = await app((a) => a.settings.additiveSelect);
    await app((a) => a.selection.clear());
    await tap(box);
    await tap(post);
    assert.equal((await selected(T)).length, adds ? 2 : 1);
    await press('.select-more');
    await app((a) => a.selection.clear());
    await tap(box);
    await tap(post);
    assert.equal((await selected(T)).length, adds ? 1 : 2);

    step('an edge can be hit from beside it');
    await app((a) => a.selection.clear());
    const edge = await at([20, 0, 20]);
    await tap([edge[0] + 7, edge[1] + 5]);
    assert.deepEqual(await selected(T), ['edge']);

    step('press and hold opens the menu; hold and drag selects with a box');
    await app((a) => a.selection.clear());
    await tap(box, { hold: 600 });
    await page.locator('.menu button', { hasText: 'Look at face' }).waitFor();
    await layout(T, 'menu');
    assert.equal(await app((a) => a.back()), true);
    assert.equal(await page.locator('.menu').count(), 0);
    await app((a) => a.selection.clear());
    await drag([[[20, 150], [360, 560]]], { hold: 600 });
    assert.equal((await selected(T)).filter((k) => k === 'body').length, 2);

    step('one finger turns the view, two move and zoom it');
    await app((a) => a.selection.clear());
    let before = await camera(T);
    await drag([[ground, [280, 240]]]);
    assert.notEqual(await camera(T), before);
    assert.deepEqual(await selected(T), []);
    const apart = async () => {
      const [a, b] = [await at([0, 0, 0]), await at([40, 0, 0])];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    const was = await apart();
    await drag([[[180, 350], [120, 300]], [[220, 400], [280, 450]]]);
    assert.ok((await apart()) > was * 1.5, 'spreading two fingers zooms in');
    before = await at([0, 0, 0]);
    await drag([[[150, 300], [150, 380]], [[250, 300], [250, 380]]]);
    const after = await at([0, 0, 0]);
    assert.ok(after[1] - before[1] > 50, 'two fingers move the design along');

    step('the arrow of a face can be dragged');
    await app((a) => {
      a.vp.setView('iso', { fit: true });
    });
    await T.wait(900);
    await tap(await at([0, 0, 20]));
    const top = await at([0, 0, 20]);
    await drag([[[top[0], top[1] - 40], [top[0], top[1] - 100]]]);
    await T.idle();
    assert.equal(await app((a) => a.tools.activeId), 'extrude');
    const pulled = await app((a) => a.panel.values.distance);
    assert.ok(pulled > 1, `the face was pulled out: ${pulled}`);
    await press(page.locator('#tool-panel button', { hasText: 'Cancel' }));

    step('the back button puts away what is open, then goes home, then leaves');
    await press('#btn-items');
    await T.wait(300);
    assert.equal(await app((a) => a.back()), true);
    assert.equal(await page.evaluate(() => document.getElementById('items').classList.contains('collapsed')), true);
    await press('.tool-btn[data-tool="line"]');
    assert.equal(await app((a) => a.back()), true);
    assert.equal(await app((a) => a.tools.isSelect), true);
    assert.equal(await app((a) => a.back()), true);
    await page.waitForSelector('#home:not([hidden]), .home:not([hidden])');
    assert.equal(await app((a) => a.back()), false);
    await layout(T, 'home');
    return T;
  },

  async everywhere(step) {
    const T = await openPage(web.url, 'small', { language: 'nb' });
    const { page, app, press } = T;
    await twoBodies(T);
    step('on a small phone every tool can be reached, and the menu has what the bars have no room for');
    const tools = await app(async (a) => {
      const missing = [];
      for (const b of document.querySelectorAll('.tool-btn')) {
        a.toolsMenu.reveal(b.dataset.tool);
        if (!document.querySelector(`.tool-btn[data-tool="${b.dataset.tool}"]`)?.offsetParent) missing.push(b.dataset.tool);
      }
      return missing;
    });
    assert.deepEqual(tools, []);
    const broken = await page.evaluate(() => {
      document.querySelector('.tools-tab').click();
      return [...document.querySelectorAll('.tool-btn .tb-label')].filter((l) => l.offsetParent && l.getBoundingClientRect().height > 20 && !l.textContent.includes(' ')).map((l) => l.textContent);
    });
    assert.deepEqual(broken, [], 'no word is broken in two');
    await press('#btn-more');
    const menu = await page.locator('.menu button').allInnerTexts();
    for (const want of ['Importer…', 'Eksporter…', '3D-utskrift…', 'Visualisering', 'Innstillinger']) assert.ok(menu.some((m) => m.includes(want)), `${want} in ${menu}`);
    await layout(T, 'more menu');
    await T.shot('small-menu');
    await app((a) => a.back());

    step('dialogs fit the screen');
    for (const [name, open] of Object.entries({
      settings: (a) => void a.dialogs.settings(),
      print: (a) => void a.onMenu('print'),
      drawing: (a) => void a.onMenu('drawing'),
      about: (a) => void a.dialogs.about(),
      'getting started': (a) => void a.dialogs.gettingStarted(),
      tutorials: (a) => void a.tutorial.library(),
      account: (a) => void a.account.signInDialog({}),
    })) {
      await app(open);
      await T.wait(400);
      await T.idle();
      await layout(T, name);
      await T.shot(`small-${name}`);
      // Without scrolling: the main button. And fields a finger can hit.
      const seen = await page.evaluate(() => {
        const modal = document.querySelector('.modal');
        const main = [...modal.querySelectorAll('.btn.primary')].filter((b) => b.offsetParent).pop();
        const r = main?.getBoundingClientRect();
        return {
          main: !main || main.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
          thin: [...modal.querySelectorAll('input[type=text], select, textarea')].filter((f) => f.offsetParent && f.offsetHeight < 40).map((f) => f.className),
        };
      });
      assert.deepEqual(seen, { main: true, thin: [] }, name);
      await app((a) => a.back());
      await T.wait(150);
    }
    assert.equal(await page.locator('.modal').count(), 0);
    return T;
  },

  async tablet(step) {
    step('an Android phone that says it has a mouse still gets the phone layout');
    const P = await openPage(web.url, 'phone', { device: { isMobile: false, hasTouch: false, userAgent: 'Mozilla/5.0 (Linux; Android 14; Phone) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36' } });
    assert.ok(await P.page.evaluate(() => matchMedia('(hover: hover)').matches));
    assert.match(await P.page.locator('body').getAttribute('class'), /\btouch\b.*\bphone\b/);
    await P.close();

    const T = await openPage(web.url, 'ipad');
    const { page, app, press, tap, drag, at } = T;
    await twoBodies(T);
    step('a tablet has the tools on the right, as on a computer, with bigger buttons');
    assert.match(await page.locator('body').getAttribute('class'), /\btablet\b/);
    await layout(T, 'tablet');
    await T.shot('tablet');
    await tap(await at([20, 0, 20]));
    assert.deepEqual(await selected(T), ['edge']);
    await press(page.locator('#context-bar .cb-btn').first());
    await T.idle();
    await layout(T, 'fillet');
    await press('#tool-panel [data-ok]');
    await T.idle();
    await page.waitForFunction(() => window.__shaper.tools.isSelect);
    assert.equal(await bodies(T), 2);

    step('turning it on its side and to the size of a phone keeps the design and the layout right');
    for (const [name, width, height, want] of [['tall', 820, 1180, 'tablet'], ['side', 844, 390, 'short'], ['phone', 390, 844, 'phone']]) {
      await page.setViewportSize({ width, height });
      await T.wait(400);
      assert.match(await page.locator('body').getAttribute('class'), new RegExp(`\\b${want}\\b`), name);
      await layout(T, name);
      await T.shot(`turned-${name}`);
    }
    await page.setViewportSize({ width: 1180, height: 820 });
    await T.wait(300);

    step('the first tutorial can be done with fingers');
    await app((a) => {
      a.doc.dirty = false;
      a.tutorial.start('basics');
    });
    await T.wait(700);
    if (await page.locator('.modal').count()) await press(page.locator('.modal .btn', { hasText: 'Don' }));
    await page.locator('.tut-card, .tutorial-card, .tut').first().waitFor();
    const text = async () => page.locator('.tut-card, .tutorial-card, .tut').first().innerText();
    await press(page.locator('.tut-buttons .btn').last());
    assert.match(await text(), /one finger/);
    await drag([[[400, 400], [520, 450]]]);
    await T.wait(1500);
    assert.match(await text(), /two fingers/);
    await drag([[[400, 400], [460, 470]], [[480, 400], [540, 470]]]);
    await T.wait(1500);
    assert.match(await text(), /Pinch/);
    await drag([[[400, 400], [340, 340]], [[480, 460], [560, 540]]]);
    await T.wait(1500);
    assert.doesNotMatch(await text(), /Pinch/);
    return T;
  },
};

// All at once would be too much for a small computer: two at a time.
const only = process.argv[2];
const names = Object.keys(runs).filter((n) => !only || n === only);
const failed = [];
async function worker() {
  for (let name; (name = names.shift()); ) {
    let T;
    try {
      T = await runs[name]((msg) => console.log(`• ${name}: ${msg}`));
      assert.deepEqual(T.errors, [], 'no errors in the console');
    } catch (err) {
      failed.push(name);
      console.error(`✗ ${name}:`, err);
    } finally {
      await T?.close();
    }
  }
}
await Promise.all([worker(), worker()]);
web.close();
if (failed.length) {
  console.error(`\nFailed: ${failed.join(', ')}`);
  process.exit(1);
}
console.log('\nTouch: all passed');
process.exit(0);

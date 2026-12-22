// Opens the web version (tools/build-web.mjs) in Chromium as a tablet or a
// phone, and touches it with fingers.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { ROOT, OUT } from './harness.mjs';

export const SIZES = { phone: [390, 844], side: [844, 390], small: [360, 640], ipad: [1180, 820], tall: [820, 1180] };
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', ttf: 'font/ttf', woff2: 'font/woff2', txt: 'text/plain' };

// Builds the web version and serves it from a folder of the address, as
// GitHub Pages does. `cloud`: a stand-in account server, reached through the
// same address because the page may only talk to its own.
export async function site({ cloud } = {}) {
  const dir = fs.mkdtempSync(path.join(OUT, 'web-'));
  const build = () => execFileSync(process.execPath, [path.join(ROOT, 'tools/build-web.mjs'), '--out', path.join(dir, 'app')], { stdio: 'inherit' });
  build();
  const config = path.join(dir, 'app/web-config.json');
  if (cloud) fs.writeFileSync(config, JSON.stringify({ ...JSON.parse(fs.readFileSync(config, 'utf8')), cloud: { url: '/account', anonKey: cloud.key } }));
  const server = http.createServer((req, res) => {
    const { pathname, search } = new URL(req.url, 'http://x');
    if (cloud && pathname.startsWith('/account/')) {
      const to = http.request(cloud.url + pathname.slice(8) + search, { method: req.method, headers: req.headers }, (r) => r.pipe(res.writeHead(r.statusCode, r.headers)));
      req.pipe(to);
      return;
    }
    const file = path.join(dir, decodeURIComponent(pathname).replace(/\/$/, '/index.html'));
    if (!file.startsWith(dir) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, r));
  return { url: `http://localhost:${server.address().port}/app/`, dir: path.join(dir, 'app'), close: () => (server.close(), fs.rmSync(dir, { recursive: true, force: true })) };
}

function browserPath() {
  if (process.env.CHROME) return { executablePath: process.env.CHROME };
  if (fs.existsSync(chromium.executablePath())) return {};
  if (fs.existsSync('/opt/pw-browsers/chromium')) return { executablePath: '/opt/pw-browsers/chromium' };
  return { channel: 'chrome' };
}

export async function openPage(url, size, { language = 'en', settings = {}, first = false, device = {} } = {}) {
  const browser = await chromium.launch({ ...browserPath(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [width, height] = SIZES[size];
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, acceptDownloads: true, ...device });
  if (!first) {
    await context.addInitScript(
      ([s]) => {
        if (localStorage.getItem('shaperbuild.settings.v1')) return;
        localStorage.setItem('shaperbuild.settings.v1', JSON.stringify(s));
        localStorage.setItem('shaperbuild.tutorialSeen.v1', '1');
      },
      [{ language, ...settings }],
    );
  }
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} ${m.location().url}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}\n${e.stack || ''}`));
  await page.goto(url);
  const ready = () =>
    page.waitForFunction(() => window.__shaper?.ready, null, { timeout: 40000 }).catch(async (err) => {
      await browser.close();
      throw new Error(`The page did not start. ${errors.join('\n')}`, { cause: err });
    });
  if (!first) await ready();
  const cdp = await context.newCDPSession(page);

  // Touch points are given as [x, y] in pixels of the page.
  const send = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const wait = (ms) => page.waitForTimeout(ms);
  const along = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  // One or two fingers: [[from, to], [from, to]].
  async function drag(fingers, { hold = 0, steps = 8 } = {}) {
    await send('touchStart', ...fingers.map(([a]) => a));
    if (hold) await wait(hold);
    for (let i = 1; i <= steps; i++) {
      await send('touchMove', ...fingers.map(([a, b]) => along(a, b, i / steps)));
      await wait(16);
    }
    await send('touchEnd');
    await wait(100);
  }
  async function tap(at, { times = 1, hold = 0 } = {}) {
    for (let i = 0; i < times; i++) {
      await send('touchStart', at);
      if (hold) await wait(hold);
      await send('touchEnd');
    }
    await wait(times > 1 || hold ? 200 : 380); // (so that two taps are not a double tap)
  }
  const middle = async (what) => {
    const el = typeof what === 'string' ? page.locator(what).first() : what;
    await el.scrollIntoViewIfNeeded();
    const r = await el.boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const app = (fn, arg) => page.evaluate(`(${fn})(window.__shaper, ${arg === undefined ? 'undefined' : JSON.stringify(arg)})`);
  return {
    browser,
    context,
    page,
    errors,
    ready,
    drag,
    wait,
    app,
    tap,
    press: async (what) => tap(await middle(what)),
    // Where a point of the design is on the screen.
    at: (point) =>
      app((a, p) => {
        const r = a.vp.canvas.getBoundingClientRect();
        const [x, y] = a.vp.worldToScreen(p);
        return [x + r.left, y + r.top];
      }, point),
    idle: () => page.waitForFunction(() => window.__shaper.kernel.busy === 0 && document.getElementById('busy')?.hidden !== false),
    shot: (name) => page.screenshot({ path: path.join(OUT, `web-${name}.png`) }),
    close: () => browser.close(),
  };
}

// Tries the Android app on a device or emulator that adb can see: it starts,
// models, keeps a design, saves a file to Downloads, opens it from there, and
// the back button works. Needs a build with --debug (npm run android -- --debug).
//   node tests/android/app.mjs dist/ShaperBuild-2.0.0-test.apk
// STARTS: how many times it is started like the first time (5).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const APP = 'com.berdalye.shaperbuild';
const OUT = path.resolve(import.meta.dirname, '../../test-output');
const PORT = 9333;
fs.mkdirSync(OUT, { recursive: true });
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8 });
const shell = (cmd) => adb('shell', cmd);
const step = (msg) => console.log(`• ${msg}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (err) {
      last = err;
    }
    await sleep(500);
  }
  throw new Error(`Waited ${seconds} s for ${what}`, { cause: last });
}
const shot = (name) => fs.writeFileSync(path.join(OUT, `android-${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
const inFront = () => shell('dumpsys activity activities').match(/(?:topResumedActivity|mResumedActivity)[^\n]*/)?.[0].includes(APP) || false;
const log = () =>
  adb('logcat', '-d', '-s', 'ShaperBuild:V', 'chromium:V', 'ActivityManager:E', 'AndroidRuntime:E')
    .split('\n')
    .filter((l) => !/Import Map:/.test(l))
    .join('\n');

// The page inside the app, through Chrome's developer tools.
let ws;
let calls = 0;
const waiting = new Map();
async function connect() {
  if (ws) ws.onclose = null;
  ws?.close();
  const pid = shell(`pidof ${APP}`).trim();
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  const page = await until('the page', async () => (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((p) => p.type === 'page'));
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  // The page was closed or started again: its answers won't come.
  ws.onclose = () => {
    for (const answer of waiting.values()) answer({ error: { message: 'the page is gone' } });
    waiting.clear();
  };
}
async function page(fn, ...args) {
  if (ws.readyState !== WebSocket.OPEN) await connect();
  const id = ++calls;
  const answer = new Promise((r) => {
    waiting.set(id, r);
    setTimeout(() => r({ error: { message: 'no answer from the page' } }), 60000).unref();
  });
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true } }));
  const { result, error } = await answer;
  if (error || result.exceptionDetails) throw new Error(error?.message || result.exceptionDetails.exception?.description || 'failed in the page');
  return result.result.value;
}
const start = async () => {
  shell(`am start -n ${APP}/.MainActivity`);
  await until('the app', () => shell(`pidof ${APP}`).trim());
  await connect();
  await until('ShaperBuild in the app', () => page(() => !!window.__shaper?.ready), 90);
};
// The back button, once ShaperBuild has the screen: a "... isn't responding"
// box of another app would get it instead.
const back = async () => {
  await until('ShaperBuild to have the screen', () => {
    if (shell('dumpsys window').match(/mCurrentFocus=.*/)?.[0].includes(`${APP}/`)) return true;
    shell('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
    return false;
  });
  shell('input keyevent 4');
};

try {
  step('it installs and starts');
  // No such boxes; a frozen or crashed ShaperBuild is found in the log below.
  shell('settings put global hide_error_dialogs 1');
  adb('install', '-r', path.resolve(process.argv[2]));
  adb('logcat', '-c');
  const starts = Number(process.env.STARTS || 5);
  for (let i = 1; i <= starts; i++) {
    // Android puts the old window away a second later, and would take an app
    // that is already back along with it.
    shell(`pm clear ${APP}`);
    await sleep(3000);
    const began = Date.now();
    shell(`am start -n ${APP}/.MainActivity`);
    await until('the app', () => shell(`pidof ${APP}`).trim());
    await connect();
    await until('the first screen', () => page(() => !!document.querySelector('.modal, .welcome')), 120);
    await sleep(1500);
    console.log(`  start ${i}: ${((Date.now() - began) / 1000 - 1.5).toFixed(1)} s, the page stopped ${log().split('the page stopped').length - 1} times so far`);
  }
  shot('first');
  await page(() => {
    localStorage.setItem('shaperbuild.settings.v1', JSON.stringify({ language: 'en' }));
    localStorage.setItem('shaperbuild.tutorialSeen.v1', '1');
    setTimeout(() => location.reload(), 100); // (after this has been answered)
  });
  await sleep(1000);
  await connect();
  await until('ShaperBuild', () => page(() => !!window.__shaper?.ready), 90);
  console.log(`  ${await page(() => `${navigator.userAgent.match(/Chrome\/\d+/)}, ${innerWidth} × ${innerHeight}, ${document.body.className}`)}`);
  assert.ok(await page(() => document.body.classList.contains('phone')), 'the phone layout');
  assert.match(log(), /ShaperBuild.*ready/);

  step('it models, and keeps the design');
  await page(async () => {
    const a = window.__shaper;
    a.home.hide();
    await a.ai.run('add_shape', { shape: 'box', width: 40, depth: 30, height: 20, name: 'Block' });
    await a.ai.run('add_shape', { shape: 'cylinder', diameter: 12, height: 40, name: 'Post' });
    a.vp.setView('iso', { fit: true });
    await a.files.save({ path: 'device:/Try.shaperbuild' });
  });
  assert.equal(await page(() => window.__shaper.doc.bodies.length), 2);
  assert.equal(await page(() => window.__shaper.files.name), 'Try');
  await sleep(1500);
  shot('design');

  step('a print file goes to Downloads, and opens from there');
  await page(async () => void (await window.__shaper.files.exportDialog('stl')));
  const row = await until('the file', () => shell('content query --uri content://media/external/downloads --projection _id:_display_name:_size:relative_path').match(/_id=(\d+), _display_name=(\S+\.stl), _size=(\d+), relative_path=Download\/ShaperBuild/));
  assert.ok(Number(row[3]) > 84);
  shell(`am start -n ${APP}/.MainActivity -a android.intent.action.VIEW -d content://media/external/downloads/${row[1]} -t application/octet-stream`);
  await until('the opened file', () => page(() => window.__shaper.doc.bodies.length === 3 || window.__shaper.doc.bodies.length === 1));
  shot('opened');

  step('back puts a tool away, goes home, then leaves the app as it is');
  await page(() => {
    const a = window.__shaper;
    a.home.hide();
    a.tools.activate('measure');
  });
  await back();
  await until('the tool to go away', () => page(() => window.__shaper.tools.isSelect));
  assert.ok(await page(() => window.__shaper.home.el.hidden));
  await back();
  await until('the home screen', () => page(() => !window.__shaper.home.el.hidden));
  await sleep(800);
  shot('home');
  await back();
  await until('the app to step aside', () => !inFront());

  step('the design is still there after the app was closed');
  shell(`am force-stop ${APP}`);
  await sleep(3000);
  await start();
  assert.ok((await page(() => window.native.getRecent())).includes('device:/Try.shaperbuild'));

  step('it can be turned on its side');
  await page(() => window.__shaper.home.hide());
  shell('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
  await until('the wide layout', () => page(() => innerWidth > innerHeight && document.querySelector('.vp-canvas, canvas').getBoundingClientRect().width > innerHeight));
  await sleep(4000);
  shot('side');
  shell('settings put system user_rotation 0');

  const problems = log()
    .split('\n')
    .filter((l) => (/ E AndroidRuntime: Process: | E ActivityManager: ANR in /.test(l) && l.includes(APP)) || /the page stopped|Uncaught/.test(l));
  assert.deepEqual(problems, []);
  console.log('\nAndroid: all passed');
  process.exit(0);
} catch (err) {
  console.error('\nAndroid FAILED:', err);
  console.error(log().split('\n').slice(-60).join('\n'));
  shot('failed');
  fs.writeFileSync(path.join(OUT, 'android-log.txt'), adb('logcat', '-d', '-b', 'all'));
  process.exit(1);
}

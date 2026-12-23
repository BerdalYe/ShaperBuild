// What the desktop app's window.native does (electron/preload.cjs), for the
// browser and the Android app: designs are kept on the device (IndexedDB),
// other files come from the file picker and go to Downloads or the share
// sheet. Things only a computer has (a designs folder, slicers, AI apps) are
// left out, and their buttons hide.
//
// Files have made-up paths: `device:/Name.shaperbuild` is a design kept
// here, `picked:/3/part.stl` one the person just picked, and
// `export:/part.stl` one on its way out.
import { createCloud } from '../core/cloud.js';
import { jpegPDF } from '../core/pdf.js';
import { modal, toast } from '../ui/overlays.js';
import { h } from '../ui/dom.js';
import { isIOS } from '../ui/layout.js';
import { t } from '../core/i18n.js';
import { database } from './database.js';

const EXT = 'shaperbuild';
const MAX_VERSIONS = 10; // devices have less room than computers
const LOGIN_KEY = 'shaperbuild.cloud.v1';
const RELEASES = 'BerdalYe/ShaperBuild/releases/latest';
const MIME = { stl: 'model/stl', '3mf': 'model/3mf', obj: 'model/obj', step: 'model/step', glb: 'model/gltf-binary', usdz: 'model/vnd.usdz+zip', dxf: 'image/vnd.dxf', svg: 'image/svg+xml', png: 'image/png', pdf: 'application/pdf' };

const base = (p) => String(p).split('/').pop();
const extOf = (p) => (base(p).split('.').pop() || '').toLowerCase();
const stem = (p) => base(p).replace(/\.[^.]+$/, '');
const safeName = (n) => String(n || '').replace(/[\\/:*?"<>|\s\x00-\x1f]+/g, ' ').trim().slice(0, 120);
const designPath = (name) => `device:/${name}.${EXT}`;
const onDevice = (p) => String(p).startsWith('device:/');


// The Android app's own functions (android/…/Bridge.java), in that app only.
const android = globalThis.ShaperAndroid || null;

export async function webNative() {
  const config = await fetch('./web-config.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const db = await database();
  const picked = new Map();
  let dirty = false;
  let openPath = null;
  let updates = null;

  // ---- one design per tab ---------------------------------------------------
  // The first tab keeps the copy for "Recover unsaved work?"; other tabs have
  // their own, so they don't write over each other's.
  const recovery = await recoveryKey();

  // ---- leaving with unsaved changes -------------------------------------------
  addEventListener('beforeunload', (e) => {
    if (dirty) e.preventDefault();
  });

  async function put(path, bytes) {
    // Ask the browser not to clear the designs when it needs room.
    navigator.storage?.persist?.().catch(() => {});
    await db.put('files', { path, bytes, time: Date.now() });
  }

  async function readFile(path) {
    if (picked.has(path)) return new Uint8Array(await picked.get(path).arrayBuffer());
    const f = await db.get('files', path);
    if (!f) throw new Error('File not found');
    return f.bytes;
  }

  // Keys of a design's earlier saves, newest first ("path\ntime\nsize").
  const versionsOf = async (path) => (await db.keys('versions', `${path}\n`)).reverse();
  const versionKey = (path, time, size) => `${path}\n${time}\n${size}`;

  // Ask what to call a design; an existing one is only replaced if you say so.
  async function askName(name) {
    for (;;) {
      const input = h('input.text-input', { type: 'text', value: name, 'aria-label': t('Name') });
      const ok = await modal({
        title: 'Save on this device',
        body: h('div', h('div.form-row', h('label', { text: 'Name' }), input), h('p.muted', { text: 'You find it on the home screen.' })),
        buttons: [
          { label: 'Cancel', value: false },
          { label: 'Save', value: true, primary: true },
        ],
      });
      name = safeName(input.value);
      if (!ok || !name) return null;
      const path = designPath(name);
      if (!(await db.get('files', path))) return path;
      const replace = await modal({
        title: 'Replace it?',
        body: h('div', { text: t('There is already a design called "{name}" on this device.', { name }) }),
        buttons: [
          { label: 'Use another name', value: false },
          { label: 'Replace', value: true, primary: true, danger: true },
        ],
      });
      if (replace) return path;
    }
  }

  const native = {
    web: true,
    android: !!android,
    pathSep: '/',

    // Files that are picked or dropped have no place of their own to save to.
    pathOf: () => null,
    savesTo: (path) => onDevice(path),

    openDialog: ({ multi = false, kind = 'open' } = {}) => pickFiles({ multi, kind }),
    saveDialog: async ({ kind = 'project', defaultName = 'Untitled' } = {}) => (kind === 'project' ? askName(defaultName) : `export:/${safeName(defaultName) || 'ShaperBuild'}.${kind}`),
    readFile,
    writeFile: async (path, data) => {
      if (onDevice(path)) return put(path, data);
      await deliver(base(path), data);
    },

    getRecent: async () => (await db.times()).map(([path]) => path),
    addRecent: async () => {},
    fileTimes: async () => Object.fromEntries(await db.times()),

    keepVersion: async (path) => {
      const f = await db.get('files', path);
      if (!f) return false;
      await db.put('versions', { key: versionKey(path, f.time, f.bytes.length), bytes: f.bytes });
      for (const key of (await versionsOf(path)).slice(MAX_VERSIONS)) await db.delete('versions', key);
      return true;
    },
    listVersions: async (path) => (await versionsOf(path)).map((key) => ({ id: key, time: Number(key.split('\n')[1]), size: Number(key.split('\n')[2]) })),
    readVersion: async (_path, id) => {
      const v = await db.get('versions', id);
      if (!v) throw new Error('No such version');
      return v.bytes;
    },

    renameFile: async (path, name) => {
      name = safeName(name);
      if (!name) throw new Error('That name cannot be used');
      const to = designPath(name);
      if (to === path) return path;
      if (await db.get('files', to)) throw new Error('A design with that name is already there');
      const f = await db.get('files', path);
      if (!f) throw new Error('File not found');
      await db.put('files', { ...f, path: to });
      for (const key of await versionsOf(path)) {
        const { bytes } = await db.get('versions', key);
        await db.put('versions', { key: [to, ...key.split('\n').slice(1)].join('\n'), bytes });
        await db.delete('versions', key);
      }
      await db.delete('files', path);
      return to;
    },
    duplicateFile: async (path) => {
      const bytes = await readFile(path);
      let to;
      for (let i = 1; i < 100; i++) {
        to = designPath(`${stem(path)} ${t('copy')}${i > 1 ? ` ${i}` : ''}`);
        if (!(await db.get('files', to))) break;
      }
      await put(to, bytes);
      return to;
    },
    deleteFile: async (path) => {
      for (const key of await versionsOf(path)) await db.delete('versions', key);
      await db.delete('files', path);
    },
    // A design as a file, to move it to another device.
    exportFile: async (path) => deliver(base(path), await readFile(path)),

    info: async () => ({ version: config.version || 'dev', noTutorial: !!config.noTutorial }),

    writeRecovery: (data, meta) => db.put('kept', { key: recovery, data, meta: { ...meta, saved: new Date().toISOString() } }),
    readRecovery: async () => (await db.get('kept', recovery)) || null,
    clearRecovery: () => db.delete('kept', recovery),

    drawingPDF,

    ready: () => {
      android?.ready();
      openWaiting();
    },
    setLanguage: () => {},
    setDirty: (on) => (dirty = !!on),
    setTitle: (title) => (document.title = title),
    setRepresentedFile: () => {},
    closeConfirmed: () => {},
    // The app itself starts again: no "leave this page?" question.
    reloading: () => (dirty = false),
    setTheme: (theme) => {
      android?.setTheme(theme !== 'light');
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'light' ? '#ffffff' : '#1e1f23');
    },
    openUrl: (url) => (android ? android.openUrl(url) : open(url, '_blank', 'noopener')),
    onMenu: () => {},
    onOpenPath: (cb) => (openPath = cb),

    cloud: webCloud(config.cloud),
  };

  // Send a print file to another app (a slicer or a printer's app).
  if (android || canShareFiles()) {
    native.shareFile = async (name, bytes) => {
      if (android) return android.share(await toAndroid(name, bytes));
      try {
        await navigator.share({ files: [asFile(name, bytes)] });
      } catch (err) {
        if (err.name !== 'AbortError') throw err;
      }
    };
  }

  // The web version keeps itself on the device, to work without internet
  // (sw.js, made by tools/build-web.mjs). A newer version waits until the
  // page is started again.
  if (config.offline && navigator.serviceWorker) {
    const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => null);
    const state = () => ({ status: reg.waiting ? 'ready' : 'latest', version: '', current: config.version });
    if (reg) {
      native.onUpdateState = (cb) => {
        updates = cb;
        updates(state());
      };
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        next?.addEventListener('statechange', () => next.state === 'installed' && navigator.serviceWorker.controller && updates?.(state()));
      });
      native.updateCheck = async () => {
        await reg.update();
        await until(() => !reg.installing);
        return state();
      };
      native.updateInstall = async () => {
        const changed = new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
        reg.waiting?.postMessage('use now');
        await Promise.race([changed, sleep(5000)]);
      };
    }
  }

  // The Android app isn't in a store: it asks GitHub for newer versions.
  if (android) {
    native.onUpdateState = (cb) => (updates = cb);
    native.updateCheck = async () => {
      const r = await fetch(`https://api.github.com/repos/${RELEASES}`);
      if (!r.ok) throw new Error(`The server said ${r.status}`);
      const s = fromRelease(await r.json(), config.version);
      updates?.(s);
      return s;
    };
    native.updateOpenPage = () => android.openUrl(`https://github.com/${RELEASES}`);
  }

  // Files opened with ShaperBuild from another app (Android).
  async function openWaiting() {
    if (!android) return;
    for (const { url, name } of JSON.parse(android.takeOpened())) {
      const res = await fetch(url).catch(() => null);
      if (!res?.ok) {
        toast(t('Could not open {name}: {error}', { name, error: t('File not found') }), { type: 'error', ms: 5000 });
        continue;
      }
      const path = `picked:/${picked.size}/${name}`;
      picked.set(path, new File([await res.arrayBuffer()], name));
      await openPath?.(path);
    }
  }
  if (android) {
    globalThis.__shaperOpened = openWaiting;
    globalThis.__shaperBack = () => globalThis.__shaper?.back() ?? false;
  }

  async function pickFiles({ multi, kind }) {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multi;
    // Phones and tablets grey out files they don't know, like .step, so
    // everything can be picked there; the app says so if it can't read it.
    if (kind === 'font' && !isIOS() && !android) input.accept = '.ttf,.otf,.woff';
    const files = await new Promise((resolve) => {
      input.addEventListener('change', () => resolve([...input.files]));
      input.addEventListener('cancel', () => resolve([]));
      input.click();
    });
    return files.map((f) => {
      const path = `picked:/${picked.size}/${f.name}`;
      picked.set(path, f);
      return path;
    });
  }

  return native;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(test, ms = 60000) {
  for (const end = Date.now() + ms; !test() && Date.now() < end; ) await sleep(200);
}

// What GitHub says about the newest release, as an update state. One without
// an Android app in it is not an update.
export function fromRelease(release, current) {
  const version = String(release.tag_name || '').replace(/^v/, '');
  const app = (release.assets || []).some((a) => a.name.endsWith('.apk'));
  return { status: app && newer(version, current) ? 'available' : 'latest', version: app ? version : current, current };
}

// "2.1.0" is newer than "2.0.3".
export function newer(a, b) {
  const nums = (v) => String(v || '').split('.').map((x) => parseInt(x, 10) || 0);
  const [x, y] = [nums(a), nums(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

async function recoveryKey() {
  if (!navigator.locks) return 'recovery';
  const first = await new Promise((resolve) => {
    navigator.locks
      .request('shaperbuild-first-tab', { ifAvailable: true }, (lock) => {
        resolve(!!lock);
        return lock ? new Promise(() => {}) : null; // held while the tab is open
      })
      .catch(() => resolve(true));
  });
  if (first) return 'recovery';
  try {
    const id = sessionStorage.getItem('shaperbuild.tab') || String(Math.random()).slice(2);
    sessionStorage.setItem('shaperbuild.tab', id);
    return `recovery-${id}`;
  } catch {
    return 'recovery-other';
  }
}

// ---- files on their way out --------------------------------------------------

const asFile = (name, bytes) => new File([bytes], name, { type: MIME[extOf(name)] || 'application/octet-stream' });

function canShareFiles() {
  try {
    return !!navigator.canShare?.({ files: [new File(['x'], 'a.3mf', { type: MIME['3mf'] })] });
  } catch {
    return false;
  }
}

let said = null;
async function deliver(name, bytes) {
  const say = (text, opts) => {
    if (extOf(name) === 'mtl') return; // the colours of an OBJ, which says it
    said?.remove(); // several files in a row: one message
    toast(text, { type: 'ok', ...opts });
    said = document.getElementById('toasts')?.lastElementChild;
  };
  if (android) {
    const id = await toAndroid(name, bytes);
    const where = android.saveToDownloads(id);
    if (!where) throw new Error('The file could not be written');
    say(t('Saved in {folder}', { folder: where }), { ms: 7000, action: { label: 'Share', run: () => android.share(id) } });
    return;
  }
  // On an iPhone or iPad the share sheet has "Save to Files".
  if (isIOS() && canShareFiles()) {
    try {
      await navigator.share({ files: [asFile(name, bytes)] });
      say(t('Exported {name}', { name }));
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(asFile(name, bytes));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  say(t('Exported {name}', { name }));
}

// Hand a file to the Android app piece by piece (its functions take text).
const PIECE = 768 * 1024;
async function toAndroid(name, bytes) {
  const id = android.begin(name, MIME[extOf(name)] || 'application/octet-stream');
  for (let i = 0; i < bytes.length; i += PIECE) {
    const part = bytes.subarray(i, i + PIECE);
    let s = '';
    for (let j = 0; j < part.length; j += 0x8000) s += String.fromCharCode(...part.subarray(j, j + 0x8000));
    if (!android.append(id, btoa(s))) throw new Error('The file could not be written');
  }
  android.end(id);
  return id;
}

// ---- a 2D drawing as PDF ---------------------------------------------------------

async function drawingPDF({ svg, width, height }) {
  const page = [Number(width) || 297, Number(height) || 210];
  // 300 dots per inch, within what every browser can draw (16 megapixels).
  const scale = Math.min(300 / 25.4, Math.sqrt(16e6 / (page[0] * page[1])));
  const pixels = page.map((v) => Math.round(v * scale));
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(...pixels);
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = pixels;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ...pixels);
    ctx.drawImage(img, 0, 0, ...pixels);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.92));
    return jpegPDF({ jpeg: new Uint8Array(await blob.arrayBuffer()), pixels, page });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---- accounts ---------------------------------------------------------------------

function webCloud(cfg) {
  const url = String(cfg?.url || '').replace(/\/+$/, '');
  const key = String(cfg?.anonKey || '');
  const cloud = createCloud({
    // Google sign-in comes back to a server on the computer: desktop only.
    config: () => ({ url: url.startsWith('/') ? location.origin + url : url, key, google: false, configured: !!(url && key) }),
    store: {
      load() {
        try {
          return JSON.parse(localStorage.getItem(LOGIN_KEY));
        } catch {
          return null;
        }
      },
      save(s) {
        try {
          if (s) localStorage.setItem(LOGIN_KEY, JSON.stringify(s));
          else localStorage.removeItem(LOGIN_KEY);
        } catch {}
      },
    },
    fetch: (u, o) => fetch(u, o),
  });
  const safe =
    (fn, args = () => undefined) =>
    async (...a) => {
      try {
        return await fn(args(...a));
      } catch (err) {
        return { error: err.message, code: err.code || null };
      }
    };
  return {
    state: safe(cloud.state),
    signUp: safe(cloud.signUp, (email, password) => ({ email, password })),
    signIn: safe(cloud.signIn, (email, password) => ({ email, password })),
    resetPassword: safe(cloud.resetPassword, (email) => ({ email })),
    confirmReset: safe(cloud.confirmReset, (email, code, password) => ({ email, code, password })),
    signOut: safe(cloud.signOut),
    list: safe(cloud.list),
    save: safe(cloud.save, (opts) => opts),
    open: safe(cloud.open, (id) => ({ id })),
    rename: safe(cloud.rename, (id, name) => ({ id, name })),
    remove: safe(cloud.remove, (id) => ({ id })),
    deleteAccount: safe(cloud.deleteAccount),
  };
}

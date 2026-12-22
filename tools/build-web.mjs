// Puts the version for browsers (tablets, phones, or any computer) together
// in dist-web: the same files as the desktop app, laid out so that they work
// from any web address, plus what makes them work without internet.
//   node tools/build-web.mjs                      -> dist-web
//   node tools/build-web.mjs --android --out dir  -> the files for the Android app
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const android = args.includes('--android');
const OUT = path.resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'dist-web');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const { version } = readJson('package.json');
const cloud = readJson('electron/cloud-config.json');
const sha256 = (data, form) => crypto.createHash('sha256').update(data).digest(form);

// Only a folder this tool made may be emptied.
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length && !fs.existsSync(path.join(OUT, 'web-config.json'))) throw new Error(`${OUT} has other files in it`);
fs.rmSync(OUT, { recursive: true, force: true });

// ---- the app and its libraries ------------------------------------------------
fs.cpSync(path.join(ROOT, 'src'), OUT, { recursive: true });
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), path.join(OUT, to));
};
for (const f of ['three.module.js', 'three.core.js']) copy(`node_modules/three/build/${f}`, `lib/three/${f}`);
for (const f of ['replicad_single.js', 'replicad_single.wasm']) copy(`node_modules/replicad-opencascadejs/dist/${f}`, `lib/opencascade/${f}`);
for (const f of ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'PRIVACY.md']) copy(f, `${path.parse(f).name}.txt`);

function change(file, pairs) {
  const p = path.join(OUT, file);
  let text = fs.readFileSync(p, 'utf8');
  for (const [from, to] of pairs) {
    if (text.split(from).length !== 2) throw new Error(`${file}: expected "${from}" once`);
    text = text.replace(from, () => to);
  }
  fs.writeFileSync(p, text);
}
change('kernel/worker.js', [["'/node_modules/replicad-opencascadejs/dist/replicad_single.js'", "'../lib/opencascade/replicad_single.js'"]]);

// (Importing JSON needs newer browsers than everything else does.)
const JSON_IMPORT = "'./tools.json' with { type: 'json' }";
change('ai/tools.js', [[JSON_IMPORT, "'./tools-json.js'"]]);
fs.writeFileSync(path.join(OUT, 'ai/tools-json.js'), `export default ${JSON.stringify(JSON.parse(fs.readFileSync(path.join(OUT, 'ai/tools.json'), 'utf8')))};\n`);
fs.rmSync(path.join(OUT, 'ai/tools.json'));

// Every file, as a path from the page.
function files(dir = '') {
  return fs.readdirSync(path.join(OUT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    return e.isDirectory() ? files(rel) : [rel];
  });
}

// ---- the page --------------------------------------------------------------------
const importmap = JSON.stringify({ imports: { three: './lib/three/three.module.js', 'three/addons/': './vendor/three-addons/' } });
const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
const oldMap = html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
const cloudHost = cloud.url && cloud.anonKey ? new URL(cloud.url).origin : '';
const connect = ["'self'", cloudHost, android && 'https://api.github.com'].filter(Boolean).join(' ');
// The browser would find these one by one, each only after the last arrived.
const modules = needed('app.js').map((f) => `    <link rel="modulepreload" href="./${f}" />\n`).join('');
const head = android
  ? ''
  : `    <meta name="description" content="Sketch, model and print: precise 3D design in the browser." />
    <link rel="manifest" href="./manifest.webmanifest" />
    <link rel="icon" href="./icons/icon-192.png" />
    <link rel="apple-touch-icon" href="./icons/icon-180.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
`;
change('index.html', [
  [`'sha256-${sha256(oldMap, 'base64')}'`, `'sha256-${sha256(importmap, 'base64')}'`],
  [oldMap, importmap],
  ["connect-src 'self'", `connect-src ${connect}`],
  ['  </head>', `${head}${modules}  </head>`],
]);

// The files a module imports, and those they import.
function needed(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const text = fs.readFileSync(path.join(OUT, file), 'utf8');
  for (const [, from] of text.matchAll(/(?:^|\n)\s*(?:import|export)\b[^'";]*?from\s*'([^']+)'/g)) {
    if (from.startsWith('.')) needed(path.posix.join(path.posix.dirname(file), from), seen);
    else if (from === 'three') needed('lib/three/three.module.js', seen);
    else if (from.startsWith('three/addons/')) needed(from.replace('three/addons/', 'vendor/three-addons/'), seen);
  }
  return [...seen];
}

fs.writeFileSync(path.join(OUT, 'web-config.json'), `${JSON.stringify({ version, offline: !android, cloud: cloudHost ? { url: cloud.url, anonKey: cloud.anonKey } : null })}\n`);

if (!android) {
  fs.cpSync(path.join(ROOT, 'build/web'), path.join(OUT, 'icons'), { recursive: true });
  const icon = (size, purpose) => ({ src: `./icons/icon-${size}${purpose === 'maskable' ? '-maskable' : ''}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose });
  const manifest = {
    name: 'ShaperBuild',
    short_name: 'ShaperBuild',
    description: 'Sketch, model and print: precise 3D design.',
    id: './',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#141518',
    theme_color: '#1e1f23',
    categories: ['design', 'productivity'],
    icons: [icon(192, 'any'), icon(512, 'any'), icon(512, 'maskable')],
  };
  fs.writeFileSync(path.join(OUT, 'manifest.webmanifest'), `${JSON.stringify(manifest, null, 2)}\n`);

  // Working without internet: the service worker keeps every file, under a
  // name that changes when any of them does.
  const keep = files().filter((f) => f !== 'index.html');
  const mark = crypto.createHash('sha256');
  for (const f of ['index.html', ...keep]) mark.update(f).update(sha256(fs.readFileSync(path.join(OUT, f))));
  const sw = fs
    .readFileSync(path.join(ROOT, 'tools/web/sw.js'), 'utf8')
    .replace("'{{version}}'", () => JSON.stringify(`shaperbuild-${version}-${mark.digest('hex').slice(0, 12)}`))
    .replace("['{{files}}']", () => JSON.stringify(['./', ...keep.map((f) => `./${f}`)]));
  if (sw.includes('{{')) throw new Error('sw.js: something was not filled in');
  fs.writeFileSync(path.join(OUT, 'sw.js'), sw);
}

const total = files().reduce((sum, f) => sum + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`${path.relative(process.cwd(), OUT) || '.'}: ${files().length} files, ${(total / 1e6).toFixed(1)} MB, version ${version}`);

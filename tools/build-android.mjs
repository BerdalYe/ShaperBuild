// Makes the Android app: the web version (tools/build-web.mjs) in a window of
// its own (android/). It has no libraries, so Android's own build tools and a
// JDK are all it takes; ANDROID_HOME says where the tools are.
//   npm run android              -> dist/ShaperBuild-<version>.apk
//   npm run android -- --debug   -> one that Chrome's developer tools can look into
//
// Android only updates an app when both versions are signed with the same key.
// The key is never in the repository; it comes from the environment:
//   ANDROID_KEYSTORE (a file) or ANDROID_KEYSTORE_BASE64, and ANDROID_KEYSTORE_PASSWORD
// Without it the app is signed with a key made up on the spot, for testing.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_SDK = 29; // Android 10
const TARGET_SDK = 35;
const ALIAS = 'shaperbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(ROOT, ...p);
const debug = process.argv.includes('--debug');
const { version } = JSON.parse(fs.readFileSync(at('package.json'), 'utf8'));
const [major, minor, patch] = version.split(/[.-]/).map((n) => parseInt(n, 10) || 0);

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
if (!sdk) throw new Error('Set ANDROID_HOME to the Android SDK');
const newest = (dir) => fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop();
const tools = path.join(sdk, 'build-tools', newest(path.join(sdk, 'build-tools')));
const api = path.join(sdk, 'platforms', `android-${TARGET_SDK}`, 'android.jar');
if (!fs.existsSync(api)) throw new Error(`Install the SDK platform first: sdkmanager "platforms;android-${TARGET_SDK}"`);
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
const tool = (name, args, env) => run(path.join(tools, name), args, env);
const find = (dir, end) => fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(end)).map((f) => path.join(dir, f));

const BUILD = at('android/build');
const inBuild = (...p) => path.join(BUILD, ...p);
fs.rmSync(BUILD, { recursive: true, force: true });
fs.mkdirSync(inBuild('dex'), { recursive: true });

// The page and its files.
run(process.execPath, [at('tools/build-web.mjs'), '--android', '--out', inBuild('web')]);

// Texts, icons, the manifest and the page make up the package…
tool('aapt2', ['compile', '--dir', at('android/res'), '-o', inBuild('res.zip')]);
tool('aapt2', ['link', '-I', api, '--manifest', at('android/AndroidManifest.xml'), '-A', inBuild('web'), '--java', inBuild('gen'), '--min-sdk-version', `${MIN_SDK}`, '--target-sdk-version', `${TARGET_SDK}`, '--version-name', version, '--version-code', `${major * 10000 + minor * 100 + patch}`, ...(debug ? ['--debug-mode'] : []), '-o', inBuild('app.zip'), inBuild('res.zip')]);
// …and the code is added to it.
run('javac', ['-Xlint:all', '-Werror', '--release', '17', '-encoding', 'UTF-8', '-cp', api, '-d', inBuild('classes'), ...find(inBuild('gen'), '.java'), ...find(at('android/java'), '.java')]);
tool('d8', [debug ? '--debug' : '--release', '--lib', api, '--min-api', `${MIN_SDK}`, '--output', inBuild('dex'), ...find(inBuild('classes'), '.class')]);
run('zip', ['-q', '-j', inBuild('app.zip'), inBuild('dex/classes.dex')]);
tool('zipalign', ['-f', '4', inBuild('app.zip'), inBuild('app.apk')]);

let { ANDROID_KEYSTORE: key, ANDROID_KEYSTORE_PASSWORD: password } = process.env;
const text = process.env.ANDROID_KEYSTORE_BASE64;
const real = !!(key || text);
if (text) fs.writeFileSync((key = inBuild('release.keystore')), Buffer.from(text, 'base64'), { mode: 0o600 });
if (!real) {
  key = inBuild('test.keystore');
  password = crypto.randomUUID();
  run('keytool', ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass:env', 'KEY_PASSWORD', '-alias', ALIAS, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '30', '-dname', 'CN=ShaperBuild test'], { KEY_PASSWORD: password });
}
fs.mkdirSync(at('dist'), { recursive: true });
const apk = at('dist', `ShaperBuild-${version}${real ? '' : '-test'}.apk`);
try {
  tool('apksigner', ['sign', '--ks', key, '--ks-key-alias', ALIAS, '--ks-pass', 'env:KEY_PASSWORD', '--v4-signing-enabled', 'false', '--out', apk, inBuild('app.apk')], { KEY_PASSWORD: password });
} finally {
  if (text) fs.rmSync(key);
}
tool('apksigner', ['verify', '--print-certs', apk]);
console.log(`${path.relative(ROOT, apk)}: ${(fs.statSync(apk).size / 1e6).toFixed(1)} MB, version ${version}${real ? '' : ', signed with a test key'}`);

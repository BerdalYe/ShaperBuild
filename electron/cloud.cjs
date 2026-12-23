// ShaperBuild accounts in the desktop app (see src/core/cloud.js for how it
// talks to the server).
//
// Runs in the main process so the login (tokens) stays out of the window and
// is stored encrypted on this computer.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { createCloud, CloudError } = require('../src/core/cloud.js');

const CALLBACK_PORT = 45840;

let userData = null;
let safe = null;
let cloud = null;

// The project to talk to: electron/cloud-config.json, or the environment
// (SHAPER_SUPABASE_URL, SHAPER_SUPABASE_KEY, SHAPER_SUPABASE_GOOGLE).
function config() {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(path.join(__dirname, 'cloud-config.json'), 'utf8'));
  } catch {}
  const url = String(process.env.SHAPER_SUPABASE_URL || file.url || '').replace(/\/+$/, '');
  const key = String(process.env.SHAPER_SUPABASE_KEY || file.anonKey || '');
  const google = process.env.SHAPER_SUPABASE_GOOGLE ? process.env.SHAPER_SUPABASE_GOOGLE === '1' : !!file.google;
  return { url, key, google, configured: !!(url && key) };
}

// ---- the stored login ---------------------------------------------------------

const sessionFile = () => path.join(userData, 'cloud.json');

const store = {
  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(sessionFile(), 'utf8'));
      const text = raw.enc && safe?.isEncryptionAvailable() ? safe.decryptString(Buffer.from(raw.enc, 'base64')) : raw.plain;
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  },
  save(s) {
    if (!s) {
      fs.rmSync(sessionFile(), { force: true });
      return;
    }
    const text = JSON.stringify(s);
    const data = safe?.isEncryptionAvailable() ? { enc: safe.encryptString(text).toString('base64') } : { plain: text };
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(sessionFile(), JSON.stringify(data), { mode: 0o600 });
  },
};

// Electron's network stack (follows the computer's proxy settings), or
// plain fetch outside Electron.
function doFetch(url, opts) {
  try {
    const { net } = require('electron');
    if (net?.fetch) return net.fetch(url, opts);
  } catch {}
  return fetch(url, opts);
}

// Google: the browser signs in and comes back to this computer with a code
// (PKCE), which is swapped for a session.
let googleWait = null;
async function signInGoogle({ openUrl, timeoutMs = 300_000 } = {}) {
  const c = config();
  if (!c.configured || !c.google) throw new CloudError('Google sign-in is not set up');
  googleWait?.cancel();
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const redirect = `http://127.0.0.1:${CALLBACK_PORT}/auth/callback`;
  const code = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, redirect);
      if (u.pathname !== '/auth/callback') {
        res.writeHead(404).end();
        return;
      }
      const got = u.searchParams.get('code');
      const err = u.searchParams.get('error_description') || u.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8"><title>ShaperBuild</title><body style="font:16px system-ui;padding:48px;text-align:center"><h2>${got ? 'You are signed in to ShaperBuild' : 'Sign-in did not work'}</h2><p>You can close this tab and go back to ShaperBuild.</p></body>`);
      done(got ? null : new CloudError(err || 'Google sign-in was cancelled'), got);
    });
    const timer = setTimeout(() => done(new CloudError('Google sign-in took too long. Try again')), timeoutMs);
    let finished = false;
    function done(err, value) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      server.close();
      googleWait = null;
      if (err) reject(err);
      else resolve(value);
    }
    googleWait = { cancel: () => done(new CloudError('Google sign-in was cancelled')) };
    server.on('error', () => done(new CloudError('Could not start Google sign-in (port in use)')));
    server.listen(CALLBACK_PORT, '127.0.0.1', () => {
      openUrl(`${c.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirect)}&code_challenge=${challenge}&code_challenge_method=s256`);
    });
  });
  return cloud.signInWithCode({ code, verifier });
}

// ---- IPC -------------------------------------------------------------------------

function setup({ userData: dir, ipcMain, safeStorage, shell }) {
  userData = dir;
  safe = safeStorage;
  cloud = createCloud({ config, store, fetch: doFetch });
  const handle = (name, fn) =>
    ipcMain.handle(name, async (_e, arg = {}) => {
      try {
        return await fn(arg);
      } catch (err) {
        return { error: err.message, code: err.code || null };
      }
    });
  handle('cloud:state', cloud.state);
  handle('cloud:sign-up', cloud.signUp);
  handle('cloud:sign-in', cloud.signIn);
  handle('cloud:google', () => signInGoogle({ openUrl: (u) => shell.openExternal(u) }));
  handle('cloud:reset', cloud.resetPassword);
  handle('cloud:confirm-reset', cloud.confirmReset);
  handle('cloud:sign-out', cloud.signOut);
  handle('cloud:list', cloud.list);
  handle('cloud:save', cloud.save);
  handle('cloud:open', cloud.open);
  handle('cloud:rename', cloud.rename);
  handle('cloud:delete', cloud.remove);
  handle('cloud:delete-account', cloud.deleteAccount);
  return cloud;
}

module.exports = { setup, config, CALLBACK_PORT };

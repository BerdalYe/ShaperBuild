// Accounts and cloud designs, talking to Supabase over its HTTP API: Auth
// (email + password), the `projects` table (names, dates, thumbnails) and the
// `projects` storage bucket (the design files). Every user can only reach
// their own rows and files: the database enforces it (row level security, see
// supabase/schema.sql).
//
// Used by the desktop app's main process (electron/cloud.cjs) and by the
// browser and Android versions (src/platform/web.js), which differ in where
// the login is kept.
const BUCKET = 'projects';
const enc = encodeURIComponent;

export class CloudError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function fromAuth(body) {
  if (!body?.access_token) return null;
  return {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    expires_at: body.expires_at ? body.expires_at * 1000 : Date.now() + (body.expires_in || 3600) * 1000,
    user: { id: body.user?.id, email: body.user?.email || '' },
  };
}

// Supabase's messages, in words people use.
function friendly(status, body) {
  const raw = String(body?.error_description || body?.msg || body?.message || body?.error || '').trim();
  if (/invalid login credentials/i.test(raw)) return 'Wrong email or password';
  if (/email not confirmed/i.test(raw)) return 'Confirm your email first: open the link we sent you, then sign in';
  if (/already registered|already exists/i.test(raw)) return 'There is already an account with this email. Sign in instead';
  if (/password should be at least/i.test(raw)) return 'Use a password with at least 6 characters';
  if (/rate limit|too many/i.test(raw) || status === 429) return 'Too many tries. Wait a minute and try again';
  if (status === 401 || /jwt/i.test(raw)) return 'Your sign-in has run out. Sign in again';
  return raw || `The server said ${status}`;
}

function checkEmail(email, password) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())) throw new CloudError('Type a valid email address');
  if (password !== undefined && String(password).length < 6) throw new CloudError('Use a password with at least 6 characters');
}

// config(): { url, key, google, configured }
// store: { load() → session or null, save(session or null) }
// fetch: how to reach the server
export function createCloud({ config, store, fetch: doFetch }) {
  // { access_token, refresh_token, expires_at, user: { id, email } }
  let session = store.load();

  function saveSession(s) {
    session = s;
    store.save(s);
  }

  async function call(method, route, { body, headers = {}, auth = true, raw = false } = {}) {
    const c = config();
    if (!c.configured) throw new CloudError('Accounts are not set up in this copy of ShaperBuild', 0, 'not_configured');
    const h = { apikey: c.key, ...headers };
    if (auth) {
      const token = await accessToken();
      h.Authorization = `Bearer ${token}`;
    }
    let payload = body;
    if (body !== undefined && !(body instanceof Uint8Array)) {
      payload = JSON.stringify(body);
      h['Content-Type'] ??= 'application/json';
    }
    let res;
    try {
      res = await doFetch(`${c.url}${route}`, { method, headers: h, body: payload });
    } catch {
      throw new CloudError('Could not reach the ShaperBuild cloud. Check your internet connection', 0, 'offline');
    }
    if (raw && res.ok) return new Uint8Array(await res.arrayBuffer());
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text };
    }
    if (!res.ok) throw new CloudError(friendly(res.status, data), res.status, data?.error_code || data?.code);
    return data;
  }

  // A login token that still works. Calls made at the same time share one
  // renewal: each renewal token can be used only once.
  let renewing = null;
  async function accessToken() {
    if (!session) throw new CloudError('Sign in first', 401, 'signed_out');
    if (session.expires_at - Date.now() > 60_000) return session.access_token;
    renewing ??= renew(session).finally(() => (renewing = null));
    return renewing;
  }

  async function renew(old) {
    try {
      const next = fromAuth(await call('POST', '/auth/v1/token?grant_type=refresh_token', { auth: false, body: { refresh_token: old.refresh_token } }));
      if (!next) throw new CloudError('Your sign-in has run out. Sign in again', 401);
      // Signed out, or in as someone else, meanwhile: keep that.
      if (session !== old) throw new CloudError('Sign in first', 401, 'signed_out');
      saveSession(next);
      return next.access_token;
    } catch (err) {
      // Only when the login itself is refused, not when the server is busy or down.
      if (session === old && [400, 401, 403].includes(err.status)) saveSession(null);
      throw err;
    }
  }

  // ---- accounts ----------------------------------------------------------------

  function state() {
    const c = config();
    return { configured: c.configured, google: c.configured && c.google, user: session ? { email: session.user.email } : null };
  }

  async function signUp({ email, password }) {
    checkEmail(email, password);
    const body = await call('POST', '/auth/v1/signup', { auth: false, body: { email: email.trim(), password } });
    const s = fromAuth(body);
    if (s) {
      saveSession(s);
      return { ...state(), confirm: false };
    }
    // The project asks new users to confirm their email first.
    return { ...state(), confirm: true };
  }

  async function signIn({ email, password }) {
    checkEmail(email, password);
    const body = await call('POST', '/auth/v1/token?grant_type=password', { auth: false, body: { email: email.trim(), password } });
    saveSession(fromAuth(body));
    return state();
  }

  // A code from a browser sign-in (Google) is swapped for a session.
  async function signInWithCode({ code, verifier }) {
    const body = await call('POST', '/auth/v1/token?grant_type=pkce', { auth: false, body: { auth_code: code, code_verifier: verifier } });
    saveSession(fromAuth(body));
    return state();
  }

  async function resetPassword({ email }) {
    checkEmail(email);
    await call('POST', '/auth/v1/recover', { auth: false, body: { email: email.trim() } });
    return { sent: true };
  }

  // The code from the "choose a new password" email, and the new password:
  // the code signs in, then the password is changed.
  async function confirmReset({ email, code, password }) {
    checkEmail(email, password);
    if (!/^\d{6,10}$/.test(String(code || '').trim())) throw new CloudError('Type the code from the email');
    let body;
    try {
      body = await call('POST', '/auth/v1/verify', { auth: false, body: { type: 'recovery', email: email.trim(), token: String(code).trim() } });
    } catch (err) {
      if (err.status === 403 || /expired|invalid/i.test(err.message)) throw new CloudError('That code is wrong or has run out. Ask for a new one');
      throw err;
    }
    saveSession(fromAuth(body));
    await call('PUT', '/auth/v1/user', { body: { password } });
    return state();
  }

  async function signOut() {
    if (session) await call('POST', '/auth/v1/logout', {}).catch(() => {});
    saveSession(null);
    return state();
  }

  // ---- designs -------------------------------------------------------------------

  const fileOf = (id) => `${session.user.id}/${id}.shaperbuild`;

  async function list() {
    return call('GET', '/rest/v1/projects?select=id,name,updated_at,size,thumb&order=updated_at.desc');
  }

  // Save a design. A new one gets an id; an existing one is replaced, unless
  // someone changed it since `expected` (its updated_at when it was opened):
  // then { conflict: true } comes back and nothing is changed.
  async function save({ id = null, name, bytes, thumb = null, expected = null, force = false }) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!String(name || '').trim()) throw new CloudError('Give the design a name');
    if (id && !force) {
      const [row] = await call('GET', `/rest/v1/projects?id=eq.${enc(id)}&select=updated_at`);
      if (!row) id = null; // deleted meanwhile: save as new
      else if (expected && row.updated_at !== expected) return { conflict: true, updated_at: row.updated_at };
    }
    const isNew = !id;
    if (isNew) {
      const [row] = await call('POST', '/rest/v1/projects', { headers: { Prefer: 'return=representation' }, body: { name: name.trim(), size: data.length, thumb } });
      id = row.id;
    }
    try {
      await call('POST', `/storage/v1/object/${BUCKET}/${fileOf(id)}`, { headers: { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' }, body: data });
    } catch (err) {
      // Don't leave a design without a file in the list.
      if (isNew) await call('DELETE', `/rest/v1/projects?id=eq.${enc(id)}`).catch(() => {});
      throw err;
    }
    const [row] = await call('PATCH', `/rest/v1/projects?id=eq.${enc(id)}`, {
      headers: { Prefer: 'return=representation' },
      body: { name: name.trim(), size: data.length, thumb, updated_at: new Date().toISOString() },
    });
    return { id, name: row.name, updated_at: row.updated_at };
  }

  async function open({ id }) {
    const [row] = await call('GET', `/rest/v1/projects?id=eq.${enc(id)}&select=id,name,updated_at`);
    if (!row) throw new CloudError('That design is no longer in your cloud');
    const bytes = await call('GET', `/storage/v1/object/authenticated/${BUCKET}/${fileOf(id)}`, { raw: true });
    return { ...row, bytes };
  }

  async function rename({ id, name }) {
    if (!String(name || '').trim()) throw new CloudError('Give the design a name');
    const [row] = await call('PATCH', `/rest/v1/projects?id=eq.${enc(id)}`, { headers: { Prefer: 'return=representation' }, body: { name: name.trim() } });
    return row;
  }

  async function remove({ id }) {
    await call('DELETE', `/storage/v1/object/${BUCKET}`, { body: { prefixes: [fileOf(id)] } });
    await call('DELETE', `/rest/v1/projects?id=eq.${enc(id)}`);
    return { deleted: id };
  }

  // Delete every design, then the account itself (supabase/schema.sql has
  // the delete_account function), then sign out.
  async function deleteAccount() {
    const rows = await list();
    if (rows.length) await call('DELETE', `/storage/v1/object/${BUCKET}`, { body: { prefixes: rows.map((r) => fileOf(r.id)) } });
    await call('POST', '/rest/v1/rpc/delete_account', { body: {} });
    saveSession(null);
    return state();
  }

  return { state, signUp, signIn, signInWithCode, resetPassword, confirmReset, signOut, list, save, open, rename, remove, deleteAccount };
}

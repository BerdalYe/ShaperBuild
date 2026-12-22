// Signing in and saving to the cloud, against a pretend server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fakeSupabase } from '../e2e/fakesupabase.mjs';

const desktop = createRequire(import.meta.url)('../../electron/cloud.cjs');

test('a busy server never signs you out or leaves an empty design', async () => {
  const real = await fakeSupabase();
  // In front of it: a door that can answer "busy" for some addresses.
  let busy = () => false;
  const seen = [];
  const door = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    seen.push(`${req.method} ${req.url}`);
    if (busy(req)) return res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"message":"busy"}');
    const { host, connection, 'content-length': size, 'transfer-encoding': te, ...headers } = req.headers;
    const r = await fetch(real.url + req.url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
    res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json' }).end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((resolve) => door.listen(0, '127.0.0.1', resolve));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shaper-cloud-'));
  process.env.SHAPER_SUPABASE_URL = `http://127.0.0.1:${door.address().port}`;
  process.env.SHAPER_SUPABASE_KEY = real.key;
  const file = path.join(dir, 'cloud.json');
  let cloud = null;
  const setup = () => (cloud = desktop.setup({ userData: dir, ipcMain: { handle() {} }, safeStorage: null, shell: null }));
  // The login kept on disk, with its token run out.
  const runOut = () => {
    const s = JSON.parse(JSON.parse(fs.readFileSync(file, 'utf8')).plain);
    fs.writeFileSync(file, JSON.stringify({ plain: JSON.stringify({ ...s, expires_at: 0 }) }));
    setup();
  };
  try {
    setup();
    await cloud.signUp({ email: 'maker@example.com', password: crypto.randomBytes(9).toString('hex') });
    assert.equal(cloud.state().user.email, 'maker@example.com');

    // Saving a new design fails half-way: no design without a file.
    busy = (req) => req.url.startsWith('/storage/');
    await assert.rejects(cloud.save({ name: 'Box', bytes: new Uint8Array([1, 2]) }));
    assert.equal(real.rows.size, 0);
    busy = () => false;
    const saved = await cloud.save({ name: 'Box', bytes: new Uint8Array([1, 2]) });
    // Saving over it fails: the design stays.
    busy = (req) => req.url.startsWith('/storage/');
    await assert.rejects(cloud.save({ id: saved.id, name: 'Box', bytes: new Uint8Array([3]) }));
    assert.equal(real.rows.size, 1);

    // The server is busy when the login must be renewed: still signed in.
    runOut();
    busy = (req) => req.url.includes('refresh_token');
    await assert.rejects(cloud.list());
    assert.ok(cloud.state().user, 'still signed in');
    // Several calls at once renew the login once.
    busy = () => false;
    seen.length = 0;
    const lists = await Promise.all([cloud.list(), cloud.list(), cloud.list()]);
    assert.deepEqual(lists.map((l) => l.length), [1, 1, 1]);
    assert.equal(seen.filter((s) => s.includes('refresh_token')).length, 1);

    // A login the server refuses is over.
    const s = JSON.parse(JSON.parse(fs.readFileSync(file, 'utf8')).plain);
    fs.writeFileSync(file, JSON.stringify({ plain: JSON.stringify({ ...s, refresh_token: 'gone', expires_at: 0 }) }));
    setup();
    await assert.rejects(cloud.list());
    assert.equal(cloud.state().user, null);
  } finally {
    door.close();
    real.close();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.SHAPER_SUPABASE_URL;
    delete process.env.SHAPER_SUPABASE_KEY;
  }
});

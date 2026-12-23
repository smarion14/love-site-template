import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'us-test-'));
let server, base, db;
// 1x1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

before(async () => {
  const made = createApp({ dataDir, viewPasscode: 'sunflower', adminPassword: 'admin-secret-long', secret: 'test-secret' });
  db = made.db;
  server = made.app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const post = (url, body, cookie) =>
  fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: JSON.stringify(body) });
const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0];

test('content is locked without a session', async () => {
  assert.equal((await fetch(base + '/api/content')).status, 401);
});

test('viewer passcode unlocks content but not admin routes', async () => {
  assert.equal((await post('/api/login', { passcode: 'nope' })).status, 401);
  const res = await post('/api/login', { passcode: 'sunflower' });
  assert.equal(res.status, 200);
  const cookie = cookieOf(res);
  const content = await (await fetch(base + '/api/content', { headers: { cookie } })).json();
  assert.equal(content.role, 'viewer');
  assert.equal(content.notes.length, 4, 'seeded notes');
  const put = await fetch(base + '/api/settings', { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: '{"partnerName":"x"}' });
  assert.equal(put.status, 401);
  // the admin password does not work on the viewer form
  assert.equal((await post('/api/login', { passcode: 'admin-secret-long' })).status, 401);
});

test('forged or tampered cookies are rejected', async () => {
  const viewer = cookieOf(await post('/api/login', { passcode: 'sunflower' }));
  const forged = viewer.replace('us_session=viewer', 'us_session=admin');
  const res = await fetch(base + '/api/settings', { method: 'PUT', headers: { cookie: forged, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 401);
});

test('admin uploads, validates and serves photos only to logged-in users', async () => {
  const cookie = cookieOf(await post('/api/admin/login', { password: 'admin-secret-long' }));
  const send = (buf, name, slot = 'wall') => {
    const fd = new FormData();
    fd.append('photo', new Blob([buf]), name);
    fd.append('slot', slot);
    fd.append('caption', 'us');
    return fetch(base + '/api/photos', { method: 'POST', headers: { cookie }, body: fd });
  };
  assert.equal((await send(Buffer.from('<script>alert(1)</script>'), 'evil.png')).status, 400, 'non-image rejected');
  const ok = await send(PNG, 'a.png');
  assert.equal(ok.status, 201);
  const { url } = await ok.json();
  assert.match(url, /^\/uploads\/[a-f0-9]{32}\.png$/);
  assert.equal((await fetch(base + url)).status, 401, 'photo hidden without session');
  assert.equal((await fetch(base + url, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(base + '/uploads/..%2F..%2Flove.db', { headers: { cookie } })).status, 404);

  // the tied pair keeps one photo per side
  await send(PNG, 'you1.png', 'you');
  await send(PNG, 'you2.png', 'you');
  const content = await (await fetch(base + '/api/content', { headers: { cookie } })).json();
  assert.equal(content.photos.filter((p) => p.slot === 'you').length, 1);

  // circle photos are stored in settings and replace the previous file
  const av1 = await (await send(PNG, 'kid.png', 'avatar-me')).json();
  const av2 = await (await send(PNG, 'kid2.png', 'avatar-me')).json();
  const withAvatar = await (await fetch(base + '/api/content', { headers: { cookie } })).json();
  assert.equal(`/uploads/${withAvatar.settings.avatarMe}`, av2.url);
  assert.equal((await fetch(base + av1.url, { headers: { cookie } })).status, 404, 'old circle photo removed');
  assert.equal((await fetch(base + av2.url)).status, 401, 'circle photo hidden without session');

  const bad = await fetch(base + '/api/settings', { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: '{"accent":"red;}"}' });
  assert.equal(bad.status, 400);
  const good = await fetch(base + '/api/settings', { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: '{"partnerName":"Mia","since":"2024-02-14"}' });
  assert.equal((await good.json()).partnerName, 'Mia');
});

test('login is rate limited', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await post('/api/login', { passcode: 'guess' + i });
  assert.equal(last.status, 429);
});

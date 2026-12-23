import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { createLimiter } from '../server/limiter.js';
import { stripMetadata } from '../server/metadata.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'us-sec-'));
const opts = { dataDir, viewPasscode: 'sunflower', adminPassword: 'admin-secret-long', secret: 'test-secret' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const open = [];
async function start(extra) {
  const made = createApp({ ...opts, ...extra });
  const server = made.app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  open.push(() => { server.close(); made.db.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
let base;
before(async () => { base = await start(); });
after(() => { open.forEach((f) => f()); fs.rmSync(dataDir, { recursive: true, force: true }); });

const json = { 'content-type': 'application/json' };
const login = async (b = base, headers = {}) => {
  const res = await fetch(b + '/api/admin/login', { method: 'POST', headers: { ...json, ...headers }, body: '{"password":"admin-secret-long"}' });
  return { res, cookie: res.headers.get('set-cookie')?.split(';')[0] };
};

test('changing a password ends the sessions made with the old one', async () => {
  const { cookie } = await login();
  const changed = await start({ adminPassword: 'a-new-admin-secret' });
  assert.equal((await fetch(base + '/api/content', { headers: { cookie } })).status, 200);
  assert.equal((await fetch(changed + '/api/content', { headers: { cookie } })).status, 401);
});

test('writes sent from another site are refused', async () => {
  assert.equal((await login(base, { 'sec-fetch-site': 'cross-site' })).res.status, 403);
  assert.equal((await login(base, { 'sec-fetch-site': 'same-site' })).res.status, 403);
  assert.equal((await login(base, { 'sec-fetch-site': 'same-origin' })).res.status, 200);
});

test('security headers are set, and the strict ones in production', async () => {
  const dev = await fetch(base + '/api/content');
  assert.equal(dev.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(dev.headers.get('cache-control'), 'no-store');
  const prod = await start({ production: true });
  const res = await fetch(prod + '/api/content');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/);
  assert.match(res.headers.get('strict-transport-security'), /max-age=\d+/);
  const set = (await login(prod)).res.headers.get('set-cookie');
  assert.match(set, /^__Host-us_session=/);
  assert.match(set, /HttpOnly; SameSite=Strict; Path=\/; Max-Age=\d+; Secure$/);
});

test('bad requests are 4xx, not 500', async () => {
  const { cookie } = await login();
  const charset = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json; charset=foo' }, body: '{}' });
  assert.equal(charset.status, 415);
  const cut = await fetch(base + '/api/photos', { method: 'POST', headers: { cookie, 'content-type': 'multipart/form-data; boundary=x' }, body: '--x\r\nContent-Disposition: form-data; name="photo"; filename="a.png"\r\n\r\nabc' });
  assert.equal(cut.status, 400);
  for (const body of ['{"since":["2024-02-14"]}', '{"since":"2024-02-31"}', '{"accent":["#ffffff"]}']) {
    assert.equal((await fetch(base + '/api/settings', { method: 'PUT', headers: { ...json, cookie }, body })).status, 400, body);
  }
  const many = new FormData();
  for (let i = 0; i < 40; i++) many.append('f' + i, 'x');
  assert.equal((await fetch(base + '/api/photos', { method: 'POST', headers: { cookie }, body: many })).status, 400);
});

test('a correct login is never counted as a failed try', async () => {
  for (let i = 0; i < 15; i++) assert.equal((await login()).res.status, 200);
});

test('limiter: lockouts double, addresses are separate, and there is a daily cap across all of them', () => {
  let t = 0;
  const l = createLimiter({ dailyTotal: 30, now: () => t });
  const MIN = 60000;
  const fail10 = (ip) => { for (let i = 0; i < 10; i++) l.fail(ip); };
  fail10('1.1.1.1');
  assert.equal(l.retryAfter('1.1.1.1'), 15 * 60);
  assert.equal(l.retryAfter('2.2.2.2'), 0);
  t += 16 * MIN;
  assert.equal(l.retryAfter('1.1.1.1'), 0);
  fail10('1.1.1.1');
  assert.equal(l.retryAfter('1.1.1.1'), 30 * 60, 'second lockout is twice as long');
  fail10('3.3.3.3');
  assert.ok(l.retryAfter('9.9.9.9') > 0, 'daily cap reached: everyone waits');
  t += 24 * 60 * MIN;
  assert.equal(l.retryAfter('9.9.9.9'), 0);
});

test('limiter: one IPv6 network counts as one address', () => {
  const l = createLimiter({});
  for (let i = 1; i <= 10; i++) l.fail(`2001:db8:1:2::${i}`);
  assert.ok(l.retryAfter('2001:db8:1:2:aaaa::1') > 0);
  assert.equal(l.retryAfter('2001:db8:1:3::1'), 0);
  for (let i = 0; i < 10; i++) l.fail('::ffff:5.5.5.5');
  assert.equal(l.retryAfter('::ffff:6.6.6.6'), 0, 'mapped IPv4 addresses stay separate');
});

// --- photo metadata ---
const seg = (marker, body) => { const h = Buffer.alloc(4); h[0] = 0xff; h[1] = marker; h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
const exif = (orientation) => {
  const b = Buffer.alloc(26);
  b.write('II*\0', 0, 'latin1'); b.writeUInt32LE(8, 4); b.writeUInt16LE(1, 8);
  b.writeUInt16LE(0x112, 10); b.writeUInt16LE(3, 12); b.writeUInt32LE(1, 14); b.writeUInt16LE(orientation, 18);
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), b, Buffer.from('GPS-SECRET')]);
};
const SCAN = Buffer.concat([seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4])]);
const EOI = Buffer.from([0xff, 0xd9]);

test('JPEG: location data goes, picture data and rotation stay', () => {
  const dqt = seg(0xdb, Buffer.alloc(65, 7));
  const icc = seg(0xe2, Buffer.from('ICC_PROFILE\0colour'));
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, exif(6)), seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0GPS-SECRET')), icc, seg(0xe2, Buffer.from('MPF\0GPS-SECRET')), dqt, SCAN, EOI, Buffer.from('trailer GPS-SECRET')]);
  const out = stripMetadata(jpg, 'jpg');
  assert.ok(!out.includes('GPS-SECRET'));
  assert.ok(out.includes(dqt) && out.includes(icc) && out.includes(SCAN));
  assert.ok(out.subarray(-2).equals(EOI));
  const at = out.indexOf('Exif\0\0');
  assert.ok(at > 0, 'rotation tag kept');
  assert.equal(out.readUInt16BE(at + 6 + 18), 6);
  assert.ok(stripMetadata(out, 'jpg').equals(out), 'running it twice changes nothing');
});

test('PNG and WebP: text and EXIF chunks go, the rest is untouched', () => {
  assert.ok(stripMetadata(PNG, 'png').equals(PNG));
  const chunk = Buffer.concat([Buffer.from([0, 0, 0, 10]), Buffer.from('eXIfGPS-SECRET'), Buffer.alloc(4)]);
  assert.ok(stripMetadata(Buffer.concat([PNG.subarray(0, 33), chunk, PNG.subarray(33)]), 'png').equals(PNG));

  const riff = (chunks) => {
    const body = Buffer.concat(chunks.map(([id, d]) => { const h = Buffer.alloc(8); h.write(id, 'latin1'); h.writeUInt32LE(d.length, 4); return Buffer.concat([h, d, Buffer.alloc(d.length % 2)]); }));
    const h = Buffer.alloc(12); h.write('RIFF', 'latin1'); h.writeUInt32LE(body.length + 4, 4); h.write('WEBP', 8, 'latin1');
    return Buffer.concat([h, body]);
  };
  const x = (flags) => Buffer.from([flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const out = stripMetadata(riff([['VP8X', x(0x1c)], ['VP8 ', Buffer.from('pic')], ['EXIF', Buffer.from('GPS-SECRET')], ['XMP ', Buffer.from('GPS-SECRET')]]), 'webp');
  assert.ok(out.equals(riff([['VP8X', x(0x10)], ['VP8 ', Buffer.from('pic')]])));
});

test('PNG and WebP keep the rotation and nothing else', () => {
  const tiff = exif(6).subarray(6);
  const len = Buffer.alloc(4); len.writeUInt32BE(tiff.length);
  const png = Buffer.concat([PNG.subarray(0, 33), len, Buffer.from('eXIf'), tiff, Buffer.alloc(4), PNG.subarray(33)]);
  const vp8x = Buffer.from('VP8X\x0a\0\0\0\x08\0\0\0\0\0\0\0\0\0', 'latin1');
  const eh = Buffer.alloc(8); eh.write('EXIF', 'latin1'); eh.writeUInt32LE(tiff.length, 4);
  const body = Buffer.concat([Buffer.from('WEBP'), vp8x, eh, tiff, Buffer.alloc(tiff.length % 2)]);
  const rh = Buffer.alloc(8); rh.write('RIFF', 'latin1'); rh.writeUInt32LE(body.length, 4);
  for (const [file, ext] of [[png, 'png'], [Buffer.concat([rh, body]), 'webp']]) {
    const out = stripMetadata(file, ext);
    assert.ok(!out.includes('GPS-SECRET'), ext);
    const at = out.indexOf('MM\0*');
    assert.ok(at > 0, `${ext} rotation kept`);
    assert.equal(out.readUInt16BE(at + 18), 6);
    assert.ok(stripMetadata(out, ext).equals(out), `${ext} twice changes nothing`);
  }
});

test('JPEG with stray bytes between segments is accepted, as browsers do', () => {
  const dqt = seg(0xdb, Buffer.alloc(65, 7));
  const out = stripMetadata(Buffer.concat([Buffer.from([0xff, 0xd8]), dqt, Buffer.alloc(3), SCAN, EOI]), 'jpg');
  assert.ok(out.equals(Buffer.concat([Buffer.from([0xff, 0xd8]), dqt, SCAN, EOI])));
});

test('a passcode that is not text is a wrong passcode, not a crash', async () => {
  for (const passcode of [{ toString: 1 }, ['sunflower'], 5, null]) {
    assert.equal((await fetch(base + '/api/login', { method: 'POST', headers: json, body: JSON.stringify({ passcode }) })).status, 401);
  }
});

test('one address cannot use up the daily cap for everyone', () => {
  let t = 0;
  const l = createLimiter({ dailyTotal: 60, now: () => t });
  while (t < 23 * 3600e3) { if (!l.retryAfter('6.6.6.6')) l.fail('6.6.6.6'); t += 1000; }
  assert.equal(l.retryAfter('7.7.7.7'), 0);
});

test('damaged files are refused, not stored', async () => {
  for (const [buf, ext] of [[Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0, 0, 0, 0, 0, 0]), 'jpg'], [PNG.subarray(0, 40), 'png']]) assert.equal(stripMetadata(buf, ext), null);
  const { cookie } = await login();
  const fd = new FormData();
  fd.append('photo', new Blob([PNG.subarray(0, 40)]), 'cut.png');
  assert.equal((await fetch(base + '/api/photos', { method: 'POST', headers: { cookie }, body: fd })).status, 400);
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'uploads')), []);
});

test('on Fly.io each visitor gets their own login limit, and a made-up address does not help', async () => {
  const fly = await start({ production: true, proxyHops: 2 });
  // Fly sends "<whatever the visitor sent>, <visitor>, <the site's own address>"
  const guess = (forwarded) => fetch(fly + '/api/login', { method: 'POST', headers: { ...json, 'x-forwarded-for': forwarded }, body: '{"passcode":"nope"}' });
  for (let i = 0; i < 10; i++) await guess(`10.0.0.${i}, 1.1.1.1, 66.241.1.1`);
  assert.equal((await guess('10.9.9.9, 1.1.1.1, 66.241.1.1')).status, 429);
  assert.equal((await guess('2.2.2.2, 66.241.1.1')).status, 401);
});

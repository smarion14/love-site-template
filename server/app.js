import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openDb, getSettings, saveSettings } from './db.js';
import { createLimiter } from './limiter.js';
import { stripMetadata } from './metadata.js';

const NOTE_COLORS = ['butter', 'pink', 'mint', 'sky'];
const DAY_MS = 24 * 3600 * 1000;
const SESSION_MS = { viewer: 30 * DAY_MS, admin: 7 * DAY_MS };
const MAX_UPLOAD = 15 * 1024 * 1024;

class BadRequest extends Error {}

// text field from a request body: trimmed, length-capped, else 400
function text(v, max, name) {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || v.length > max) throw new BadRequest(`${name} must be text up to ${max} characters`);
  return v.trim();
}

// file type from magic bytes, never from the client's claimed mimetype
function imageExt(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

// only what the built site loads: its own files, Google Fonts, and inline SVG images
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
  "img-src 'self' data:", "connect-src 'self'", "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'"
].join('; ');

function safeEqual(a, b) {
  const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

export function createApp({ dataDir, viewPasscode, adminPassword, secret, production = false, proxyHops = 1 }) {
  if (!viewPasscode || !adminPassword || !secret) throw new Error('VIEW_PASSCODE, ADMIN_PASSWORD and SESSION_SECRET are required');
  if (viewPasscode === adminPassword) throw new Error('VIEW_PASSCODE and ADMIN_PASSWORD must differ');

  const db = openDb(dataDir);
  const uploadDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });

  // __Host- makes the browser refuse the cookie unless it is Secure and set by this exact host
  const COOKIE = production ? '__Host-us_session' : 'us_session';
  const hmac = (key, body) => crypto.createHmac('sha256', key).update(body).digest('base64url');
  // each role's key includes its password, so changing the password ends every session made with the old one
  const keys = { viewer: hmac(secret, `viewer:${viewPasscode}`), admin: hmac(secret, `admin:${adminPassword}`) };
  const sign = (role) => {
    const body = `${role}.${Date.now() + SESSION_MS[role]}`;
    return `${body}.${hmac(keys[role], body)}`;
  };
  const roleOf = (req) => {
    const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.cookie || '');
    if (!m) return null;
    const [role, exp, sig] = m[1].split('.');
    if (!sig || !Object.hasOwn(keys, role) || !(Number(exp) > Date.now())) return null;
    return safeEqual(sig, hmac(keys[role], `${role}.${exp}`)) ? role : null;
  };
  const setSession = (res, value, maxAgeSec) =>
    res.setHeader('Set-Cookie', `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${production ? '; Secure' : ''}`);
  const need = (...roles) => (req, res, next) => {
    const role = roleOf(req);
    if (!role || !roles.includes(role)) return res.status(401).json({ error: 'locked' });
    req.role = role;
    next();
  };
  const viewer = need('viewer', 'admin');
  const admin = need('admin');

  // The passcode is short, so guesses from all addresses together are capped per day too.
  // The admin form has no shared cap: a stranger must not be able to lock the owner out.
  const limits = { viewer: createLimiter({ dailyTotal: 60 }), admin: createLimiter() };
  const loginRoute = (role, field, expected, wrong) => (req, res) => {
    const wait = limits[role].retryAfter(req.ip);
    if (wait) return res.status(429).set('Retry-After', String(wait)).json({ error: 'Too many tries. Wait a bit.' });
    const given = req.body?.[field];
    if (typeof given !== 'string' || !safeEqual(given, expected)) {
      limits[role].fail(req.ip);
      return res.status(401).json({ error: wrong });
    }
    limits[role].clear(req.ip);
    setSession(res, sign(role), SESSION_MS[role] / 1000);
    res.json({ role });
  };

  const app = express();
  app.disable('x-powered-by');
  // The login limits need the visitor's real address, which the host's proxy puts in X-Forwarded-For.
  // proxyHops counts from the right: 1 on most hosts, 2 on Fly.io, which adds the site's own address last.
  if (production) app.set('trust proxy', proxyHops);

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    });
    // Vite's dev server needs inline scripts and plain http
    if (production) res.set({ 'Content-Security-Policy': CSP, 'Strict-Transport-Security': 'max-age=31536000' });
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // browsers say where a request came from: a write from any other site is forged
    const from = req.get('sec-fetch-site');
    if (!['GET', 'HEAD'].includes(req.method) && from && from !== 'same-origin') return res.status(403).json({ error: 'wrong site' });
    next();
  });
  app.use(express.json({ limit: '100kb' }));

  app.post('/api/login', loginRoute('viewer', 'passcode', viewPasscode, 'Not quite. Try again?'));
  app.post('/api/admin/login', loginRoute('admin', 'password', adminPassword, 'Wrong password'));

  app.post('/api/logout', (req, res) => {
    setSession(res, '', 0);
    res.json({ ok: true });
  });

  const content = (role) => ({
    role,
    settings: getSettings(db),
    photos: db.prepare('select * from photos order by slot, position, id').all().map((p) => ({ ...p, url: `/uploads/${p.file}` })),
    notes: db.prepare('select * from notes order by position, id').all()
  });

  app.get('/api/content', viewer, (req, res) => res.json(content(req.role)));

  app.get('/uploads/:name', viewer, (req, res) => {
    if (!/^[a-f0-9]{32}\.(jpg|png|gif|webp)$/.test(req.params.name)) return res.status(404).end();
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.sendFile(path.join(uploadDir, req.params.name), (err) => err && !res.headersSent && res.status(404).end());
  });

  app.put('/api/settings', admin, (req, res) => {
    const b = req.body || {};
    const next = {};
    if (b.partnerName !== undefined) next.partnerName = text(b.partnerName, 60, 'partnerName');
    if (b.yourName !== undefined) next.yourName = text(b.yourName, 60, 'yourName');
    if (b.since !== undefined) {
      // the round trip catches days that don't exist, like 31 February
      const d = typeof b.since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.since) ? new Date(b.since) : NaN;
      if (isNaN(d) || d.toISOString().slice(0, 10) !== b.since) throw new BadRequest('since must be YYYY-MM-DD');
      next.since = b.since;
    }
    if (b.accent !== undefined) {
      if (typeof b.accent !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(b.accent)) throw new BadRequest('accent must be a #rrggbb colour');
      next.accent = b.accent;
    }
    saveSettings(db, next);
    res.json(getSettings(db));
  });

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1, fields: 8, fieldSize: 4096, fieldNameSize: 40 } }).single('photo');
  // a cut-off or malformed upload is the sender's mistake, not a server error
  const receivePhoto = (req, res, next) => upload(req, res, (err) => next(err && !(err instanceof multer.MulterError) ? new BadRequest('the upload was cut off or malformed') : err));

  app.post('/api/photos', admin, receivePhoto, (req, res) => {
    if (!req.file) throw new BadRequest('photo file is required');
    const ext = imageExt(req.file.buffer);
    if (!ext) throw new BadRequest('photo must be a JPEG, PNG, GIF or WebP image');
    const image = stripMetadata(req.file.buffer, ext);
    if (!image) throw new BadRequest('that photo file is damaged');
    const slot = req.body.slot || 'wall';
    if (!['wall', 'you', 'me', 'avatar-you', 'avatar-me'].includes(slot)) throw new BadRequest('slot must be wall, you, me, avatar-you or avatar-me');
    const caption = text(req.body.caption ?? '', 80, 'caption');
    const date = text(req.body.date ?? '', 30, 'date');
    const back = text(req.body.back ?? '', 280, 'back');
    const file = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(uploadDir, file), image);
    if (slot.startsWith('avatar-')) {
      // circle photos live in settings, one per side; the old file is replaced
      const key = slot === 'avatar-you' ? 'avatarYou' : 'avatarMe';
      const old = getSettings(db)[key];
      saveSettings(db, { [key]: file });
      if (old) fs.rmSync(path.join(uploadDir, old), { force: true });
      return res.status(201).json({ url: `/uploads/${file}` });
    }
    // the tied pair holds one photo per side: the new one goes in first, so a failure never loses the old one
    const replaced = slot === 'wall' ? [] : db.prepare('select id, file from photos where slot = ?').all(slot);
    const position = db.prepare('select coalesce(max(position), -1) + 1 as p from photos where slot = ?').get(slot).p;
    const { lastInsertRowid } = db
      .prepare('insert into photos (slot, file, caption, date, back, position) values (?, ?, ?, ?, ?, ?)')
      .run(slot, file, caption, date, back, position);
    for (const old of replaced) {
      db.prepare('delete from photos where id = ?').run(old.id);
      fs.rmSync(path.join(uploadDir, old.file), { force: true });
    }
    res.status(201).json({ id: Number(lastInsertRowid), url: `/uploads/${file}` });
  });

  app.patch('/api/photos/:id', admin, (req, res) => {
    const p = db.prepare('select * from photos where id = ?').get(Number(req.params.id));
    if (!p) return res.status(404).json({ error: 'not found' });
    const b = req.body || {};
    const caption = text(b.caption, 80, 'caption') ?? p.caption;
    const date = text(b.date, 30, 'date') ?? p.date;
    const back = text(b.back, 280, 'back') ?? p.back;
    const position = Number.isSafeInteger(b.position) ? b.position : p.position;
    db.prepare('update photos set caption = ?, date = ?, back = ?, position = ? where id = ?').run(caption, date, back, position, p.id);
    res.json({ ok: true });
  });

  app.delete('/api/photos/:id', admin, (req, res) => {
    const p = db.prepare('select * from photos where id = ?').get(Number(req.params.id));
    if (!p) return res.status(404).json({ error: 'not found' });
    db.prepare('delete from photos where id = ?').run(p.id);
    fs.rmSync(path.join(uploadDir, p.file), { force: true });
    res.json({ ok: true });
  });

  const noteColor = (c) => {
    if (!NOTE_COLORS.includes(c)) throw new BadRequest(`color must be one of ${NOTE_COLORS.join(', ')}`);
    return c;
  };

  app.post('/api/notes', admin, (req, res) => {
    const t = text(req.body?.text, 200, 'text');
    if (!t) throw new BadRequest('text is required');
    const color = noteColor(req.body.color ?? 'butter');
    const position = db.prepare('select coalesce(max(position), -1) + 1 as p from notes').get().p;
    const { lastInsertRowid } = db.prepare('insert into notes (text, color, position) values (?, ?, ?)').run(t, color, position);
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  app.patch('/api/notes/:id', admin, (req, res) => {
    const n = db.prepare('select * from notes where id = ?').get(Number(req.params.id));
    if (!n) return res.status(404).json({ error: 'not found' });
    const t = text(req.body?.text, 200, 'text') ?? n.text;
    if (!t) throw new BadRequest('text is required');
    const color = req.body?.color === undefined ? n.color : noteColor(req.body.color);
    const position = Number.isSafeInteger(req.body?.position) ? req.body.position : n.position;
    db.prepare('update notes set text = ?, color = ?, position = ? where id = ?').run(t, color, position, n.id);
    res.json({ ok: true });
  });

  app.delete('/api/notes/:id', admin, (req, res) => {
    db.prepare('delete from notes where id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

  // eslint-disable-next-line no-unused-vars
  const onError = (err, req, res, next) => {
    if (res.headersSent) return res.destroy();
    if (err instanceof BadRequest) return res.status(400).json({ error: err.message });
    if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'photo is over 15 MB' : err.message });
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') return res.status(400).json({ error: 'bad request body' });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'bad request' });
    console.error(err);
    res.status(500).json({ error: 'something broke' });
  };
  app.use(onError);

  // index.js adds the page routes after this, then onError again so their errors never print a stack trace
  return { app, db, onError };
}

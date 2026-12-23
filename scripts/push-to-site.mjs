// Copies what is in the local data folder (photos, captions, notes, settings) to a deployed copy of the site,
// through the same admin API the /admin page uses. Run it once, right after the first deploy:
//   node --env-file=.env scripts/push-to-site.mjs https://your-site.up.railway.app
// It logs in with ADMIN_PASSWORD from the environment, so that must match the deployed site's ADMIN_PASSWORD.
// It refuses to run if the site already has photos, so running it twice cannot make duplicates.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const site = process.argv[2]?.replace(/\/$/, '');
const { ADMIN_PASSWORD, DATA_DIR = 'data' } = process.env;
if (!site || !ADMIN_PASSWORD) {
  console.error('Usage: node --env-file=.env scripts/push-to-site.mjs https://your-site (needs ADMIN_PASSWORD)');
  process.exit(1);
}

// the admin password travels in this request, so never send it unencrypted
if (!/^https:\/\//.test(site) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(site)) {
  console.error('The site address must start with https://');
  process.exit(1);
}

const db = new DatabaseSync(path.join(DATA_DIR, 'love.db'), { readOnly: true });
const uploads = path.join(DATA_DIR, 'uploads');

const login = await fetch(`${site}/api/admin/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ password: ADMIN_PASSWORD })
});
if (!login.ok) throw new Error(`admin login failed: ${login.status} ${await login.text()}`);
const cookie = login.headers.get('set-cookie').split(';')[0];

const api = async (method, url, body) => {
  const res = await fetch(`${site}${url}`, {
    method,
    headers: { cookie, ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
    body: body instanceof FormData ? body : body && JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`);
  return res.json();
};

const remote = await api('GET', '/api/content');
if (remote.photos.length) {
  console.error(`${site} already has ${remote.photos.length} photos. Nothing copied.`);
  process.exit(1);
}

const upload = (file, fields) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('photo', new Blob([fs.readFileSync(path.join(uploads, file))]), file);
  return api('POST', '/api/photos', form);
};

const settings = Object.fromEntries(db.prepare('select key, value from settings').all().map((r) => [r.key, JSON.parse(r.value)]));
await api('PUT', '/api/settings', { partnerName: settings.partnerName, yourName: settings.yourName, since: settings.since, accent: settings.accent });
if (settings.avatarYou) await upload(settings.avatarYou, { slot: 'avatar-you' });
if (settings.avatarMe) await upload(settings.avatarMe, { slot: 'avatar-me' });

// the server numbers photos in upload order, so send them in their local order
const photos = db.prepare('select * from photos order by slot, position, id').all();
for (const p of photos) {
  await upload(p.file, { slot: p.slot, caption: p.caption, date: p.date, back: p.back });
  console.log(`photo ${p.slot}: ${p.caption}`);
}

// a fresh site starts with the default notes: swap them for the local ones
for (const n of remote.notes) await api('DELETE', `/api/notes/${n.id}`);
for (const n of db.prepare('select * from notes order by position, id').all()) await api('POST', '/api/notes', { text: n.text, color: n.color });

console.log(`Done: ${photos.length} photos, settings, circle photos and notes copied to ${site}.`);

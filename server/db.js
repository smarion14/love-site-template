import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_SETTINGS = {
  partnerName: '[NAME]',
  yourName: '[YOUR NAME]',
  since: '2024-01-01',
  accent: '#C93A24',
  // uploaded photo filenames for the you/me circles ('' = plain colour)
  avatarYou: '',
  avatarMe: ''
};

const SEED_NOTES = [
  ['This is a sample note. Change it, or delete it, at /admin.', 'butter'],
  ['Write about a day you both still laugh about.', 'pink'],
  ["Write a thank-you you haven't said out loud yet.", 'mint'],
  ['Write a promise you mean to keep.', 'sky']
];

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'love.db'));
  db.exec(`
    create table if not exists settings (key text primary key, value text not null);
    create table if not exists photos (
      id integer primary key,
      slot text not null check (slot in ('wall', 'you', 'me')),
      file text not null,
      caption text not null default '',
      date text not null default '',
      back text not null default '',
      position integer not null default 0
    );
    create table if not exists notes (
      id integer primary key,
      text text not null,
      color text not null,
      position integer not null default 0
    );
  `);
  // first run only: sample notes so the page isn't empty
  if (!db.prepare('select 1 from settings where key = ?').get('seeded')) {
    const ins = db.prepare('insert into notes (text, color, position) values (?, ?, ?)');
    SEED_NOTES.forEach(([text, color], i) => ins.run(text, color, i));
    db.prepare('insert into settings (key, value) values (?, ?)').run('seeded', '1');
  }
  return db;
}

export function getSettings(db) {
  const out = { ...DEFAULT_SETTINGS };
  for (const { key, value } of db.prepare('select key, value from settings').all()) {
    if (key in DEFAULT_SETTINGS) out[key] = JSON.parse(value);
  }
  return out;
}

export function saveSettings(db, settings) {
  const up = db.prepare('insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value');
  for (const [key, value] of Object.entries(settings)) up.run(key, JSON.stringify(value));
}

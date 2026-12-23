import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLeaves, PER_PAGE } from '../src/pages.js';

const photos = (n) => Array.from({ length: n }, (_, i) => ({ id: i }));
const photoPages = (leaves) => leaves.flatMap((l) => [l.front, l.back]).filter((p) => p?.kind === 'photos');

test('photos fill pages two at a time, in order, none lost', () => {
  for (const n of [0, 1, 2, 3, 9, 10]) {
    for (const single of [false, true]) {
      const pages = photoPages(buildLeaves(photos(n), single));
      assert.equal(pages.length, Math.ceil(n / PER_PAGE), `${n} photos, single=${single}`);
      assert.deepEqual(pages.flatMap((p) => p.photos.map((x) => x.id)), [...Array(n).keys()]);
      assert.ok(pages.every((p) => p.photos.length <= PER_PAGE));
    }
  }
});

test('spread: cover first, every sheet has two sides; single: one page per sheet', () => {
  const spread = buildLeaves(photos(9), false);
  assert.equal(spread[0].front.kind, 'cover');
  assert.equal(spread[0].back.kind, 'inside');
  assert.ok(spread.every((l) => l.front && l.back), 'no missing left pages');
  const single = buildLeaves(photos(9), true);
  assert.equal(single.length, 1 + 1 + 5);
  assert.ok(single.every((l) => !l.back));
});

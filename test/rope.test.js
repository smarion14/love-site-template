import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TiedSim } from '../src/rope.js';

test('dragging one photo far tugs the other and never over-stretches the string', () => {
  const sim = new TiedSim({ W: 1100, H: 560, w: 240, h: 360 });
  const bx0 = sim.ph[1].x;
  sim.down(0, 300, 100);
  for (let s = 0; s < 120; s++) { sim.move(0, 300 - s * 3, 100); sim.step(); }
  sim.up(0);
  for (let s = 0; s < 200; s++) sim.step();
  const a = sim.anchor(0), b = sim.anchor(1);
  assert.ok(sim.ph[1].x < bx0, 'other photo was pulled');
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) <= sim.L + 1, 'string length held');
  assert.ok(sim.pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), 'no NaN');
  assert.match(sim.path(), /^M[\d.]+ [\d.]+ Q/);
});

test('fits a phone-width stage', () => {
  const sim = new TiedSim({ W: 335, H: 560, w: 140, h: 230 });
  for (const p of sim.ph) {
    assert.ok(p.x >= 0 && p.x <= 335 - 140, 'inside stage');
  }
});

test('reduced motion: the string hangs in one smooth curve and stays put', () => {
  const sim = new TiedSim({ W: 1100, H: 560, w: 240, h: 360, reduce: true });
  for (let i = 0; i < 300; i++) sim.step();
  const mid = sim.pts[12].y;
  assert.ok(mid > sim.pts[0].y && mid > sim.pts[23].y, 'sags in the middle');
  const slopes = sim.pts.slice(1).map((p, i) => p.y - sim.pts[i].y);
  assert.ok(slopes.every((s, i) => i === 0 || s <= slopes[i - 1] + 0.5), 'no ripples');
  sim.step();
  assert.ok(Math.abs(sim.pts[12].y - mid) < 0.05, 'at rest');
});

test('photos side by side: the string stays near the top edge, off the faces', () => {
  const sim = new TiedSim({ W: 1000, H: 560, w: 200, h: 290 });
  sim.down(0, sim.ph[0].x, sim.ph[0].y);
  sim.move(0, sim.ph[1].x - 40, sim.ph[1].y);
  for (let i = 0; i < 300; i++) sim.step();
  const lowest = Math.max(...sim.pts.map((p) => p.y));
  assert.ok(lowest < sim.anchor(1).y + 50, `string hangs to ${lowest}`);
});

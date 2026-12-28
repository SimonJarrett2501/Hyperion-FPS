import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resetZoom, setZoom, sampleZoom, lensFov } from '../src/player/optics.js';
import { project } from '../src/core/math.js';

test('held zoom uses 1200 ms of real time and quadruples the projection scale', () => {
  const s = {};
  resetZoom(s);
  assert.equal(setZoom(s, true, 150), true);
  assert.equal(setZoom(s, true, 530), false);
  assert.equal(sampleZoom(s, 150), 1);
  assert.equal(sampleZoom(s, 750), 2.5);
  assert.ok(sampleZoom(s, 1349) < 4);
  assert.equal(sampleZoom(s, 1350), 4);
  assert.equal(sampleZoom(s, 9500), 4);
  const scale = fov => project([0,0,0], [0,0,-1], [1,0,0], fov, 16/9)[0];
  for (const angle of [68, 47, 66, 45]) {
    assert.equal(scale(lensFov(angle, 4)), 4 * scale(angle));
  }
  setZoom(s, false, 9800);
  assert.equal(sampleZoom(s, 11000), 1);
});

test('releasing early reverses without a jump, camera change and opening cancel', () => {
  const s = {};
  resetZoom(s);
  setZoom(s, true, 5);
  const half = sampleZoom(s, 605);
  setZoom(s, false, 605);
  assert.equal(sampleZoom(s, 605), half);
  assert.equal(sampleZoom(s, 1205), 1);
  s.third = true;
  assert.equal(setZoom(s, true, 1500), true); // audible
  assert.equal(sampleZoom(s, 3300), 1);
  assert.equal(setZoom(s, false, 3300), true);
  resetZoom(s);
  s.third = false;
  s.open = true;
  assert.equal(setZoom(s, true, 3500), false);
  assert.equal(sampleZoom(s, 5100), 1);
});

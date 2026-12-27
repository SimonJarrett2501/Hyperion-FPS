import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project } from '../src/core/math.js';
import { groundHeight } from '../src/levels/layout.js';
import {
  bridgeMesh,
  bridgeVisibility,
  fadeEnd,
  repeatLength,
  pairs,
} from '../src/rendering/bridge.js';
import { drawVisible, staticRanges } from '../src/rendering/visibility.js';

const read = (file) => readFileSync(new URL('../assets/maps/' + file, import.meta.url));
const map = JSON.parse(read('sg1.json'));
const end = Math.min(...map.deck.map((rect) => rect[1]));
const span = bridgeMesh(end);
const view = (eye, yaw = 0) =>
  project(eye, [Math.sin(yaw), 0, -Math.cos(yaw)], [Math.cos(yaw), 0, Math.sin(yaw)], 68, 16 / 9);

test('distant roadway and service deck meet the map, tile without gaps and fade before termination', () => {
  assert.ok(span.length > 0 && span.length % 42 === 0 && span.every(Number.isFinite));
  const decks = new Map([
    [0, []],
    [16, []],
  ]);
  for (let i = 0; i < span.length; i += 14) {
    assert.ok(span[i + 2] <= end);
    if (span[i + 1] === 0 && span[i + 4] === 1) decks.get(span[i + 8]).push(span[i + 2]);
  }
  for (const z of decks.values()) {
    assert.equal(Math.max(...z), end);
    assert.ok(Math.abs(Math.min(...z) - (end - repeatLength)) < 1e-5);
  }
  assert.ok(-end + pairs * repeatLength > fadeEnd);
  assert.equal(groundHeight(0, end - 1, map.deck), -Infinity);
  assert.equal(groundHeight(-11, end - 1, map.deck), -Infinity);
});

test('bridge visibility follows the camera and includes the glazed airlock sightline', () => {
  const visible = bridgeVisibility(
    end,
    map.doors.find((d) => d.airlock === 'outer'),
  );
  const eye = [0, 1.89, -54.9];
  assert.ok(visible(view(eye), eye));
  assert.ok(!visible(view(eye, Math.PI), eye));
  for (const z of [-35, -8, -2.3, 2]) {
    const corridor = [-11.1875, 1.89, z];
    assert.ok(visible(view(corridor), corridor));
  }
  for (const interior of [
    [7.08, 1.89, 24.75],
    [0, 1.89, 4],
    [0, 0.07, 65],
  ]) {
    assert.ok(!visible(view(interior), interior));
  }
});

test('north view submits fewer triangles even including all distant spans and keeps visible vertices', () => {
  const raw = gunzipSync(read('sg1.mesh.bin'));
  const vertices = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  const [, , first, count] = map.batches.find(([g, t]) => !g && !t);
  const ranges = staticRanges(vertices, first, count);
  const pv = view([0, 1.89, -54.9]);
  const draws = [];
  drawVisible(pv, ranges, (start, n) => draws.push([start, start + n]));
  let submitted = (span.length / 14) * pairs;
  let previous = -1;
  for (const [start, stop] of draws) {
    assert.ok(start > previous && stop > start && stop <= first + count);
    assert.equal((stop - start) % 3, 0);
    previous = stop;
    submitted += stop - start;
  }
  assert.ok(submitted < count / 2);
  for (let i = first; i < first + count; ++i) {
    const x = vertices[i * 14],
      y = vertices[i * 14 + 1],
      z = vertices[i * 14 + 2];
    const w = -54.9 - z;
    if (Math.abs(pv[0] * x) <= w && Math.abs(pv[5] * (y - 1.89)) <= w)
      assert.ok(draws.some(([start, stop]) => i >= start && i < stop));
  }
});

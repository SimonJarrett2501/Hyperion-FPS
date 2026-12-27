import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const read = (name) => readFileSync(new URL('../assets/maps/' + name, import.meta.url));
const { batches, doors } = JSON.parse(read('sg1.json'));
const bytes = gunzipSync(read('sg1.mesh.bin'));
const mesh = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
const stride = 14;
const staticEnd = batches[0][3] * stride;

test('door leaves, glass and levers use baked local UVs throughout their draw ranges', () => {
  const groups = new Set();
  for (const [group, , start, count] of batches) {
    if (group < 1 || group > doors.length * 2) continue;
    groups.add(group);
    for (let i = start * stride; i < (start + count) * stride; i += stride) {
      assert.equal(mesh[i + 13], -2);
      assert.ok(mesh[i + 6] > 0 && mesh[i + 6] < 1);
      assert.ok(mesh[i + 7] > 0 && mesh[i + 7] < 1);
    }
  }
  assert.equal(groups.size, doors.length * 2);
});

test('valley and slope share edges everywhere except at the outer perimeter', () => {
  const edges = new Map();
  const xs = new Set(), zs = new Set();
  for (let i = 0; i < staticEnd; i += 3 * stride) {
    if (mesh[i + 8] !== 19) continue;
    const tri = [i, i + stride, i + stride * 2];
    for (const [j, a] of tri.entries()) {
      const b = tri[(j + 1) % 3];
      xs.add(mesh[a]);
      zs.add(mesh[a + 2]);
      const key = [a, b].map((v) => mesh.subarray(v, v + 3).join(',')).sort().join('/');
      const edge = edges.get(key) ?? { a, b, count: 0 };
      edge.count++;
      edges.set(key, edge);
    }
  }
  assert.ok(edges.size);
  const boundaryX = [Math.min(...xs), Math.max(...xs)];
  const boundaryZ = [Math.min(...zs), Math.max(...zs)];
  for (const [key, { a, b, count }] of edges) {
    const outer = boundaryX.some((x) => mesh[a] === x && mesh[b] === x) ||
      boundaryZ.some((z) => mesh[a + 2] === z && mesh[b + 2] === z);
    assert.equal(count, outer ? 1 : 2, key);
  }
});

test('only the centreline and solid edge markings remain on the bridge deck', () => {
  const bands = new Set();
  for (let i = 0; i < staticEnd; i += stride) {
    const x = Math.abs(mesh[i]);
    if (mesh[i + 8] !== 3 || mesh[i + 2] >= -11 || Math.abs(mesh[i + 1] - 0.011) > 1e-5) continue;
    if (x > 5.5) continue;
    assert.ok(x < 0.08 || x > 4.94, 'unexpected road stripe at ' + x);
    bands.add(Math.round(x * 2));
  }
  assert.equal(bands.size, 3);
});

test('all four rows of pier ties reach the slope beyond the tower', () => {
  const ties = new Map();
  for (let i = 0; i < staticEnd; i += 3 * stride) {
    if (mesh[i + 8] !== 3 || mesh[i + 4] !== 1) continue;
    const vertices = [i, i + stride, i + 2 * stride];
    const zs = vertices.map((v) => mesh[v + 2]);
    if (Math.min(...zs) > -14 || Math.max(...zs) < 50) continue;
    const xs = vertices.map((v) => mesh[v]);
    const row = Math.round((Math.min(...xs) + Math.max(...xs)) / 2);
    if (!ties.has(row)) ties.set(row, new Set());
    ties.get(row).add(mesh[i + 1]);
  }
  assert.deepEqual([...ties.keys()].sort((a, b) => a - b), [-14, -7, 7, 14]);
  for (const heights of ties.values()) assert.equal(heights.size, 5);
});

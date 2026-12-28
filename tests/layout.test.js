import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { spawn, zoneAt, inBay, roofHeight } from '../src/levels/layout.js';

const read = (path) => readFileSync(new URL('../assets/' + path, import.meta.url));
const level = JSON.parse(read('maps/sg1.json'));

test('spawn, rooms and roof heights match both wings of the SG-1 floor plan', () => {
  const { player, yaw } = spawn();
  assert.equal(zoneAt(player.x, player.z), 'Коридор КД-МО');
  assert.ok(player.z > 22.5 && Math.cos(yaw) > 0.9);
  for (const [x, z, label, h] of [
    [-11, 7, 'Коридор КО-МО', 3.5],
    [-7, 2, 'Коридор КО-МО', 3.5],
    [-7, 12, 'Бокс 01', 5],
    [-7, 18, 'Бокс 02', 5],
    [-8, 25, 'Склад запчастей', 3.5],
    [0, 10, 'Проезд', 6],
    [7, 11, 'Коридор КД-МО', 3.5],
    [9, 8, 'Щиток', 3.5],
    [9, 2, 'Кухня и зона отдыха', 3.5],
  ]) {
    assert.equal(zoneAt(x, z), label);
    assert.equal(inBay(x, z), h === 5);
    assert.equal(roofHeight(x, z), h);
  }
});

test('airlock starts pressurized and only its outer leaf is locked', () => {
  const { doors, batches } = level;
  assert.equal(doors.length, 12);
  assert.equal(doors.filter((d) => !d.lock).length, 11);
  doors.forEach((d, i) => {
    assert.equal(d.lock, d.airlock === 'outer');
    for (const id of [2 * i + 1, 2 * i + 2]) assert.ok(batches.some(([group]) => id === group));
  });
});

test('shared valley backdrop is beyond the electrical room, with two exit signs near spawn', () => {
  assert.equal(read('textures/mars.jpg').readUInt16BE(), 0xffd8);
  const mesh = gunzipSync(read('maps/sg1.mesh.bin'));
  const layers = new Map([12, 13, 14, 15, 29].map((k) => [k, []]));
  let facade = false;
  for (const [group, , offset, count] of level.batches) {
    if (group) continue;
    for (let i = offset; i < offset + count; i++) {
      const v = i * 56;
      const x = mesh.readFloatLE(v),
        z = mesh.readFloatLE(v + 8);
      const kind = mesh.readFloatLE(v + 32);
      if (kind === 0 && x > 11.7 && Math.abs(z - 10.35) < 0.01 && mesh.readFloatLE(v + 20) > 0.99)
        facade = true;
      layers.get(kind)?.push([x, z]);
    }
  }
  assert.ok(facade);
  assert.equal(layers.get(12).length, 36);
  assert.ok(layers.get(12).every(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) > 92));
  for (const k of [13, 14, 15]) assert.equal(layers.get(k).length, 18);
  assert.ok(
    layers.get(14)[0][0] < layers.get(13)[0][0] && layers.get(13)[0][0] < layers.get(15)[0][0],
  );
  const exits = layers.get(29);
  assert.equal(exits.length, 12);
  assert.ok(exits.every(([x, z]) => x > 5 && z > 23));
  assert.ok(exits.some(([x]) => x < 5.5) && exits.some(([, z]) => z > 26));
});

test('kitchen worktop reaches the backsplash and the tap has a continuous metal finish', () => {
  const bytes = gunzipSync(read('maps/sg1.mesh.bin'));
  const mesh = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const top = [];
  let bend = 0;
  for (let i = 0; i < level.batches[0][3] * 14; i += 42) {
    if (mesh[i] < 7.86 || mesh[i] > 11.8 || mesh[i + 2] > 0.81) continue;
    const triangle = [i, i + 14, i + 28].map((j) => mesh.subarray(j, j + 14));
    if (triangle.every((v) => Math.abs(v[1] - 0.93225) < 0.0004)) top.push(triangle);
    if (triangle.every(([x, y, z]) => Math.abs(x - 8.864) < 0.025 && y > 1.22 && y < 1.33 && z > 0.13 && z < 0.24)) {
      for (const v of triangle) {
        assert.equal(v[8], 10);
        assert.ok(v[9] > 0.25);
      }
      bend++;
    }
  }
  assert.ok(bend > 0);
  for (let x = 7.88; x < 11.78; x += 0.027) {
    for (const z of [0.093, 0.123, 0.154]) {
      const hits = top.filter((tri) => {
        const edges = tri.map(([a, , b], i) => {
          const [c, , d] = tri[(i + 1) % 3];
          return (c - a) * (z - b) - (d - b) * (x - a);
        });
        return edges.every((v) => v >= 0) || edges.every((v) => v <= 0);
      });
      assert.equal(hits.length, 1, 'worktop at ' + [x, z]);
    }
  }
});

test('both trucks have complete headlamp support tubes on each side', () => {
  const bytes = gunzipSync(read('maps/sg1.mesh.bin'));
  const mesh = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  for (const [x, z] of level.cars) {
    for (const sign of [-1, 1]) {
      const sides = new Map(), seams = new Map();
      for (let i = 0; i < level.batches[0][3] * 14; i += 42) {
        if (Math.abs(mesh[i] - x - 3.766) > 0.04 || Math.abs(mesh[i + 1] - 1.326) > 0.04) continue;
        const ends = [0, 14, 28].map((j) => (mesh[i + j + 2] - z) * sign);
        if (Math.min(...ends) < 0.5 || Math.max(...ends) > 0.95 || Math.abs(Math.max(...ends) - Math.min(...ends) - 0.425) > 0.001) continue;
        const points = [0, 14, 28].map((j) => mesh.subarray(i + j, i + j + 3));
        points.forEach((a, j) => {
          const b = points[(j + 1) % 3];
          if (a[2] === b[2]) return;
          const key = [a.join(), b.join()].sort().join('|');
          seams.set(key, (seams.get(key) || 0) + 1);
        });
        const face = Math.round(Math.atan2(mesh[i + 4], mesh[i + 3]) * 8 / Math.PI - 0.5);
        sides.set(face, (sides.get(face) || 0) + 1);
      }
      assert.equal(seams.size, 32);
      for (const count of seams.values()) assert.equal(count, 2);
      assert.equal(sides.size, 16);
      for (const count of sides.values()) assert.equal(count, 2);
    }
  }
});

test('both crate displays use local UVs before the shader selects a label atlas cell', () => {
  const bytes = gunzipSync(read('maps/sg1.mesh.bin'));
  const mesh = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const [, , start, count] = level.batches.find(([id]) => id === 101);
  for (const sign of [-1, 1]) {
    const u = [], v = [];
    for (let i = start * 14; i < (start + count) * 14; i += 14) {
      if (mesh[i + 8] !== 37 || sign * mesh[i + 2] <= 0) continue;
      u.push(mesh[i + 6]);
      v.push(mesh[i + 7]);
    }
    for (const axis of [u, v]) {
      assert.ok(Math.min(...axis) >= 0 && Math.min(...axis) < 0.03);
      assert.ok(Math.max(...axis) <= 1 && Math.max(...axis) > 0.97);
    }
  }
});

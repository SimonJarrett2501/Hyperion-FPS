import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { support, roof, hoodHeight, bayClearance, bumper } from '../src/physics/sg1.js';
import { launch, integrateHeight, steer, speeds } from '../src/physics/kinematics.js';

const read = (name) => readFileSync(new URL('../assets/maps/' + name, import.meta.url));
const { cars } = JSON.parse(read('sg1.json'));

test('standing jump assists only the approach to the SG-1, with clearance to land on the roof', () => {
  for (const [x, z] of cars) {
    assert.equal(support(4, 0), bumper);
    assert.equal(support(4.31, 0), 0);
    assert.equal(support(2, 0), hoodHeight(2));
    assert.equal(support(-3.5, 0), roof);
    assert.equal(support(0, 1.8), 0);
    for (const [u, floor, target] of [
      [4.31, 0, hoodHeight(2.5)],
      [1.9, hoodHeight(1.9), roof],
    ]) {
      const state = {
        player: { x: x + u, z, vx: 0, vz: 0 },
        yaw: -Math.PI / 2,
        keys: { KeyW: true },
        altitude: floor,
        recovery: 0,
      };
      launch(state);
      steer(state, 1 / 60, false, false, cars);
      assert.equal(state.player.vx, -speeds.walk);
      for (let i = 0; i < 160 && state.airborne; i++) {
        integrateHeight(
          state,
          1 / 60,
          state.altitude >= target ? target : floor,
          bayClearance - 2.004,
        );
      }
      assert.equal(state.altitude, target);
      assert.equal(state.airborne, false);
    }
  }
  const state = {
    player: { x: 0, z: 18, vx: 0, vz: 0 },
    yaw: -Math.PI / 2,
    keys: { KeyW: true },
    recovery: 0,
  };
  launch(state);
  steer(state, 1 / 60, false, false, cars);
  assert.equal(state.player.vx, 0);
});

test('both gate surrounds reach the head wall and stop lines clear drains and centre dashes', () => {
  const bytes = gunzipSync(read('sg1.mesh.bin'));
  const mesh = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const corners = new Set();
  let bars = 0;
  for (let i = 0; i < mesh.length; i += 14) {
    const x = mesh[i],
      y = mesh[i + 1],
      z = mesh[i + 2],
      mat = mesh[i + 8];
    if (
      mat === 0 &&
      Math.abs(Math.abs(x) - 3.8) < 0.001 &&
      Math.abs(y - 4.12) < 0.001 &&
      (z === 0 || z === 26.5)
    )
      corners.add([x, z].join());
    if (z < 0 || z > 26.5 || Math.abs(y - 0.006) > 0.001) continue;
    const end = Math.min(z, 26.5 - z);
    if (mat === 4 && Math.abs(end - 1.26) < 0.1) {
      bars++;
      assert.ok(Math.abs(x) < 2.9);
    }
    if (mat === 3 && Math.abs(x) < 0.06) assert.ok(end > 1.35);
  }
  assert.equal(corners.size, 4);
  assert.equal(bars, 12);
});

test('electrical room deck and ceiling have one visible layer each', () => {
  const bytes = gunzipSync(read('sg1.mesh.bin'));
  const mesh = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const { batches } = JSON.parse(read('sg1.json'));
  const [, , start, count] = batches[0];
  // Probe inside the clear aisle. Opposite winding is also visible in WebGL.
  for (const [y, normal] of [
    [0, 1],
    [3.5, -1],
  ]) {
    const samples = [
      [9.13, 8.14],
      [10.19, 8.61],
      [10.94, 8.17],
    ];
    for (const [x, z] of samples) {
      const hits = [];
      for (let i = start * 14; i < (start + count) * 14; i += 42) {
        if ([1, 15, 29].some((k) => Math.abs(mesh[i + k] - y) > 1e-5)) continue;
        const sides = [0, 14, 28].map((offset) => {
          const a = i + offset,
            b = i + ((offset + 14) % 42);
          return (
            (mesh[b] - mesh[a]) * (z - mesh[a + 2]) - (mesh[b + 2] - mesh[a + 2]) * (x - mesh[a])
          );
        });
        if (sides.every((v) => v > 0) || sides.every((v) => v < 0)) hits.push(mesh[i + 4]);
      }
      assert.deepEqual(hits, [normal], 'surface at ' + [x, y, z]);
    }
  }
});

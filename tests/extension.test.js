import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { groundHeight, rampHeight, roofHeight, zoneAt } from '../src/levels/layout.js';
import {
  initialAtmosphere,
  beginCycle,
  cycleTick,
  survivalTick,
  syncLocks,
} from '../src/levels/atmosphere.js';
import { steer, speeds, integrateHeight } from '../src/physics/kinematics.js';

const read = (name) => readFileSync(new URL('../assets/maps/' + name, import.meta.url));
const map = JSON.parse(read('sg1.json'));

test('airlock waits for closed leaves, then takes five seconds in either direction', () => {
  const air = initialAtmosphere();
  const doors = map.doors.filter((d) => d.airlock).map((d) => ({ ...d, q: 0, goal: 0 }));
  const [inner, outer] = doors;
  assert.deepEqual(
    doors.map((d) => d.airlock),
    ['inner', 'outer'],
  );
  syncLocks(air, doors);
  for (const [inside, outside] of [
    [inner, outer],
    [outer, inner],
  ]) {
    assert.ok(!inside.lock && outside.lock);
    inside.q = inside.goal = 1;
    beginCycle(air, doors);
    assert.ok(inside.lock && outside.lock && inside.busy && !inside.goal);
    cycleTick(air, doors, -2.8, 8);
    assert.equal(air.remaining, 5);
    inside.q = 0;
    cycleTick(air, doors, -2.8, 4.99);
    assert.ok(inside.lock && outside.lock);
    beginCycle(air, doors);
    cycleTick(air, doors, -2.8, 0.01);
    assert.ok(inside.lock && !outside.lock && !air.cycling);
  }
  assert.ok(!air.vacuum);
  beginCycle(air, doors);
  cycleTick(air, doors, 0, 0.01);
  assert.ok(!air.cycling && !inner.lock && outer.lock);
});

test('open visor in vacuum, sprint cut-off, recovery and timeout', () => {
  const air = initialAtmosphere();
  survivalTick(air, -2.6, 0, true, 150);
  assert.equal(air.exposure, 0);
  air.vacuum = true;
  survivalTick(air, -2.6, 0, true, 29.99);
  const s = {
    player: { vx: 0, vz: -6.25 },
    keys: { KeyW: true, ShiftLeft: true },
    yaw: 0,
    recovery: 0,
    air,
  };
  steer(s, 0.01, false, false);
  assert.equal(s.player.vz, -speeds.run);
  survivalTick(air, -11, 0, true, 0.01);
  steer(s, 0.01, false, false);
  assert.equal(s.player.vz, -speeds.walk);
  const peak = air.vision;
  survivalTick(air, -11, 0, false, 0.1);
  assert.ok(!air.exposure && air.vision > 0 && air.vision < peak);
  survivalTick(air, -11, 0, false, 180);
  assert.equal(air.vision, 0);
  survivalTick(air, -11, 0, true, 31);
  air.vacuum = false;
  survivalTick(air, -2.7, 0, true, 0.001);
  assert.equal(air.exposure, 0);
  for (let i = 0; i < 7199; i++) assert.equal(survivalTick(air, -33, 0, true, 1 / 60), undefined);
  assert.equal(survivalTick(air, -33, 0, true, 1 / 60), 'hypoxia');
});

test('bridge has a route onto the road, a broken grating and no landing below the lip', () => {
  for (const [x, z] of [
    [-11, -12],
    [-11, -34],
    [-11, -41],
    [-7, -26.3],
    [2, -54],
  ])
    assert.equal(groundHeight(x, z, map.deck), 0);
  assert.equal(zoneAt(-11, -2), 'Шлюз');
  assert.equal(zoneAt(-11, -12), 'Секция обслуживания');
  assert.equal(zoneAt(-3, -27), 'Мост');
  assert.equal(map.barriers.length, 2);
  assert.ok(groundHeight(-11, -37, map.deck) < -20 && groundHeight(7, -15, map.deck) < -20);
  const state = { airborne: false, altitude: 0, vertical: 0, recovery: 0 };
  for (let i = 0; i < 200; i++)
    integrateHeight(
      state,
      1 / 60,
      groundHeight(-11, i < 60 ? -37 : -40, map.deck, state.altitude),
      Infinity,
    );
  assert.equal(survivalTick(initialAtmosphere(), -39, state.altitude, false, 0.01), 'fall');
});

test('cargo hall, continuous four degree slope and collision surfaces match the rendered floor', () => {
  assert.equal(zoneAt(0, 42), 'Подъём к проезду');
  assert.equal(zoneAt(0, 75), 'Склад контейнеров');
  assert.equal(rampHeight(28), 0);
  assert.equal(roofHeight(0, 72) - rampHeight(72), 10);
  assert.ok(Math.abs(rampHeight(72) + 26 * Math.tan(Math.PI / 45)) < 1e-7);
  assert.ok(map.cargo.length > 1);
  const bytes = gunzipSync(read('sg1.mesh.bin'));
  const mesh = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  let verts = 0;
  for (let i = 0; i < map.batches[0][3] * 14; i += 14) {
    const x = mesh[i],
      y = mesh[i + 1],
      z = mesh[i + 2];
    if (z > 27 && mesh[i + 8] === 1) {
      assert.ok(Math.abs(y - groundHeight(x, z, map.deck)) < 1e-5);
      verts++;
    }
    if (mesh[i + 8] === 19 && z >= 29 && z < 58 && Math.abs(x) < 5.85) assert.ok(y > 6 || y < -10);
  }
  assert.ok(verts >= 24);
});

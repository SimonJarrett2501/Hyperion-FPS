import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { diff, norm, vadd } from '../src/core/math.js';
import { buttons, controlAt, panel } from '../src/levels/controls.js';
import { initialAtmosphere, beginCycle, cycleTick, gaugeAngle, syncLocks } from '../src/levels/atmosphere.js';

const gates = buttons.filter(b => b.type === 'gate');
test('recall after a fall and from the bridge seals the far side and unlocks without opening', () => {
  for (const side of ['inner', 'outer']) {
    const air = initialAtmosphere();
    air.vacuum = side === 'inner';
    const near = { airlock: side, q: 0, goal: 0 };
    const far = { airlock: side === 'inner' ? 'outer' : 'inner', q: 1, goal: 1 };
    const doors = [near, far];
    const tick = dt => cycleTick(air, doors, -11.1, side === 'inner' ? 1 : -6.5, dt);
    syncLocks(air, doors);
    assert.ok(near.lock && !far.lock);
    const initial = gaugeAngle(air);
    assert.ok(beginCycle(air, doors, side));
    assert.ok(near.lock && far.lock && far.busy && far.goal === 0);
    tick(8);
    assert.equal(air.remaining, 5);
    assert.equal(gaugeAngle(air), initial);
    far.q = 0;
    tick(2.5);
    assert.ok(gaugeAngle(air) > 0 && gaugeAngle(air) < 1.48);
    assert.ok(!beginCycle(air, doors, side));
    assert.ok(!beginCycle(air, doors, far.airlock));
    tick(2.49);
    assert.ok(near.lock && far.lock);
    tick(.01);
    assert.ok(!air.cycling && !near.lock && far.lock);
    assert.equal(air.vacuum, side === 'outer');
    assert.equal(near.goal, 0);
    assert.equal(near.q, 0);
    assert.equal(gaugeAngle(air) === 0, side === 'inner');
    near.q = near.goal = 1;
    assert.ok(!beginCycle(air, doors, side));
    assert.equal(near.goal, 1);
  }
});

test('gate presses cannot change either pressure state', () => {
  assert.equal(gates.filter(g=>!g.gate).length, 6);
  assert.equal(gates.filter(g=>g.gate).length, 16);
  for (const vacuum of [false, true]) {
    const air = { ...initialAtmosphere(), vacuum };
    for (const gate of gates) assert.equal(beginCycle(air, [], gate.type), false);
    assert.deepEqual(air, { ...initialAtmosphere(), vacuum });
  }
});

test('control targeting respects mounting direction, cover and reach', () => {
  for (const c of [panel, ...buttons]) {
    function find(distance, limit = 60) {
      const eye = vadd(c.center, c.front, distance);
      eye[1] += .4;
      return controlAt(eye, norm(diff(c.center, eye)), () => ({ t: limit }));
    }
    assert.equal(find(1), c);
    assert.equal(find(1, .3), null);
    assert.equal(find(-.5), null);
    assert.equal(find(2.1), null);
  }
});

test('panel and shared mechanical button have five separate triangle ranges and a glyph mask', () => {
  const mesh = gunzipSync(readFileSync(new URL('../assets/models/airlock.bin', import.meta.url)));
  const counts = Array.from({length: 5}, (_,i) => mesh.readUInt32LE(4*i));
  assert.ok(counts.every(n => n > 0 && n % 3 === 0));
  assert.equal(mesh.length, 20 + counts.reduce((a,b) => a+b)*56 + 1024*64);
});

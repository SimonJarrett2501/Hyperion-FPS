import test from 'node:test';
import assert from 'node:assert/strict';
import { freshVitals } from '../src/combat/damage.js';
import { clearLens } from '../src/physics/camera.js';
import { arrival, reconstruction, stageAt, transit, deployEnd, finish } from '../src/core/reconstruction.js';
import { defaults } from '../src/station/motion.js';
import { groundHeight, station } from '../src/levels/layout.js';
import { initialAtmosphere, survivalTick } from '../src/levels/atmosphere.js';

test('the bridge retains the fatal altitude and skips the body shot', () => {
  const tick = y => survivalTick(initialAtmosphere(), -11, -37, y, false, 1/60);
  assert.equal(tick(-19.99), undefined);
  const death = reconstruction(tick(-20));
  assert.equal(death.cause, 'fall');
  assert.deepEqual(stageAt(death.time), { phase: 'tunnel', progress: 0 });
});

test('gunshot and hypoxia have the same collapse and one-second disassembly', () => {
  for (const cause of ['shot', 'hypoxia']) {
    const r = reconstruction(cause);
    assert.equal(stageAt(r.time).phase, 'collapse');
    assert.equal(stageAt(-1.001).phase, 'collapse');
    assert.deepEqual(stageAt(-1), { phase: 'disperse', progress: 0 });
    assert.deepEqual(stageAt(-.5), { phase: 'disperse', progress: .5 });
    assert.equal(stageAt(0).phase, 'tunnel');
  }
});

test('station wakes during transfer, opens fully before building for three seconds', () => {
  assert.ok(transit >= defaults.wake);
  assert.equal(stageAt(transit).phase, 'open');
  assert.equal(deployEnd, transit + defaults.deploy);
  assert.deepEqual(stageAt(deployEnd), { phase: 'build', progress: 0 });
  assert.ok(Math.abs(stageAt(deployEnd + 1.5).progress - .5) < 1e-9);
  assert.equal(stageAt(deployEnd + 2.999).phase, 'build');
  assert.equal(stageAt(deployEnd + 3).phase, 'hold');
  assert.equal(stageAt(finish).phase, 'live');
});

test('station arrival restores the soldier in front of the door and preserves suit damage', () => {
  const marks = [[.1,1.8,.2,2,0,0,1,.037]];
  for (const armour of [0, 17.5, 100]) {
    const { vitals } = arrival({ health: 0, armour, marks, zones: {head: 4}, exposedFace: true });
    assert.deepEqual(vitals, { ...freshVitals(), armour, marks });
  }
  const { player: { x, z }, yaw } = arrival(freshVitals());
  assert.equal(groundHeight(x, z, []), 0);
  assert.ok(Math.hypot(x - station.x, z - station.z) > station.radius);
  assert.ok(z > 26.7 && z < station.z);
  const distance = (z - 26.7) / Math.cos(yaw);
  assert.ok(distance > 0);
  assert.ok(Math.abs(x + distance * Math.sin(yaw) - 7.1) < 1e-5);
});

test('recovery camera clears walls at the centre and edges of the near plane', () => {
  const lens = (trace, aspect = 16 / 9) =>
    clearLens(trace, [0, 0, 0], [0, 0, 3], [1, 0, 0], [0, 1, 0], aspect);
  assert.deepEqual(lens((p, d, limit) => ({ t: limit })), [0, 0, 3]);
  const wall = p => ({ t: p[0] === 0 ? 2 : 4 });
  assert.deepEqual(lens(wall), [0, 0, 1.88]);
  const jamb = p => ({ t: p[0] > .07 && p[1] > 0 ? 1 : 4 });
  assert.deepEqual(lens(jamb), [0, 0, 3]);
  assert.deepEqual(lens(jamb, 21 / 9), [0, 0, .88]);
});

test('lethal impact on geometry retains the fall receipt and shows collapse before transfer',()=>{
  const r=reconstruction('fall',20.6);
  assert.equal(r.cause,'fall');
  assert.equal(r.impact,20.6);
  assert.equal(stageAt(r.time).phase,'collapse');
  assert.equal(stageAt(-.5).phase,'disperse');
  assert.equal(stageAt(0).phase,'tunnel');
});

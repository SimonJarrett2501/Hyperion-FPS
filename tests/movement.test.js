import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  steer,
  launch,
  integrateHeight,
  LIFT,
  RECOVERY,
  speeds,
} from '../src/physics/kinematics.js';
import { direction, advanceGait, restingGait, turnPelvis } from '../src/player/stride.js';
import { axis, qmul, local, trans } from '../src/core/math.js';

const state = () => ({
  airborne: false,
  altitude: 0,
  vertical: 0,
  recovery: 0,
  impact: 0,
  keys: {},
  player: { vx: 0, vz: -speeds.run },
  yaw: 0,
});
function close(x, y, epsilon = 1e-6) {
  assert.ok(Math.abs(x - y) < epsilon, x + ' != ' + y);
}

test('running jump conserves velocity on release, brakes on landing and requires a planted step', () => {
  for (const hz of [60, 90, 144]) {
    const s = state(),
      dt = 1 / hz;
    launch(s);
    let peak = 0,
      distance = 0;
    for (let i = 0; i < 3 * hz && s.airborne; i++) {
      steer(s, dt, true, false);
      close(s.player.vz, -speeds.run);
      distance -= s.player.vz * dt;
      integrateHeight(s, dt, 0, 4);
      peak = Math.max(peak, s.altitude);
    }
    close(peak, 1.99, 0.001);
    close(distance, 12.95, 0.11);
    assert.equal(s.recovery, RECOVERY);
    launch(s);
    assert.equal(s.airborne, false);
    steer(s, dt, false, false);
    assert.ok(s.player.vz < 0 && s.player.vz > -speeds.run);
    for (let i = 0; i < hz; i++) {
      steer(s, dt, false, false);
      integrateHeight(s, dt, 0, 4);
    }
    close(s.player.vz, 0);
    launch(s);
    close(s.vertical, LIFT);
  }
});
test('air steering bends the arc without acceleration, reversal or input-free drag', () => {
  const s = state();
  launch(s);
  s.keys = { KeyD: true, ShiftLeft: true };
  for (let i = 0; i < 120; i++) steer(s, 1 / 60, false, false);
  const { vx, vz } = s.player;
  close(Math.hypot(vx, vz), speeds.run);
  assert.ok(vx > 0 && Math.atan2(vx, -vz) < Math.PI / 9);
  s.keys = {};
  s.yaw = Math.PI;
  steer(s, 1 / 60, true, true);
  assert.deepEqual(s.player, { vx, vz });
  const b = state();
  launch(b);
  b.keys = { KeyS: true };
  steer(b, 1, false, false);
  close(b.player.vz, -speeds.run);
  b.player.vz = 0;
  steer(b, 1, false, false);
  close(b.player.vz, 0);
});
test('elevated landing and short ceilings stop vertical motion', () => {
  const s = state();
  launch(s);
  for (let i = 0; i < 100; i++) integrateHeight(s, 1 / 60, i > 55 ? 1.8 : 0, 2.18);
  close(s.altitude, 1.8);
  assert.equal(s.airborne, false);
  integrateHeight(s, 1 / 60, 0, 2.18);
  assert.equal(s.airborne, true);
  s.vertical = LIFT;
  integrateHeight(s, 0.1, 0, 2);
  close(s.altitude, 2);
  close(s.vertical, 0);
});
test('gaits follow velocity in body coordinates including diagonal retreat', () => {
  for (const yaw of [0, 1.1, -2.5]) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const gait = (x, z) => direction({ vx: x * c + z * s, vz: x * s - z * c }, yaw);
    close(gait(-1, 0).strafe, 1);
    close(gait(1, 0).strafe, -1);
    close(gait(0, -1).back, 1);
    close(gait(-1, 1).turn, 45);
    close(gait(1, 1).turn, -45);
    close(gait(-1, -1).turn, -45);
    close(gait(1, -1).turn, 45);
  }
});
test('turning the hips preserves the spine attachment and world rotation', () => {
  const hips = { rotation: axis(2, 5) },
    spine = { rotation: axis(0, 22), translation: [0, 0.143, 0] };
  const pivot = trans(local(hips), spine.translation);
  const before = qmul(hips.rotation, spine.rotation);
  turnPelvis(hips, spine, 45);
  trans(local(hips), spine.translation).forEach((x, i) => close(x, pivot[i]));
  const after = qmul(hips.rotation, spine.rotation);
  after.forEach((v, i) => close(v, before[i]));
  assert.deepEqual(spine.translation, [0, 0.143, 0]);
});
test('takeoff freezes the foot cycle and fully removes gait sway until contact', () => {
  const s = state();
  launch(s);
  const gait = { ...restingGait(), move: 1, run: 1, phase: 0.24 };
  for (let i = 0; i < 118; i++) {
    integrateHeight(s, 1 / 60, 0, 4);
    advanceGait(gait, s, 1 / 60);
    close(gait.phase, 0.24);
    if (i > 10) close(gait.air, 1);
  }
});

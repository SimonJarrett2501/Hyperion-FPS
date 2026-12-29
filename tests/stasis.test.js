import test from 'node:test';
import assert from 'node:assert/strict';
import { stasis } from '../src/core/stasis.js';

test('Black Box slows to a complete stop, holds, then reverses', () => {
  let phase = 0, speed = 1;
  for (const dt of [.25, .25, .25, .25, .2]) {
    const step = stasis(phase, true, dt);
    assert.ok(step.speed < speed);
    assert.ok(step.seconds > 0 && step.seconds < dt);
    ({ phase, speed } = step);
  }
  assert.deepEqual(stasis(phase, true, 5), { phase: 1, speed: 0, seconds: 0 });
  assert.equal(speed, 0);
  assert.equal(stasis(phase, false, 1.2).speed, 1);
});
test('Integrated simulation time is independent of frame boundaries and reversals', () => {
  const a = stasis(0, true, .65);
  const b = stasis(a.phase, true, .64);
  const c = stasis(a.phase, false, .65);
  assert.equal(c.phase, 0);
  assert.ok(Math.abs(a.seconds - c.seconds) < 1e-12);
  assert.ok(Math.abs(a.seconds + b.seconds - stasis(0, true, 1.2).seconds) < 1e-12);
  assert.ok(Math.abs(stasis(1, false, 1.4).seconds - a.seconds - b.seconds - .2) < 1e-12);
});

test('a zero-delta frame on resume cannot suspend the world audio again', async () => {
  const { game } = await import('../src/core/state.js');
  const { worldSpeed } = await import('../src/core/audio.js');
  const original = { mix: game.mix, ambient: game.ambient, audio: game.audio, paused: game.paused };
  let suspended = 0;
  try {
    game.mix = { setSpeed() {}, master: { gain: {} } };
    game.ambient = { playbackRate: {} };
    game.audio = { suspend() { suspended++; } };
    game.paused = true;
    worldSpeed(0);
    game.paused = false;
    worldSpeed(stasis(1, false, 0).speed);
    assert.equal(suspended, 1);
  } finally {
    Object.assign(game, original);
  }
});

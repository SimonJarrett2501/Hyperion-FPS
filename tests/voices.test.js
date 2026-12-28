import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines, newVoices, updateVoices } from '../src/combat/voices.js';

function squad() {
  const enemies = Array.from({ length: 6 }, (_, id) => ({ id }));
  const g = {
    player: { z: 61 },
    deployment: { phase: 'idle' },
    audio: { currentTime: 0 },
    voices: newVoices(6),
    enemies,
    sound: true,
    clips: {},
  };
  // Vary the clip lengths, including the almost six-second idle line.
  for (const [bank, keys] of Object.entries(lines))
    keys.forEach((k, i) => {
      g.clips[k] = { duration: bank === 'idle' ? [5.87, 2.04, 3.81, 3.01][i] : 1.7 + 0.28 * i };
    });
  const log = [];
  const io = {
    voice(actor, key, rate) {
      const t = g.audio.currentTime;
      const playing = {
        actor,
        key,
        rate,
        t,
        end: t + g.clips[key].duration / rate,
        follow() {},
        stop() {
          this.stopped = true;
        },
      };
      log.push(playing);
      return playing;
    },
  };
  const at = (t) => {
    g.audio.currentTime = t;
    updateVoices(g, io);
  };
  return { g, log, at };
}
test('alternating lines, personal pitches and 10–25 s intervals through patrol, concealment and attack', () => {
  const { g, log, at } = squad();
  for (let i = 0; i < 10800; i++) {
    g.deployment.phase = ['idle', 'ambush', 'attack'][Math.floor(i / 3600)];
    at(i / 30);
  }
  const last = new Map();
  let prev;
  for (const call of log) {
    const { actor: a, rate, key, t } = call;
    assert.ok(rate >= 1 && rate <= 1.1);
    if (prev) {
      assert.notEqual(key, prev.key);
      assert.ok(t > prev.end);
    }
    if (last.has(a)) {
      const before = last.get(a);
      assert.equal(rate, before.rate);
      assert.ok(t - before.t >= 10 && t - before.t <= 25);
    }
    prev = call;
    last.set(a, call);
  }
  assert.equal(new Set([...last.values()].map((c) => c.rate)).size, 6);
  for (const phase of ['idle', 'ambush', 'attack'])
    assert.ok(log.some((c) => lines[phase].includes(c.key)));
});
test('a death can interrupt the fallen speaker and overlap only one other voice', () => {
  const { g, log, at } = squad();
  at(5);
  const talk = log[0];
  const others = g.enemies.filter((e) => e !== talk.actor);
  others[0].dead = true;
  at(5.01);
  assert.equal(log.length, 2);
  assert.ok(lines.death.includes(log[1].key) && !talk.stopped);
  others[1].dead = true;
  at(5.02);
  assert.ok(log[1].stopped && !talk.stopped);
  talk.actor.dead = true;
  at(5.03);
  assert.ok(talk.stopped && log[2].stopped);
  assert.equal(log[3].actor, talk.actor);
  assert.equal(log[3].rate, talk.rate);
  g.player.z = 24;
  at(5.04);
  assert.ok(log.every((c) => c.stopped));
});

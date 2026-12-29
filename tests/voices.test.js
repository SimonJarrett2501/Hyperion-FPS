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
test('alternating lines, per-line pitches and 10–25 s intervals during patrol and combat', () => {
  const { g, log, at } = squad();
  for (let i = 0; i < 7200; i++) {
    g.deployment.phase = ['idle', 'attack'][Math.floor(i / 3600)];
    at(i / 30);
  }
  const last = new Map();
  let prev;
  for (const call of log) {
    const { actor: a, rate, key, t } = call;
    assert.ok(rate >= 1 && rate <= 1.25);
    if (prev) {
      assert.notEqual(key, prev.key);
      assert.ok(t > prev.end);
    }
    if (last.has(a)) {
      const before = last.get(a);
      assert.notEqual(rate, before.rate);
      assert.ok(t - before.t >= 10 && t - before.t <= 25);
    }
    prev = call;
    last.set(a, call);
  }
  assert.equal(new Set([...last.values()].map((c) => c.rate)).size, 6);
  for (const phase of ['idle', 'attack']) assert.ok(log.some((c) => lines[phase].includes(c.key)));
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
  assert.ok(log.slice(1).every(c => c.rate >= 1 && c.rate <= 1.25));
  g.player.z = 24;
  at(5.04);
  assert.ok(log.every((c) => c.stopped));
});

test('one ambush call for the whole squad, silence until attack, rearmed by a new level', () => {
  const { g, log, at } = squad();
  at(5);
  g.deployment.phase = 'ambush';
  at(5.1);
  assert.equal(log.length, 1); // idle line still playing
  for (let i = 6; i < 132; i++) at(i);
  assert.equal(log.length, 2);
  assert.ok(lines.ambush.includes(log[1].key));
  assert.ok(log[1].t > log[0].end);
  g.player.z = 24;
  at(132);
  g.player.z = 60;
  at(133);
  assert.equal(log.length, 2);
  g.deployment.phase = 'attack';
  at(134);
  at(135);
  assert.ok(lines.attack.includes(log[2].key));
  g.voices = newVoices(6);
  g.deployment.phase = 'ambush';
  at(145);
  at(146);
  at(180);
  assert.equal(log.length, 4);
  assert.ok(lines.ambush.includes(log[3].key));
});

import { flyby, impact } from '../src/combat/ballistics.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { footstep, samples } from '../src/core/samples.js';
import { events } from '../src/core/audio.js';

test('concrete road, metal grating, crosswalk and vehicle bays select the right contacts', () => {
  for (const running of [false, true]) {
    const gait = running ? 'run' : 'walk';
    for (const [x, z] of [[0, -25], [0, 64], [7, 24], [-10, 24]])
      assert.equal(footstep(x, z, running), gait + '-concrete');
    for (const [x, z] of [[-11, -30], [-7, -26], [-9, 13], [-12, 18]])
      assert.equal(footstep(x, z, running), gait + '-metal');
  }
});

test('audio files are shipped and unused dirt tracks stay out of the preload list', () => {
  const spare = ['walk-dirt', 'run-dirt'];
  for (const name of spare) assert.ok(!(name in samples));
  for (const name of [...Object.keys(samples), ...spare]) {
    const asset = new URL('../assets/audio/' + name + '.mp3', import.meta.url);
    assert.ok(statSync(asset).size > 0);
  }
});

test('reload samples follow the magazine sequence once each', () => {
  assert.deepEqual(events.Reload.map(([, name]) => name),
    ['magazine-detach', 'magazine-dispensary', 'magazine-drop', 'magazine-insert']);
});

test('drawing and stowing the RPK each play a single recording within the clip', () => {
  for (const [action, key] of [['Draw', 'rifle-taking-on'], ['Stow', 'rifle-putting-back']]) {
    assert.equal(events[action].length, 1);
    const [[time, sound]] = events[action];
    assert.equal(sound, key);
    assert.ok(key in samples && time > 0 && time < 1.8);
  }
});

test('flyby uses the nearest point on the unobstructed forward shot', () => {
  const clips = [];
  const play = (...args) => clips.push(args);
  const eye = [0, 1.8, 0], dir = [0, 0, 1];
  flyby(play, eye, [0.3, 1.8, -5], dir, 4.9);
  flyby(play, eye, [0.3, 1.8, 1], dir, 60);
  flyby(play, eye, [0, 4, -5], dir, 60);
  assert.equal(clips.length, 0);
  flyby(play, eye, [-0.5, 1.8, -5], dir, 6);
  assert.equal(clips[0][0], 'bullet-flyby');
  assert.deepEqual(clips[0][2], [-0.5, 1.8, 0]);
  for (const metal of [false, true]) {
    impact(play, metal, eye);
    const [key, , point] = clips.at(-1);
    assert.match(key, metal ? /^bullet-metal-[123]$/ : /^bullet-concrete-[123]$/);
    assert.ok(samples[key]);
    assert.equal(point, eye);
  }
});

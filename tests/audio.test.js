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
  assert.deepEqual(events.Reload.map(([, name]) => name).filter((name) => name in samples),
    ['magazine-detach', 'magazine-dispensary', 'magazine-insert']);
});

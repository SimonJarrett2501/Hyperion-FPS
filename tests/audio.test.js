import { environment, loopEnd } from '../src/core/acoustics.js';
import { initialAtmosphere } from '../src/levels/atmosphere.js';
import { flyby, impact } from '../src/combat/ballistics.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { footstep, samples } from '../src/core/samples.js';
import { events, effectPitch } from '../src/core/audio.js';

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

test('room tails scale with interior size and a depressurized chamber goes dry', () => {
  const air = initialAtmosphere();
  const tail = (x, z) => environment(air, x, z, false, 0).seconds;
  const times = [[10, 8.5], [-11.18, -3], [7, 16], [0, 12], [0, 71]].map(([x, z]) => tail(x, z));
  assert.ok(times.every((t, i) => t > (times[i - 1] ?? 0)));
  assert.equal(tail(-11, -18), 0);
  assert.equal(tail(0, -24), 0);
  air.vacuum = true;
  assert.equal(tail(-11.18, -3), 0);
  assert.ok(tail(7, 16) > 0);
});

test('wind follows the outer leaf inside the chamber and remains outside', () => {
  const air = initialAtmosphere();
  air.vacuum = true;
  const wind = (q, z = -3) => environment(air, -11.18, z, false, q).wind;
  assert.equal(wind(0), 0);
  assert.ok(wind(0.001) > 0 && wind(0.001) < wind(0.5));
  assert.ok(wind(0.5) < wind(1));
  assert.equal(wind(1), 1);
  assert.equal(wind(0, -20), 1);
  assert.equal(wind(1, 3), 0);
  air.cycling = true;
  assert.equal(wind(0), 0);
});

test('low pressure muffles all ordinary sound and raises ringing only with the visor open', () => {
  const air = initialAtmosphere();
  const mix = (open, z = -25) => environment(air, 0, z, open, 0);
  assert.equal(mix(true, 5).volume, 1);
  assert.ok(mix(false).volume < 1 && mix(false).volume > 0.25);
  assert.equal(mix(true).volume, 0.25);
  assert.equal(mix(true).ringing, 0);
  air.exposure = 2;
  const early = mix(true).ringing;
  air.exposure = 20;
  assert.ok(early > 0 && mix(true).ringing > early);
  assert.equal(mix(false).ringing, 0);
  assert.equal(mix(true, 5).ringing, 0);
});

test('both channels wrap into the crossfade at the same sample', () => {
  const channels = [Float32Array.of(1, 2, 3, 4, 5, 6), Float32Array.of(2, 3, 4, 5, 6, 7)];
  const end = loopEnd({ length: 6, numberOfChannels: 2, sampleRate: 10, getChannelData: i => channels[i] }, 0.2);
  assert.equal(end, 0.4);
  for (const samples of channels) assert.equal(samples[0], samples[4]);
});

test('shots, door sounds and surface impacts vary within ten percent', t => {
  const rng = t.mock.method(Math, 'random', () => 0);
  for (const key of Object.keys(samples)) {
    const varied = /^(rpk-shot|delta-shot|door-|bullet-(metal|concrete)-)/.test(key);
    rng.mock.mockImplementation(() => 0);
    assert.equal(effectPitch(key), varied ? .9 : 1);
    rng.mock.mockImplementation(() => .999);
    assert.ok(Math.abs(effectPitch(key) - (varied ? 1.0998 : 1)) < 1e-9);
  }
});

import { createMix, loopEnd } from './acoustics.js';
import { samples, footstep } from './samples.js';
import { game } from './state.js';

const sr = 44100;
function makeFX(key) {
  const gun = key === 'bang';
  let d = gun ? 0.59 : 0.155,
    out = new Float32Array(Math.round(sr * d)),
    seed = 1739;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  const sin = Math.sin,
    exp = Math.exp,
    pi = Math.PI;
  let a = 0,
    b = 0,
    c = 0;
  for (let i = 0; i < out.length; i++) {
    let t = i / sr,
      n = noise();
    a += 0.029 * (n - a);
    b += 0.17 * (n - b);
    c += 0.006 * (n - c);
    let low = sin(2 * pi * (56 * t + 1.8 * (1 - exp(-110 * t))));
    let v = 0;
    if (gun) {
      v =
        1.02 * low * exp(-t * 28) +
        b * 3.4 * exp(-t * 44) +
        n * 0.76 * exp(-t * 118) +
        (a - c) * 3.5 * exp(-t * 9);
      if (t > 0.055) v += (b - a) * 0.47 * exp(-(t - 0.055) * 16);
      if (t > 0.107) v += a * 1.12 * exp(-(t - 0.107) * 12);
      v = 0.72 * Math.tanh(v);
    } else {
      const f = 868;
      for (let j of [0, 0.028, 0.076]) {
        let x = t - j;
        if (x < 0) continue;
        v +=
          (j === 0 ? 1 : j < 0.04 ? 0.63 : 0.26) *
          ((b + 0.26 * n) * 0.79 * exp(-x * 155) +
            (0.11 * sin(f * 6.283 * x) + 0.06 * sin(10.863 * f * x)) * exp(-x * 61) +
            0.14 * sin(6.283 * x * f * 0.233) * exp(-x * 85));
      }
    }
    out[i] = v * Math.min(1, t * 1900, (out.length - i) / 145);
  }
  return out;
}
const events = {
  Draw: [[0.45, 'rifle-taking-on']],
  Stow: [[1.0, 'rifle-putting-back']],
  Reload: [
    [0.415, 'magazine-detach'],
    [1.21, 'magazine-dispensary'],
    [2.66, 'magazine-insert'],
  ],
  Aim: [[0.01, 'aiming-on']],
  Lower: [[0.01, 'aiming-off']],
};
const cues = [
  [0.7, 'Draw'],
  [4.25, 'Aim'],
  [6.15, 'Lower'],
  [7, 'Reload'],
  [12.8, 'Stow'],
]
  .flatMap(([t, n]) => events[n].map(([dt, k]) => [t + dt, k]))
  .concat([
    ...Array.from({ length: 8 }, (_, i) => [3.1 + i / 10, 'rpk-shot']),
    ...Array.from({ length: 8 }, (_, i) => [11.12 + i / 10, 'rpk-shot']),
    [7 + 1.645, 'magazine-drop'], // fixed preview only
    [5.16, 'rpk-shot'],
    [5.64, 'rpk-shot'],
  ])
  .sort((a, b) => a[0] - b[0]);
// Only the simulation's context is suspended. The Black Box keeps real time.
let uiContext, transition, projection;
export function unlockMenu() {
  uiContext ??= new (window.AudioContext || window.webkitAudioContext)();
  if (uiContext.state !== 'running') uiContext.resume();
  return uiContext;
}
export function menuSound(key) {
  if (key.startsWith('time-')) {
    transition?.stop();
    projection?.stop();
  }
  if (!game.sound || !game.clips[key]) return;
  try {
    unlockMenu();
    const [level, offset] = samples[key];
    const node = uiContext.createBufferSource();
    node.buffer = game.clips[key];
    const gain = uiContext.createGain();
    const end = uiContext.currentTime + node.buffer.duration - offset;
    gain.gain.value = level;
    gain.gain.setValueAtTime(level, end - .025);
    gain.gain.linearRampToValueAtTime(0, end);
    node.connect(gain).connect(uiContext.destination);
    if (key.startsWith('time-')) transition = node;
    if (key === 'menu-appears') projection = node;
    node.start(0, offset);
  } catch (error) {
    console.warn('Menu audio unavailable', error);
  }
}

const active = new Set();
export function worldSpeed(speed) {
  if (!game.mix) return;
  for (const node of active) node.playbackRate.value = (node.pitch ?? 1) * speed;
  game.ambient.playbackRate.value = speed;
  game.mix.setSpeed(speed);
  game.mix.master.gain.value = game.sound ? Math.sqrt(speed) : 0;
  if (!speed && game.paused) game.audio.suspend();
}

const cursor = {};
export function stopEffects(key) {
  if (!key) playerSpeech = null;
  for (const node of active) {
    if (!key || node.key === key) {
      node.stop();
      active.delete(node);
    }
  }
}

export function contact(landing = false) {
  const { x, z } = game.player;
  const running = landing || game.locomotion === 'run';
  noise(footstep(x, z, running), landing ? 1.4 : game.locomotion === 'duck' ? 0.52 : 1);
}

export function effectPitch(key) {
  const varied = key === 'rpk-shot' || key === 'delta-shot' || key === 'bang' ||
    key.startsWith('door-') || key.startsWith('bullet-metal-') || key.startsWith('bullet-concrete-');
  return varied ? .9 + Math.random() * .2 : 1;
}

function noise(k, volume = 1, point) {
  if (!game.sound || !game.audio) return;
  const sample = samples[k];
  if (sample && !game.clips[k]) {
    if (k !== 'rpk-shot') return;
    k = 'bang';
  }
  if (!game.clips[k]) {
    let wave = makeFX(k),
      buffer = game.audio.createBuffer(1, wave.length, sr);
    buffer.copyToChannel(wave, 0);
    game.clips[k] = buffer;
  }
  let node = game.audio.createBufferSource(),
    gain = game.audio.createGain();
  const [level, offset, hits, length] = samples[k] || [0.48, 0];
  if (k === 'helmet-visor') stopEffects(k);
  node.key = k;
  active.add(node);
  node.onended = () => active.delete(node);
  const amplitude = level * volume;
  gain.gain.value = amplitude;
  node.buffer = game.clips[k];
  node.pitch = effectPitch(k);
  node.playbackRate.value = node.pitch * game.speed;
  node.connect(gain);
  if (point) {
    const dx = point[0] - game.player.x, dz = point[2] - game.player.z;
    const yaw = game.yaw + (game.third ? game.orbit : 0);
    const pan = game.audio.createStereoPanner();
    pan.pan.value = 0.9 * (dx * Math.cos(yaw) + dz * Math.sin(yaw)) / Math.max(0.25, Math.hypot(dx, dz));
    const distance = Math.hypot(dx, dz, point[1] - game.altitude - 1.6);
    gain.gain.value *= Math.min(1, 5 / distance);
    gain.connect(pan).connect(game.mix.input);
  } else gain.connect(game.mix.input);
  if (hits) {
    const index = cursor[k] || 0;
    cursor[k] = (index + 1) % hits.length;
    const now = game.audio.currentTime;
    const end = now + length / Math.max(.001, node.playbackRate.value);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(amplitude, now + 0.002);
    gain.gain.setValueAtTime(amplitude, end - 0.026);
    gain.gain.linearRampToValueAtTime(0, end);
    node.start(now, hits[index], length);
  } else node.start(0, offset);
}
// Both renders share a playhead. Only the sealed helmet bypasses the world
// mix. Gasping goes through the same low-pressure gain and filter as footsteps.
let playerSpeech;
const breathingLoops = new WeakMap();
export function syncSpeech() {
  const ctx = game.audio, cue = game.dialogue?.current;
  if (!ctx || !game.mix || !game.sound) return;
  const now = ctx.currentTime;
  if (playerSpeech?.cue !== cue) {
    for (const { node, gain } of playerSpeech?.tracks ?? []) {
      if (!active.has(node)) continue;
      gain.setTargetAtTime(0, now, .003);
      node.stop(now + .02);
    }
    playerSpeech = null;
    if (!cue) return;
    const { offset, seconds } = cue.line;
    const elapsed = Math.max(0, game.time - cue.started);
    const breathing = cue.key === 'suffocate';
    const tracks = [];
    playerSpeech = { cue, tracks, open: game.open };
    if (elapsed >= seconds) return;
    for (const name of breathing ? ['suffocate'] : ['open', 'helmet']) {
      const key = 'infantryman/' + name;
      const buffer = game.clips[key];
      if (!buffer) continue;
      const node = ctx.createBufferSource(), bus = ctx.createGain();
      const open = name === 'open', level = samples[key][0];
      node.buffer = buffer;
      node.playbackRate.value = game.speed;
      node.key = key;
      node.onended = () => active.delete(node);
      active.add(node);
      bus.gain.value = breathing || open === game.open ? level : 0;
      node.connect(bus).connect(name === 'helmet' ? game.mix.master : game.mix.input);
      tracks.push({ node, gain: bus.gain, open, level });
      if (breathing) {
        if (!breathingLoops.has(buffer)) breathingLoops.set(buffer, loopEnd(buffer, .08));
        node.loop = true;
        node.loopEnd = breathingLoops.get(buffer);
        node.start(now, elapsed % node.loopEnd);
      } else node.start(now, offset + elapsed, seconds - elapsed);
    }
  }
  if (!playerSpeech || playerSpeech.open === game.open || cue.key === 'suffocate') return;
  playerSpeech.open = game.open;
  for (const { gain, open, level } of playerSpeech.tracks)
    gain.setTargetAtTime(open === game.open ? level : 0, now, .012);
}

// Mono dialogue follows the actor and the camera independently of gunfire.
export function voice(actor, key, rate) {
  const ctx = game.audio;
  const node = ctx.createBufferSource();
  const gain = ctx.createGain();
  const pan = ctx.createStereoPanner();
  node.buffer = game.clips[key];
  node.pitch = rate;
  node.playbackRate.value = rate * game.speed;
  node.key = key;
  node.connect(gain).connect(pan).connect(game.mix.input);
  const playback = {
    actor,
    end: game.time + node.buffer.duration / rate,
    get stopped() {
      return !active.has(node);
    },
    stop() {
      if (active.delete(node)) node.stop();
    },
    follow() {
      const origin = actor.points.skull;
      const dx = origin[0] - game.player.x,
        dz = origin[2] - game.player.z;
      const distance = Math.max(1, Math.hypot(dx, dz, origin[1] - game.altitude - 1.6));
      const yaw = game.yaw + (game.third ? game.orbit : 0);
      const side = (dx * Math.cos(yaw) + dz * Math.sin(yaw)) / distance;
      const level = Math.min(1, 13 / distance) * Math.min(1, (game.player.z - 26.9) / 5);
      gain.gain.setTargetAtTime(Math.max(0, level), ctx.currentTime, 0.035);
      pan.pan.setTargetAtTime(0.86 * side, ctx.currentTime, 0.035);
    },
  };
  node.onended = () => active.delete(node);
  active.add(node);
  gain.gain.value = 0;
  playback.follow();
  node.start();
  return playback;
}
function cue(list, a, b) {
  for (let [t, name] of list || []) if (a < t && t <= b) noise(name);
}
function soundOn() {
  try {
    game.audio ??= new (window.AudioContext || window.webkitAudioContext)();
    game.audio.resume();
    game.mix ??= createMix(game.audio);
    game.mix.master.gain.value = game.sound ? Math.sqrt(game.speed) : 0;
    if (!game.ambient) {
      game.ambient = game.audio.createBufferSource();
      let b = game.audio.createBuffer(1, sr * 3, sr),
        data = b.getChannelData(0),
        v = 0;
      for (let i = 0; i < data.length; i++) {
        let t = (2 * Math.PI * i) / sr;
        v += 0.025 * (Math.random() - 0.5 - v);
        data[i] =
          v * 0.35 +
          0.0077 * Math.sin(t * 63) +
          0.003 * Math.sin(t * 126) +
          0.002 * Math.sin(t * 173);
      }
      game.ambient.buffer = b;
      game.ambient.loop = true;
      game.airVolume = game.audio.createGain();
      game.airVolume.gain.value = 0;
      game.ambient.connect(game.airVolume);
      game.airVolume.connect(game.mix.input);
      game.ambient.start();
    }
    unlockMenu();
  } catch (error) {
    console.warn('Audio unavailable', error);
  }
}

export { events, cues, noise, cue, soundOn };

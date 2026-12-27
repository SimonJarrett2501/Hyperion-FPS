import { samples, footstep } from './samples.js';
import { game } from './state.js';

const sr = 44100;
function makeFX(key) {
  const gun = key === 'bang',
    mech = key === 'servo',
    hit = key === 'floor';
  let d = gun ? 0.59 : mech ? 0.31 : hit ? 0.26 : 0.155,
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
    } else if (mech) {
      v =
        (0.044 * sin(2 * pi * (382 * t + 118 * t * t)) + 0.12 * (b - a) + 0.022 * sin(3791 * t)) *
        sin((t * pi) / d);
    } else {
      let f = hit ? 420 : key === 'snap' ? 1245 : 868;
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
  Draw: [
    [0.16, 'servo'],
    [0.49, 'snap'],
    [0.78, 'tap'],
    [1.68, 'snap'],
  ],
  Stow: [
    [0.15, 'tap'],
    [0.9, 'servo'],
    [1.3, 'snap'],
    [1.42, 'tap'],
  ],
  Reload: [
    [0.415, 'magazine-detach'],
    [1.21, 'magazine-dispensary'],
    [1.645, 'floor'],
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
    [5.16, 'rpk-shot'],
    [5.64, 'rpk-shot'],
  ])
  .sort((a, b) => a[0] - b[0]);
const active = new Set();
const cursor = {};
export function stopEffects(key) {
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

function noise(k, volume = 1) {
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
  node.playbackRate.value = Math.sqrt(game.speed);
  node.connect(gain);
  gain.connect(game.audio.destination);
  if (hits) {
    const index = cursor[k] || 0;
    cursor[k] = (index + 1) % hits.length;
    const now = game.audio.currentTime;
    const end = now + length / node.playbackRate.value;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(amplitude, now + 0.002);
    gain.gain.setValueAtTime(amplitude, end - 0.026);
    gain.gain.linearRampToValueAtTime(0, end);
    node.start(now, hits[index], length);
  } else node.start(0, offset);
}
function cue(list, a, b) {
  for (let [t, name] of list || []) if (a < t && t <= b) noise(name);
}
function soundOn() {
  try {
    game.audio ??= new (window.AudioContext || window.webkitAudioContext)();
    game.audio.resume();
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
      game.ambient.connect(game.airVolume);
      game.airVolume.connect(game.audio.destination);
      game.ambient.start();
    }
    game.airVolume.gain.value = game.sound ? 0.91 : 0;
  } catch {}
}

export { events, cues, noise, cue, soundOn };

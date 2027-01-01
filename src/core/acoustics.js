import { headWound } from '../player/wounds.js';
import { exposed } from '../levels/atmosphere.js';
import { inChamber, zoneAt } from '../levels/layout.js';
import { samples } from './samples.js';

// Approximate RT60 in seconds for the concrete rooms, from small to large.
const decay = {
  'Бытовка': .84, 'Диспетчерская': 1.52, 'Технический коридор': .95,
  'Ремонтный цех': 3.15, 'Литейный цех': 4.4,
  'Щиток': 0.36,
  'Шлюз': 0.48,
  'Кухня и зона отдыха': 0.67,
  'Коридор КО-МО': 0.72,
  'Коридор КД-МО': 0.88,
  'Склад запчастей': 0.76,
  'Бокс 01': 1.02,
  'Бокс 02': 1.02,
  'Подъём к проезду': 1.38,
  'Проезд': 1.58,
  'Склад контейнеров': 2.55,
};

export function environment(air, x, z, open, door, head = 0) {
  const low = exposed(air, x, z);
  const uncovered = low && open;
  return {
    seconds: low ? 0 : decay[zoneAt(x, z)] ?? 0,
    volume: uncovered ? 0.25 : low ? 0.55 : 1,
    cutoff: low ? 3800 : 22000,
    // A shut outer leaf stops the wind in the chamber even before pressure returns.
    wind: !low ? 0 : inChamber(x, z) ? Math.sqrt(door) : 1,
    ringing: .012 * Math.max(head, uncovered ? 1 - Math.exp(-air.exposure / 7) : 0),
  };
}

// Early reflections, then a diffuse stereo tail with faster high-frequency loss.
function impulse(ctx, seconds) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, Math.ceil(rate * seconds), rate);
  const delay = 0.008 + 0.013 * seconds;
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let smooth = 0, energy = 0;
    for (let i = Math.ceil(delay * rate); i < data.length; i++) {
      const t = i / rate - delay;
      const v = Math.random() * 2 - 1;
      smooth += 0.24 * (v - smooth);
      const sample = (smooth + (v - smooth) * 0.5 * Math.exp(-t * 15)) *
        Math.exp(-6.91 * t / seconds) * Math.min(1, t / 0.018);
      data[i] = sample;
      energy += sample * sample;
    }
    const scale = 0.88 / Math.sqrt(energy);
    for (let i = 0; i < data.length; i++) data[i] *= scale;
    for (const [offset, gain] of [[1, 0.34], [1.48, -0.25], [2.16, 0.2]])
      data[Math.round(rate * (offset * delay + ch * 0.0013))] += gain;
  }
  return buffer;
}

// Crossfade the recording's end onto its beginning once, before starting any sources.
export function loopEnd(buffer, fade) {
  const n = Math.min(Math.floor(buffer.length / 2), Math.round(buffer.sampleRate * fade));
  const end = buffer.length - n;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const a = buffer.getChannelData(ch);
    for (let i = 0; i < n; i++) {
      const angle = i / n * Math.PI / 2;
      a[i] = a[end + i] * Math.cos(angle) + a[i] * Math.sin(angle);
    }
  }
  return end / buffer.sampleRate;
}

export function createMix(ctx) {
  const input = ctx.createGain(), master = ctx.createGain(), pressure = ctx.createGain();
  const limit = ctx.createDynamicsCompressor(), filter = ctx.createBiquadFilter();
  limit.threshold.value = -3;
  limit.knee.value = 3;
  limit.ratio.value = 10;
  limit.attack.value = 0.002;
  limit.release.value = 0.12;
  filter.type = 'lowpass';
  filter.frequency.value = 22000;
  filter.Q.value = -3;
  input.connect(limit).connect(filter).connect(pressure).connect(master).connect(ctx.destination);

  // The tinnitus is internal and bypasses the low-pressure attenuation.
  const tone = ctx.createOscillator(), ringing = ctx.createGain();
  tone.frequency.value = 3650;
  ringing.gain.value = 0;
  tone.connect(ringing).connect(master);
  tone.start();

  const responses = new Map();
  let room, wind, fixtures, lastScan = -Infinity, lastAir;
  const lamps = new Map();
  const targets = new WeakMap();
  function setRoom(seconds) {
    if ((room?.seconds ?? 0) === seconds) return;
    if (room) {
      const { convolver, wet } = room;
      input.disconnect(convolver);
      wet.gain.setTargetAtTime(0, ctx.currentTime, 0.009);
      setTimeout(() => { convolver.disconnect(); wet.disconnect(); }, 80);
      room = null;
    }
    if (!seconds) return;
    if (!responses.has(seconds)) responses.set(seconds, impulse(ctx, seconds));
    const convolver = ctx.createConvolver(), wet = ctx.createGain();
    convolver.normalize = false;
    convolver.buffer = responses.get(seconds);
    wet.gain.value = 0.18 + seconds * 0.085;
    input.connect(convolver).connect(wet).connect(limit);
    room = { seconds, convolver, wet };
  }

  const ends = new Map();
  function loop(buffer, destination, spatial = false) {
    if (!ends.has(buffer)) ends.set(buffer, loopEnd(buffer, spatial ? 0.1 : 0.55));
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopEnd = ends.get(buffer);
    gain.gain.value = 0;
    source.connect(gain).connect(destination);
    source.start(0, spatial ? Math.random() * source.loopEnd : 0);
    return { source, gain };
  }

  // Avoid scheduling identical automation every frame while standing still.
  function smooth(param, value, time, reset = false) {
    if (!reset && targets.get(param) === value) return;
    targets.set(param, value);
    const now = ctx.currentTime;
    if (reset) {
      param.cancelScheduledValues(now);
      param.setValueAtTime(value, now);
    } else {
      param.setTargetAtTime(value, now, time);
    }
  }

  let engine, timeScale=1;
  function updateMotor(game,x,z) {
    const truck=game.truck;
    if(!truck)return;
    const idle=game.clips['sg1/steady'], pull=game.clips['sg1/accelerate'];
    if(!engine && idle && pull) {
      // Keep the constant-load portion. The original fade is for a single pass.
      const rate=pull.sampleRate, start=Math.round(.45*rate);
      const looped=ctx.createBuffer(pull.numberOfChannels,Math.round(2.35*rate),rate);
      for(let i=0;i<pull.numberOfChannels;i++) {
        looped.copyToChannel(pull.getChannelData(i).subarray(start,start+looped.length),i);
      }
      const pan=ctx.createStereoPanner();
      pan.connect(input);
      engine={pan,idle:loop(idle,pan,true),pull:loop(looped,pan,true)};
    }
    if(!engine)return;
    const {pan,idle:low,pull:high}=engine;
    const dx=truck.x-x,dz=truck.z-z,dist=Math.hypot(dx,dz);
    const yaw=game.yaw+(game.third?game.orbit:0);
    const speed=Math.abs(truck.speed)*.09;
    const gain=truck.running ? 1/(1+.031*dist*dist) : 0;
    const power=.73*truck.load+.27*speed;
    smooth(pan.pan,truck.ride?0:.83*(dx*Math.cos(yaw)+dz*Math.sin(yaw))/Math.max(1,dist),.04);
    smooth(low.gain.gain,gain*(1-.82*power)*samples['sg1/steady'][0],.07);
    smooth(high.gain.gain,gain*power*samples['sg1/accelerate'][0],.085);
    smooth(low.source.playbackRate,timeScale*(1+.36*speed),.07);
    smooth(high.source.playbackRate,timeScale*(.78+.48*speed),.07);
  }

  function updateLamps(clip, eye, yaw, ray, now) {
    const radius = 6;
    for (const light of fixtures) {
      const dx = light[0] - eye[0], dy = light[1] - eye[1], dz = light[2] - eye[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      let lamp = lamps.get(light);
      if (d2 >= radius * radius) {
        if (lamp) {
          lamp.gain.gain.setTargetAtTime(0, now, 0.02);
          lamp.source.stop(now + 0.1);
          lamps.delete(light);
        }
        continue;
      }
      const d = Math.max(0.1, Math.sqrt(d2));
      if (!lamp) {
        const pan = ctx.createStereoPanner();
        pan.connect(input);
        lamp = { pan, ...loop(clip, pan, true) };
        lamps.set(light, lamp);
      }
      const blocked = ray(eye, [dx / d, dy / d, dz / d]).t < d - 0.2;
      const level = samples['lamp-buzz'][0] * (1 - d / radius) ** 2;
      const side = (dx * Math.cos(yaw) + dz * Math.sin(yaw)) / d;
      smooth(lamp.gain.gain, blocked ? 0 : level, 0.04);
      smooth(lamp.pan.pan, 0.9 * side, 0.04);
    }
  }

  function update(game, map, eyeY, ray) {
    const now = ctx.currentTime;
    const { x, z } = game.player;
    updateMotor(game,x,z);
    const outer = map.doors.find(d => d.airlock === 'outer');
    const env = environment(game.air, x, z, game.open, outer.q, game.reconstruction ? 0 : headWound(game));
    const reset = lastAir !== game.air;
    lastAir = game.air;
    setRoom(env.seconds);
    smooth(pressure.gain, env.volume, 0.035, reset);
    smooth(filter.frequency, env.cutoff, 0.035, reset);
    smooth(ringing.gain, env.ringing, 0.08, reset);
    smooth(game.airVolume.gain, env.seconds ? 0.48 : 0, 0.035, reset);
    if (!wind && game.clips['mars-wind']) wind = loop(game.clips['mars-wind'], limit);
    if (wind) smooth(wind.gain.gain, samples['mars-wind'][0] * env.wind, 0.012, reset);
    if (game.clips['lamp-buzz'] && (reset || now - lastScan >= 0.05)) {
      fixtures ??= [...map.lights, ...map.extraLampPositions];
      lastScan = now;
      updateLamps(game.clips['lamp-buzz'], [x, eyeY, z], game.yaw + (game.third ? game.orbit : 0), ray, now);
    }
  }
  function setSpeed(speed) {
    timeScale=speed;
    tone.frequency.value = 3650 * speed;
    if (wind) wind.source.playbackRate.value = speed;
    for (const { source } of lamps.values()) source.playbackRate.value = speed;
  }
  return { input, master, update, setSpeed };
}

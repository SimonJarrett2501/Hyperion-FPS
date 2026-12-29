import { loopEnd } from '../core/acoustics.js';
import { unlockMenu } from '../core/audio.js';
import { samples } from '../core/samples.js';
import { game } from '../core/state.js';

// The radio is part of the title screen, independent of the simulation clock.
let radio, loopSeconds;
export function startRadio() {
  if (!game.sound || document.hidden) return;
  if (radio) {
    if (radio.ctx.state === 'suspended') unlockMenu();
    return;
  }
  const background = game.clips['constant-statics'];
  const burst = game.clips['temporary-statics'];
  if (!background && !burst) return;
  let ctx;
  try {
    ctx = unlockMenu();
  } catch { return; }
  const mix = ctx.createGain();
  mix.gain.setValueAtTime(0, ctx.currentTime);
  mix.gain.linearRampToValueAtTime(1, ctx.currentTime + .32);
  mix.connect(ctx.destination);
  const meter = ctx.createAnalyser();
  meter.fftSize = 1024;
  meter.connect(mix);
  const state = radio = { ctx, mix, meter, data: new Float32Array(meter.fftSize) };
  if (background) {
    const bed = state.bed = ctx.createBufferSource();
    bed.buffer = background;
    bed.loop = true;
    loopSeconds ??= loopEnd(background, .16);
    bed.loopEnd = loopSeconds;
    const gain = ctx.createGain();
    gain.gain.value = samples['constant-statics'][0];
    bed.connect(gain).connect(mix);
    bed.start();
  }
  if (!burst) return;
  function transmit(delay) {
    const source = state.source = ctx.createBufferSource();
    source.buffer = burst;
    const gain = ctx.createGain();
    gain.gain.value = samples['temporary-statics'][0];
    source.connect(gain).connect(meter);
    source.onended = () => {
      if (state === radio) transmit(8 + 16 * Math.random());
    };
    source.start(ctx.currentTime + delay);
  }
  transmit(.35);
}

export function stopRadio() {
  if (!radio) return;
  const {ctx, mix, bed, source} = radio;
  radio = undefined;
  const now = ctx.currentTime;
  mix.gain.cancelScheduledValues(now);
  mix.gain.setValueAtTime(mix.gain.value, now);
  mix.gain.linearRampToValueAtTime(0, now + .12);
  bed?.stop(now + .13);
  source?.stop(now + .13);
  setTimeout(() => mix.disconnect(), 180);
}

export function interference() {
  if (!radio) return 0;
  const {meter, data} = radio;
  meter.getFloatTimeDomainData(data);
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  return Math.max(0, Math.min(1, (peak - .045) * 5));
}

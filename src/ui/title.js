import { game } from '../core/state.js';
import { startRadio, stopRadio, interference } from './radio.js';

const art = document.getElementById('titleArt');
const poster = art.querySelector('.poster');
const tear = art.querySelector('.tear');
const grain = document.getElementById('static');
const ctx = grain.getContext('2d', { alpha: false });
const frame = ctx.createImageData(grain.width, grain.height);
const pixels = new Uint32Array(frame.data.buffer);
let animation, last = 0, strength = 0;

function vibrate(now) {
  animation = requestAnimationFrame(vibrate);
  if (now - last < 1000 / 30) return;
  const dt = now - last;
  last = now;
  // The strongest transients are short. Hold their visual decay for a few frames.
  strength = Math.max(interference(), strength * Math.exp(-dt / 105));
  const signed = () => Math.random() * 2 - 1;
  const amplitude = innerHeight * (.00083 + .009 * strength);
  poster.style.transform = `translate3d(${signed()*amplitude}px,${signed()*amplitude*.65}px,0) scale(1.022)`;
  tear.style.visibility = strength > .1 ? 'visible' : 'hidden';
  if (strength > .1) {
    const top = Math.random() * 92;
    tear.style.clipPath = `inset(${top}% 0 ${99-top-6*strength}% 0)`;
    tear.style.transform = `translateX(${signed()*strength*1.55}vw) scale(1.022)`;
  }
  for (let i = 0; i < pixels.length; i++)
    pixels[i] = 0xff000000 | (Math.random()*256 | 0) * 0x010101;
  ctx.putImageData(frame, 0, 0);
  grain.style.opacity = .037 + strength * .25;
}

function syncRadio() {
  if (document.hidden || !game.sound) stopRadio();
  else startRadio();
}
export function projectTitle() {
  animation = requestAnimationFrame(vibrate);
  syncRadio();
  document.addEventListener('visibilitychange', syncRadio);
  document.addEventListener('pointerdown', syncRadio);
  document.addEventListener('keydown', syncRadio);
}
export function dismissTitle() {
  cancelAnimationFrame(animation);
  stopRadio();
  document.removeEventListener('visibilitychange', syncRadio);
  document.removeEventListener('pointerdown', syncRadio);
  document.removeEventListener('keydown', syncRadio);
}

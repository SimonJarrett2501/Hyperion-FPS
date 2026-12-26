import { spawn } from '../levels/layout.js';
import { clamp } from '../core/math.js';
import { $, cv } from '../rendering/webgl.js';
import { live, resetGait } from './animation.js';
import { noise } from '../core/audio.js';
import { game } from '../core/state.js';
import { play, release, stopHold, trigger, toggleDraw, reload, decide } from '../weapons/rpk29.js';
import { text, msg } from '../ui/hud.js';
import { aimFactor } from '../rendering/scene.js';
import { takeOff } from '../physics/movement.js';
import { setupDoors, interact } from '../levels/doors.js';
import { start, pause } from '../core/game.js';

document.addEventListener('pointerlockchange', () => {
  game.lock = document.pointerLockElement === cv;
  if (!game.lock && !game.freeMouse && game.active) pause();
});
document.addEventListener('pointerlockerror', () => {
  game.freeMouse = true;
});
window.addEventListener('blur', () => {
  if (game.active) pause();
});
window.addEventListener('resize', () => (game.redraw = true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.active) pause();
});
document.addEventListener('mousemove', (e) => {
  if (!game.active || (!game.lock && !game.freeMouse)) return;
  const k = Number($('sens').value) * 0.00022 * (1 - 0.398 * aimFactor());
  if (game.third && (game.keys.AltLeft || game.keys.AltRight)) game.orbit += e.movementX * k;
  else game.yaw += e.movementX * k;
  game.pitch = clamp(game.pitch - e.movementY * k, -1.444, 1.415);
});
cv.addEventListener(
  'wheel',
  (e) => {
    if (game.third) {
      game.distance = clamp(game.distance + e.deltaY * 0.0024, 0.87, 5.4);
      e.preventDefault();
    }
  },
  { passive: false },
);
document.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('mousedown', (e) => {
  if (!game.model) return;
  if (!game.active) {
    if (game.first) start();
    return;
  }
  if (e.button === 0) {
    trigger();
    decide();
  }
  if (e.button === 2 && game.mode !== 'Carry' && game.mode !== 'Stow') {
    game.rightOn = true;
    decide();
  }
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) stopHold();
  if (e.button === 2) game.rightOn = false;
});
function toggleCamera() {
  game.third = !game.third;
  game.orbit = 0;
  game.distance = 3.45;
  msg(game.third ? 'Вид со стороны  ·  Alt + мышь — облететь бойца' : 'Вид от первого лица', 1.8);
}
function toggleSound() {
  game.sound = !game.sound;
  if (game.airVolume) game.airVolume.gain.value = game.sound ? 0.91 : 0;
  text('sounds', game.sound ? 'Включён' : 'Выключен');
  if (game.sound) noise('tap');
}
function full() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.()?.catch(() => {});
}
document.addEventListener('keydown', (e) => {
  let k = e.code;
  if (!game.active && e.target.closest?.('button, select, input') && k !== 'KeyP') return;
  if (k === 'Escape' || k === 'KeyP') {
    if (!e.repeat) {
      if (game.active) pause();
      else if (!game.first && k === 'KeyP') start();
    }
    return;
  }
  if (!game.active) {
    if (k === 'Enter' && !e.repeat) start();
    return;
  }
  if (!e.metaKey) e.preventDefault();
  game.keys[k] = true;
  if (e.repeat) return;
  if (k === 'Digit1' || k === 'Numpad1') toggleDraw();
  if (k === 'KeyR') reload();
  if (k === 'KeyE') interact();
  if (k === 'KeyV') toggleCamera();
  if (k === 'KeyB') {
    game.open = !game.open;
    noise('servo');
    msg(game.open ? 'Забрало открыто' : 'Забрало закрыто');
  }
  if (k === 'KeyC') game.ducked = !game.ducked;
  if (k === 'Space') takeOff();
  if (k === 'KeyH') live.pain = 0.00001;
  if (k === 'KeyM') toggleSound();
  if (k === 'KeyG') live.blink = 0;
  if (k === 'KeyT') {
    $('manual').hidden = true;
    live.face = { auto: 'talk', talk: 'frown', frown: 'still', still: 'auto', manual: 'auto' }[
      live.face
    ];
    $('expression').value = live.face;
    game.open = true;
    msg({ auto: 'Авто', talk: 'Речь', frown: 'Хмурится', still: 'Покой' }[live.face]);
  }
});
document.addEventListener('keyup', (e) => {
  delete game.keys[e.code];
});
function refreshLanguage() {
  text('sounds', game.sound ? 'Включён' : 'Выключен');
  game.redraw = true;
}
$('language').addEventListener('change', refreshLanguage);
refreshLanguage();
$('go').onclick = start;
$('begin').onclick = start;
$('sounds').onclick = toggleSound;
$('full').onclick = full;
$('expression').onchange = () => {
  live.face = $('expression').value;
  game.open = true;
  $('manual').hidden = live.face !== 'manual';
};
$('reset').onclick = () => {
  game.altitude = game.vertical = 0;
  game.airborne = false;
  game.recovery = game.impact = 0;
  game.moving = false;
  resetGait();
  Object.assign(game, spawn());
  game.orbit = 0;
  game.third = false;
  setupDoors();
  game.ducked = false;
  game.drops = [];
  game.marks = [];
  game.sparks = [];
  game.ammo = 45;
  game.cmd = '';
  game.kick = game.flashTimer = 0;
  play('Hip');
  release();
  game.locomotion = 'stand';
  game.open = false;
  Object.assign(live, {
    visor: 0,
    face: 'auto',
    life: 0,
    blink: 1,
    pain: 0,
    clench: 0,
  });
  $('expression').value = 'auto';
  $('manual').hidden = true;
  start();
};

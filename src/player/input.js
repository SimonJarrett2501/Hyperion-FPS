import { resetLevel } from '../core/reset.js';
import { clamp } from '../core/math.js';
import { $, cv } from '../rendering/webgl.js';
import { live } from './animation.js';
import { menuBack } from '../ui/menu.js';
import { noise, stopEffects, menuSound } from '../core/audio.js';
import { game } from '../core/state.js';
import { release, stopHold, trigger, toggleDraw, reload, decide } from '../weapons/rpk29.js';
import { text, msg } from '../ui/hud.js';
import { aimFactor } from '../rendering/scene.js';
import { takeOff } from '../physics/movement.js';
import { interact } from '../levels/doors.js';
import { resetZoom, setZoom } from './optics.js';
import { start, pause, capture } from '../core/game.js';

document.addEventListener('pointerlockchange', () => {
  game.lock = document.pointerLockElement === cv;
  if (game.lock) game.freeMouse = false;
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
  if (document.hidden) {
    if (game.active) pause();
    game.audio?.suspend();
  }
});
document.addEventListener('mousemove', (e) => {
  if (!game.active || (!game.lock && !game.freeMouse)) return;
  const k = Number($('sens').value) * 0.00022 * (1 - 0.398 * aimFactor()) / game.magnification;
  if (game.third && (game.keys.AltLeft || game.keys.AltRight)) game.orbit += e.movementX * k;
  else game.yaw += e.movementX * k;
  game.pitch = clamp(game.pitch - e.movementY * k, -1.444, 1.415);
});
cv.addEventListener(
  'wheel',
  (e) => {
    if (game.active && game.third) {
      game.distance = clamp(game.distance + e.deltaY * 0.0024, 0.87, 5.4);
      e.preventDefault();
    }
  },
  { passive: false },
);
document.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('mousedown', (e) => {
  if (!game.active) return;
  if (!game.lock || !game.audio) capture();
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
function zoom(down, now) {
  if (down && live.visor > 0) return;
  if (!setZoom(game, down, now)) return;
  stopEffects('zoom-in');
  stopEffects('zoom-out');
  noise(down ? 'zoom-in' : 'zoom-out');
}
function disengage() {
  resetZoom(game);
  stopEffects('zoom-in');
  stopEffects('zoom-out');
}
function toggleCamera() {
  disengage();
  game.third = !game.third;
  game.orbit = 0;
  game.distance = 3.45;
  msg(game.third ? 'Вид со стороны  ·  Alt + мышь — облететь бойца' : 'Вид от первого лица', 1.8);
}
function toggleSound() {
  game.sound = !game.sound;
  if (!game.sound) stopEffects();
  if (game.mix) game.mix.master.gain.value = game.sound ? Math.sqrt(game.speed) : 0;
  text('sounds', game.sound ? 'Включён' : 'Выключен');
  if (game.sound) game.paused ? menuSound('menu-confirm') : noise('tap');
}
function full() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.()?.catch(() => {});
}
document.addEventListener('keydown', (e) => {
  if (game.first) return;
  let k = e.code;
  if (k === 'Escape' || k === 'KeyP') {
    if (!e.repeat) {
      if (game.active) pause();
      else if (!$('menu').hidden && (k === 'KeyP' || !menuBack())) start();
    }
    return;
  }
  if (!game.active || e.defaultPrevented) return;
  if (!e.metaKey) e.preventDefault();
  game.keys[k] = true;
  if (e.repeat) return;
  if (!game.audio) capture();
  if (k === 'KeyZ') zoom(true, e.timeStamp);
  if (k === 'KeyT' && !game.open && live.visor === 0) {
    game.hybrid = !game.hybrid;
    stopEffects('hud-switch');
    noise('hud-switch');
  }
  if (k === 'Digit1' || k === 'Numpad1') toggleDraw();
  if (k === 'KeyR') reload();
  if (k === 'KeyE') interact();
  if (k === 'KeyV') toggleCamera();
  if (k === 'KeyB') {
    disengage();
    game.open = !game.open;
    noise('helmet-visor');
    if (!game.open) msg('Забрало закрыто', .8);
    else game.remain = 0;
  }
  if (k === 'KeyC') game.ducked = !game.ducked;
  if (k === 'Space') takeOff();
  if (k === 'KeyH') live.pain = 0.00001;
  if (k === 'KeyM') toggleSound();
  if (k === 'KeyG') live.blink = 0;
  if (k === 'KeyY') {
    disengage();
    $('manual').hidden = true;
    live.face = { auto: 'talk', talk: 'frown', frown: 'still', still: 'auto', manual: 'auto' }[
      live.face
    ];
    $('expression').value = live.face;
    if (!game.open) noise('helmet-visor');
    game.open = true;
    msg({ auto: 'Авто', talk: 'Речь', frown: 'Хмурится', still: 'Покой' }[live.face]);
  }
});
document.addEventListener('keyup', (e) => {
  if (game.active && e.code === 'KeyZ') zoom(false, e.timeStamp);
  delete game.keys[e.code];
});
function refreshLanguage() {
  text('sounds', game.sound ? 'Включён' : 'Выключен');
  game.redraw = true;
}
$('language').addEventListener('change', refreshLanguage);
refreshLanguage();
$('go').onclick = start;
$('sounds').onclick = toggleSound;
$('full').onclick = full;
$('expression').onchange = () => {
  disengage();
  live.face = $('expression').value;
  if (!game.open) noise('helmet-visor');
  game.open = true;
  $('manual').hidden = live.face !== 'manual';
};
$('reset').onclick = () => {
  resetLevel();
  start();
};

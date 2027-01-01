import { board, doorSide, operate } from '../vehicles/ride.js';
import { resetLevel } from '../core/reset.js';
import { clamp } from '../core/math.js';
import { $, cv } from '../rendering/webgl.js';
import { beginInjection } from './treatment.js';
import { live } from './animation.js';
import { menuBack, atTitle, toggleSound } from '../ui/menu.js';
import { noise, stopEffects } from '../core/audio.js';
import { game } from '../core/state.js';
import { release, stopHold, trigger, toggleDraw, reload, decide } from '../weapons/rpk29.js';
import { msg } from '../ui/hud.js';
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
  if (!game.active || game.reconstruction || (!game.lock && !game.freeMouse)) return;
  const k = Number($('sens').value) * 0.00022 * (1 - 0.398 * aimFactor()) / game.magnification;
  const ride=game.truck.ride;
  if (ride) {
    if (ride.phase!=='drive') return;
    if(game.third && (game.keys.AltLeft || game.keys.AltRight)) game.orbit+=e.movementX*k;
    else ride.look=clamp(ride.look+e.movementX*k,-1.41,1.41);
    game.pitch=clamp(game.pitch-e.movementY*k,-.97,.55);
    return;
  }
  if (game.third && (game.keys.AltLeft || game.keys.AltRight)) game.orbit += e.movementX * k;
  else if (game.footing?.kind !== 'fall') game.yaw += e.movementX * k;
  game.pitch = clamp(game.pitch - e.movementY * k, -1.444, 1.415);
});
cv.addEventListener(
  'wheel',
  (e) => {
    if (game.active && !game.reconstruction && game.third) {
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
  if (game.truck.ride || game.reconstruction || game.injection != null || game.footing?.kind === 'fall') return;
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
  game.targetLock = null;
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
document.addEventListener('keydown', (e) => {
  if (game.first || atTitle() || e.defaultPrevented) return;
  let k = e.code;
  if (k === 'Escape' || k === 'KeyP') {
    if (!e.repeat) {
      if (game.active) pause();
      else if (!$('menu').hidden && (k === 'KeyP' || !menuBack())) start();
    }
    return;
  }
  if (!game.active || game.reconstruction || e.defaultPrevented) return;
  if (!e.metaKey) e.preventDefault();
  game.keys[k] = true;
  if (e.repeat) return;
  if (!game.audio) capture();
  if (game.footing?.kind === 'fall' &&
      ['KeyZ','Digit1','Numpad1','KeyR','KeyH','KeyE','Space','KeyC'].includes(k)) return;
  if (game.injection != null && ['KeyZ','Digit1','Numpad1','KeyR','KeyH','KeyE'].includes(k)) return;
  if (game.truck.ride && !['KeyM','KeyV','KeyB','KeyT'].includes(k)) {
    const note=operate(game,k,(name,level)=>noise('sg1/'+name,level));
    if(note)msg(note);
    return;
  }
  if (k === 'KeyZ') zoom(true, e.timeStamp);
  if (k === 'KeyT' && !game.open && live.visor === 0) {
    game.hybrid = !game.hybrid;
    game.targetLock = null;
    stopEffects('hud-switch');
    noise('hud-switch');
  }
  if (k === 'Digit1' || k === 'Numpad1') toggleDraw();
  if (k === 'KeyR') reload();
  if (k === 'KeyE') {
    const side=doorSide(game);
    if(!side)interact();
    else {
      const note=board(game,side);
      if(note)msg(note);
      else disengage();
    }
  }
  if (k === 'KeyV' && (!game.truck.ride || game.truck.ride.phase==='drive')) toggleCamera();
  if (k === 'KeyB') {
    disengage();
    game.open = !game.open;
    noise('helmet-visor');
    if (!game.open) msg('Забрало закрыто', .8);
    else game.remain = 0;
  }
  if (k === 'KeyC') game.ducked = !game.ducked;
  if (k === 'Space') takeOff();
  if (k === 'KeyH') {
    if (game.treatment) msg('Дождись восстановления выносливости');
    else if (game.cmd || !['Hip','Carry','Aimed','Aim','Lower','Auto','Single'].includes(game.mode))
      msg('Руки заняты');
    else if (beginInjection(game)) {
      release();
      game.aimOn = false;
      disengage();
      game.remain = 0;
    } else msg('Здоровье в норме');
  }
  if (k === 'KeyJ') live.pain = 0.00001;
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
  if (game.active && !game.reconstruction && e.code === 'KeyZ') zoom(false, e.timeStamp);
  if (e.code === 'KeyE') game.repairTime = null;
  delete game.keys[e.code];
});
$('go').onclick = start;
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

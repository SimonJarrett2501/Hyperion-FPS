import { vadd } from './math.js';
import { $, cv } from '../rendering/webgl.js';
import { noise, soundOn } from './audio.js';
import { game } from './state.js';
import { release, advance } from '../weapons/rpk29.js';
import { ui } from '../ui/hud.js';
import { renderFrame } from '../rendering/scene.js';
import { verticalTick, move } from '../physics/movement.js';
import { doorTick } from '../levels/doors.js';

function tick(dt) {
  let aim = game.rightOn || ['Aim', 'Aimed', 'Single', 'Lower'].includes(game.mode),
    sprint = (game.keys.ShiftLeft || game.keys.ShiftRight) && !aim,
    low = game.ducked || game.keys.ControlLeft || game.keys.ControlRight;
  let xx = +!!game.keys.KeyD - +!!game.keys.KeyA,
    zz = +!!game.keys.KeyW - +!!game.keys.KeyS,
    l = Math.hypot(xx, zz);
  let top = low ? 1.43 : sprint ? 6.25 : aim ? 2.06 : 2.94;
  let k = top / Math.max(1, l);
  let vx = k * (xx * Math.cos(game.yaw) + zz * Math.sin(game.yaw)),
    vz = k * (xx * Math.sin(game.yaw) - zz * Math.cos(game.yaw));
  let delta = Math.hypot(vx - game.player.vx, vz - game.player.vz),
    f = Math.min(1, ((l ? 19 : 15) * dt) / (delta || 0.001));
  game.player.vx += f * (vx - game.player.vx);
  game.player.vz += f * (vz - game.player.vz);
  let speed = Math.hypot(game.player.vx, game.player.vz);
  if (aim && speed > top) {
    game.player.vx *= top / speed;
    game.player.vz *= top / speed;
    speed = top;
  }
  game.moving = speed > 0.23;
  game.locomotion = low ? 'duck' : game.moving ? (sprint ? 'run' : 'walk') : 'stand';
  let N = Math.ceil((dt * speed) / 0.04) || 1;
  for (let i = 0; i < N; i++) move((game.player.vx * dt) / N, (game.player.vz * dt) / N);
  verticalTick(dt);
  if (game.moving && !game.airborne) {
    game.stepTime += dt;
    if (game.stepTime > (low ? 0.62 : sprint ? 0.323 : 0.5)) {
      noise(game.player.x < -5.5 && game.player.z < 20.45 ? 'deck' : 'step');
      game.stepTime = 0;
    }
  }
  if (game.keys.ArrowLeft) game.yaw -= dt * 1.72;
  if (game.keys.ArrowRight) game.yaw += dt * 1.72;
  if (game.keys.ArrowUp) game.pitch = Math.min(1.39, game.pitch + dt * 1.18);
  if (game.keys.ArrowDown) game.pitch = Math.max(-1.39, game.pitch - dt * 1.18);
  doorTick(dt);
  game.flashTimer = Math.max(0, game.flashTimer - dt * 20);
  game.kick *= Math.exp(-dt * 21);
  advance(dt);
  game.remain -= dt;
  for (let s of game.sparks) {
    s.life -= dt;
    s.p = vadd(s.p, s.v, dt);
    s.v[1] -= 3.71 * dt;
  }
  game.sparks = game.sparks.filter((s) => s.life > 0);
}
function loop(t) {
  let dt = Math.max(0, Math.min(0.16, (t - game.last) * 0.001));
  game.last = t;
  if (game.active) {
    while (dt > 0.0167) {
      tick(0.0167);
      dt -= 0.0167;
    }
    if (dt > 0) tick(dt);
  }
  let scale = Math.min(
    devicePixelRatio || 1,
    1.65,
    Math.sqrt(2540000 / (innerWidth * innerHeight)),
  );
  let W = Math.round(innerWidth * scale) || 1,
    H = Math.round(innerHeight * scale) || 1;
  if (cv.width !== W || cv.height !== H) {
    cv.width = W;
    cv.height = H;
  }
  if (game.active || game.redraw) {
    renderFrame(W, H);
    ui();
    game.redraw = false;
  }
  requestAnimationFrame(loop);
}
function start() {
  if (!game.model) return;
  game.first = false;
  game.active = true;
  game.paused = false;
  game.redraw = true;
  game.freeMouse = false;
  $('menu').hidden = true;
  $('start').hidden = true;
  cv.focus();
  soundOn();
  try {
    if (cv.requestPointerLock)
      cv.requestPointerLock()?.catch(() => {
        game.freeMouse = true;
      });
    else game.freeMouse = true;
  } catch {
    game.freeMouse = true;
  }
}
function pause() {
  if (game.first) return;
  game.active = false;
  game.paused = true;
  game.redraw = true;
  game.keys = {};
  release();
  $('menu').hidden = false;
  if (game.audio) game.audio.suspend();
  if (document.pointerLockElement) document.exitPointerLock();
}

export { loop, start, pause };

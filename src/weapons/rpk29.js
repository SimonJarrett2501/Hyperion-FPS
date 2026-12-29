import { impact } from '../combat/ballistics.js';
import { rpkHit } from '../combat/battle.js';
import { mul, vadd, norm, cross } from '../core/math.js';
import { clipPose, live, poseAt, moveTick } from '../player/animation.js';
import { events, noise, cue } from '../core/audio.js';
import { game } from '../core/state.js';
import { map } from '../levels/sg1.js';
import { EYE, hop, basisCam, actorTransform, ray } from '../physics/movement.js';

const lengths = {
  Draw: 1.8,
  Stow: 1.8,
  Single: 0.1,
  Auto: 0.1,
  Aim: 0.55,
  Lower: 0.55,
  Reload: 3.2,
};
const nextState = {
  Draw: 'Hip',
  Stow: 'Carry',
  Aim: 'Aimed',
  Lower: 'Hip',
  Single: 'Aimed',
  Auto: 'Hip',
  Reload: 'Hip',
};
const wantAim = () => game.aimOn || game.rightOn;
function play(k) {
  game.mode = k;
  game.clock = 0;
}
function release() {
  game.request = false;
  game.down = false;
  game.rightOn = false;
}
function stopHold() {
  game.down = false;
}
function trigger() {
  if (!game.model || game.paused || game.cmd || game.down || ['Stow', 'Reload'].includes(game.mode))
    return;
  if (!game.ammo) {
    noise('tap');
    return;
  }
  game.down = game.request = true;
  if (game.mode === 'Carry') release();
}
function toggleDraw() {
  if (game.paused || game.cmd || ['Stow', 'Draw', 'Reload'].includes(game.mode)) return;
  release();
  game.aimOn = false;
  if (game.mode === 'Carry') play('Draw');
  else game.cmd = 'Stow';
}
function reload() {
  if (game.paused || game.cmd || ['Carry', 'Stow', 'Reload', 'Draw'].includes(game.mode)) return;
  game.cmd = 'Reload';
  game.aimOn = false;
  stopHold();
  game.request = false;
}
function decide() {
  if (game.mode === 'Hip' && game.cmd) {
    play(game.cmd);
    game.cmd = '';
    return;
  }
  if (game.mode === 'Aimed' && (!wantAim() || game.cmd)) {
    if (game.cmd) {
      stopHold();
      game.request = false;
    }
    play('Lower');
    return;
  }
  if (game.mode === 'Hip' && wantAim()) {
    play('Aim');
    return;
  }
  if (
    ((game.mode === 'Hip' && (game.request || game.down)) ||
      (game.mode === 'Aimed' && game.request)) &&
    game.ammo > 0
  ) {
    live.clench = 1;
    game.ammo--;
    game.shotCount++;
    game.request = false;
    play(game.mode === 'Hip' ? 'Auto' : 'Single');
    noise('rpk-shot');
    shoot();
    if (game.ammo === 0) game.down = false;
  }
}
function advance(dt) {
  moveTick(dt);
  for (let j = 0; j < 10; j++) {
    decide();
    let dur = lengths[game.mode];
    if (!dur) {
      game.clock = 0;
      return;
    }
    let start = game.clock,
      end = game.clock + dt;
    game.clock = Math.min(end, dur);
    if (game.mode === 'Reload' && start < 0.78 && game.clock >= 0.78) {
      const origin = poseAt(game.model, 'Reload', 0.7799).center('Magazine');
      const reference = clipPose(game.model, 'RPK_Reload', 0.78)[game.model.ix.Spent].translation;
      game.castOff = actorTransform();
      live.release = Array.from(origin, (v, i) => v - reference[i]);
    }
    cue(events[game.mode], start, game.clock);
    if (game.mode === 'Reload' && game.clock >= 2.668 && start < 2.668) game.ammo = 45;
    if (end + 1e-9 < dur) break;
    if (game.mode === 'Reload') {
      let m = poseAt(game.model, 'Reload', 3.2).world[game.model.ix.Spent].slice();
      m[12] += (game.drops.length % 5) * 0.083;
      m[14] -= (game.drops.length % 3) * 0.065;
      game.drops.push(mul(game.castOff, m));
      if (game.drops.length > 8) game.drops.shift();
    }
    dt = Math.max(0, end - dur);
    play(nextState[game.mode]);
  }
}
function shoot() {
  let e = [game.player.x, EYE - 0.318 * live.crouch + hop(), game.player.z],
    spread = game.mode === 'Single' ? 0 : 0.017 + live.move * 0.023;
  let v = basisCam(
      game.yaw + (Math.random() - 0.5) * spread,
      game.pitch + (Math.random() - 0.5) * spread,
    )[1],
    hit = ray(e, v);
  game.flashTimer = 1;
  game.kick = Math.min(1.45, game.kick + 0.9);
  if (rpkHit(game, e, v, hit.t)) return;
  if (hit.t < 60) impact(noise, hit.metal, hit.point);
  if (hit.t > 40) return;
  let c = vadd(hit.point, hit.n, 0.018),
    x = norm(cross(hit.n, Math.abs(hit.n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])),
    y = cross(hit.n, x);
  if (!hit.obj?.side && !map.solids.slice(-map.cars.length).includes(hit.obj)) {
    game.marks.push([c, x.map((a) => a * 0.052), y.map((a) => a * 0.052)]);
    if (game.marks.length > 80) game.marks.shift();
  }
  for (let i = 0; i < 7; i++) {
    const rv = () => Math.random() * 2.4 - 1.2;
    game.sparks.push({
      p: c,
      v: vadd([rv(), rv(), rv()], hit.n, 1.58),
      life: 0.09 + Math.random() * 0.16,
    });
  }
}

export { wantAim, play, release, stopHold, trigger, toggleDraw, reload, decide, advance };

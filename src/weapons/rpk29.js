import { aimDurationScale, automaticRecoil } from '../player/wounds.js';
import { footingPose } from '../player/footing.js';
import { impact } from '../combat/ballistics.js';
import { rpkHit } from '../combat/battle.js';
import { canTrack, clearHead } from '../player/targeting.js';
import { sightView } from '../player/optics.js';
import { diff, norm, mul, vadd } from '../core/math.js';
import { clipPose, live, poseAt, moveTick } from '../player/animation.js';
import { events, noise, cue } from '../core/audio.js';
import { game } from '../core/state.js';
import { stamp } from '../physics/decals.js';
import { EYE, hop, basisCam, actorTransform } from '../physics/movement.js';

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
  if (game.footing?.kind === 'fall') return;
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
    // Scale clip time so the arms, FOV, sensitivity and cues stay in sync.
    const durationScale = game.mode === 'Aim' ? aimDurationScale(game) : 1;
    const start = game.clock, end = start + dt / durationScale;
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
    dt = Math.max(0, end - dur) * durationScale;
    play(nextState[game.mode]);
  }
}
function shoot() {
  const stumble = game.footing && footingPose(game.footing);
  const pitch = game.pitch + (game.third ? 0 : stumble?.pitch || 0);
  const target = game.targetLock?.target;
  const eye = target && canTrack(game,live.visor) && sightView(game,live,EYE,stumble).eye;
  const guided = eye && clearHead(game,eye,target);
  const e = guided ? eye : [game.player.x, EYE - 0.318 * live.crouch + hop() - (stumble?.drop || 0), game.player.z];
  const spread = game.mode === 'Single' ? 0 : 0.017 + live.move * 0.023;
  const v = guided ? norm(diff(target.points.skull,e)) : basisCam(
      game.yaw + (Math.random() - 0.5) * spread,
      Math.max(-1.49, Math.min(1.49, pitch)) + (Math.random() - 0.5) * spread,
    )[1],
    hit = game.shotRay(e, v);
  game.flashTimer = 1;
  // Resolve this round before the muzzle rises. Half the additional kick
  // persists into later shots, the other half springs back with the camera.
  const extra = game.mode === 'Auto' ? automaticRecoil(game) - 1 : 0;
  const climb = guided ? 0 : .5 * extra;
  const pulse = 1 + extra - climb;
  game.kick = Math.min(1.45 * pulse, game.kick + .9 * pulse);
  if (climb) game.pitch = Math.min(1.415, game.pitch + .9 * .016 * climb);
  if (rpkHit(game, e, v, hit.t)) return;
  if (hit.t < 60) impact(noise, hit.metal, hit.point);
  stamp(game.marks, hit);
  if (hit.t > 40) return;
  const c = hit.point;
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

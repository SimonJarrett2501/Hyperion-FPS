import { aimDurationScale, automaticRecoil } from '../player/wounds.js';
import { gunfire, speak } from '../player/dialogue.js';
import { footingPose } from '../player/footing.js';
import { launch } from '../combat/ballistics.js';
import { firstDeltaHit } from '../combat/damage.js';
import { combatants } from '../combat/roster.js';
import { canTrack, clearHead } from '../player/targeting.js';
import { sightView, weaponView, worldMuzzle } from '../player/optics.js';
import { discard, detach } from './magazines.js';
import { diff, norm, trans, vadd } from '../core/math.js';
import { spentTrack, live, poseAt, moveTick } from '../player/animation.js';
import { events, noise, cue } from '../core/audio.js';
import { game } from '../core/state.js';
import { EYE, basisCam, actorTransform } from '../physics/movement.js';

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
    if (game.mode !== 'Carry' && game.mode !== 'Draw') speak(game, 'noammo');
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
function decide(delay=0) {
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
    gunfire(game, false);
    shoot(delay);
    if (game.ammo === 0) game.down = false;
  }
}
function advance(dt) {
  moveTick(dt);
  const tickLength=dt;
  for (let j = 0; j < 10; j++) {
    decide(tickLength-dt);
    let dur = lengths[game.mode];
    if (!dur) {
      game.clock = 0;
      return;
    }
    // Scale clip time so the arms, FOV, sensitivity and cues stay in sync.
    const durationScale = game.mode === 'Aim' ? aimDurationScale(game) : 1;
    const start = game.clock, end = start + dt / durationScale;
    game.clock = Math.min(end, dur);
    if (game.mode === 'Reload' && start < detach && game.clock >= detach) {
      const origin = poseAt(game.model, 'Reload', detach-.0001).center('Magazine');
      const drop = discard(actorTransform(), origin, spentTrack(game.model),
        game.airborne ? game.vertical : 0, game.shotRay);
      game.drops.push(drop);
      if (game.drops.length > 8) game.drops.shift();
    }
    cue(events[game.mode], start, game.clock);
    if (game.mode === 'Reload' && game.clock >= 2.668 && start < 2.668) game.ammo = 45;
    if (end + 1e-9 < dur) break;
    dt = Math.max(0, end - dur) * durationScale;
    play(nextState[game.mode]);
  }
}
function shoot(delay) {
  const motion=game.footing && footingPose(game.footing);
  const view=sightView(game,live,EYE,motion);
  const pitch=Math.max(-1.49,Math.min(1.49,game.pitch+view.pitchOffset));
  const [right,forward]=basisCam(game.yaw,pitch);
  const av=poseAt(game.model,game.mode,game.clock);
  const tip=Array.from(av.center('Muzzle'));
  let muzzle=game.third ? trans(actorTransform(),tip) :
    worldMuzzle(tip,weaponView(game,live,av,view,motion,+(game.mode==='Single')),view,right,forward);
  const target=game.targetLock?.target;
  const guided=target && canTrack(game,live.visor) && clearHead(game,view.eye,target);
  const spread=game.mode==='Single' ? 0 : .017+live.move*.023;
  let dir=guided ? norm(diff(target.points.skull,muzzle)) : basisCam(
    game.yaw+(Math.random()-.5)*spread,pitch+(Math.random()-.5)*spread)[1];

  // A near wall or soldier can intersect the first-person weapon layer.
  // Keep the tip on this side of that obstruction, never beyond it.
  const reach=diff(muzzle,view.eye), length=Math.hypot(...reach), axis=norm(reach);
  const wall=game.shotRay(view.eye,axis,length);
  const close=firstDeltaHit(combatants(game),view.eye,axis,wall.t).hit;
  const stop=close?.t ?? wall.t;
  if(stop<length) {
    muzzle=vadd(view.eye,axis,Math.max(0,stop-.002));
    dir=axis;
  }
  launch(game,muzzle,dir,null,delay);
  game.flashTimer = 1;
  // Launch before the muzzle rises. Half the additional kick
  // persists into later shots, the other half springs back with the camera.
  const extra = game.mode === 'Auto' ? automaticRecoil(game) - 1 : 0;
  const climb = guided ? 0 : .5 * extra;
  const pulse = 1 + extra - climb;
  game.kick = Math.min(1.45 * pulse, game.kick + .9 * pulse);
  if (climb) game.pitch = Math.min(1.415, game.pitch + .9 * .016 * climb);
}

export { wantAim, play, release, stopHold, trigger, toggleDraw, reload, decide, advance };

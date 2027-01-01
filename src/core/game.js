import { afterReconstruction, dialogueTick, silenceOnDeath } from '../player/dialogue.js';
import { vehicleTick, leaveTruck } from '../vehicles/ride.js';
import { advanceFall, beginFall, sampleJoints } from '../player/ragdoll.js';
import { fallSeconds, forwardFall, spendStamina, advanceFooting, footingPose, wallReaction } from '../player/footing.js';
import { lifeSupportTick, treatmentTick, symptomTick } from '../player/treatment.js';
import { station, rampHeight } from '../levels/layout.js';
import { advance as advanceStation, target as stationTarget } from '../station/motion.js';
import { plantFloor } from '../physics/plant.js';
import { battleTick } from '../combat/battle.js';
import { stampSuit } from '../physics/suit.js';
import { playerZones } from '../combat/damage.js';
import { canTrack, trackHead } from '../player/targeting.js';
import { sightView, setZoom, sampleZoom, resetZoom } from '../player/optics.js';
import { reconstruction, dissolve, finish, transit, deployEnd, build } from './reconstruction.js';
import { resetLevel, returnToStation } from './reset.js';
import { survivalLimit, survivalTick } from '../levels/atmosphere.js';
import { map } from '../levels/sg1.js';
import { advanceDeath, sampleBody, startDeath } from '../player/death.js';
import { vadd } from './math.js';
import { $, cv } from '../rendering/webgl.js';
import { stasis } from './stasis.js';
import { showMenu } from '../ui/menu.js';
import { contact, menuSound, worldSpeed, soundOn, stopEffects, noise, voice, syncSpeech } from './audio.js';
import { game } from './state.js';
import { advanceDrop } from '../weapons/magazines.js';
import { release, advance } from '../weapons/rpk29.js';
import { ui } from '../ui/hud.js';
import { renderFrame } from '../rendering/scene.js';
import { approachingFall, collapseSite, slideRoom, rememberLid, verticalTick, move, EYE, actorTransform, ray } from '../physics/movement.js';
import { doorTick } from '../levels/doors.js';
import { steer, speeds } from '../physics/kinematics.js';
import { live, poseAt, moveTick } from '../player/animation.js';

const stationSound = [station.x, 1.4, station.z];

function beginTransfer() {
  returnToStation();
  // The station wakes off camera during transit. Only the tunnel is audible here.
  game.stationGoal = 1;
  stopEffects('new-u-pack');
  stopEffects('new-u-start');
  noise('new-u-tunnel');
}

// Keep the solver in the original suit frame. Sample nearby solid walls
// once, so repeated contact projections never raycast the level per joint.
function deathArena(yaw, floor) {
  const {x,z} = game.player;
  const origin = [x,floor+.4,z];
  const walls = Array.from({length:96},(_,i)=>{
    const a = yaw + i*Math.PI/48;
    return ray(origin,[Math.sin(a),0,-Math.cos(a)]).t;
  });
  const altitude = game.altitude;
  // A landing can be on a pipe, lower walkway or a sloping brace. Cache
  // actual surface heights in the vicinity of the impact, in 8 cm cells.
  const supports=new Map();
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    surface(u,w,feet) {
      const wz = z-s*u-c*w;
      if (wz>=219) {
        const wx=x-c*u+s*w;
        const key=Math.round(wx*12.5)+4096*Math.round(wz*12.5);
        if(!supports.has(key)) {
          const hit=game.plantRay([wx,floor+.24,wz],[0,-1,0],70);
          supports.set(key,(hit.point?.[1] ?? plantFloor(wx,wz,floor,.24))-altitude);
        }
        return supports.get(key);
      }
      if (wz>88) return plantFloor(x-c*u+s*w,wz,feet+altitude,.15)-altitude;
      if (wz>=58) return game.arena.surface(x-c*u+s*w,wz,feet+altitude)-altitude;
      if (wz>26.9 && z>26.9) return rampHeight(wz)-altitude;
      return floor-altitude;
    },
    contact(pt,r) {
      const i = Math.round(-Math.atan2(pt.x,pt.z)*48/Math.PI);
      const limit = Math.max(.02,walls[(i+96)%96]-r);
      const d = Math.hypot(pt.x,pt.z);
      if (d>limit) { pt.x*=limit/d; pt.z*=limit/d; }
    },
  };
}

function die(cause, shot, impact = 0) {
  silenceOnDeath(game);
  const r = reconstruction(cause,impact);
  if (r.time < 0) {
    // Capture the live pose before releasing the weapon or cancelling a fall.
    const av = shot?.avatar ?? poseAt(game.model, game.mode, game.clock);
    const motion = game.footing && footingPose(game.footing);
    r.startTurn = motion?.turn ?? 0;
    const yaw = game.yaw + r.startTurn;
    r.site = collapseSite();
    r.arena = deathArena(yaw,r.site.y);
    const previous = game.lastBody;
    const dt = previous && game.time - previous.time;
    const sample = impact ? game.flightSample : dt > 0 ? {pose:previous.pose,dt} : null;
    r.rag = startDeath(game,av,shot,yaw,sample,impact);
  }
  leaveTruck(game);
  game.lastBody = null;
  game.keys = {};
  game.repairTime = null;
  game.receipt = null;
  game.footing = null;
  game.targetLock = null;
  game.treatment = game.injection = null;
  stopEffects('heal');
  for (const key of ['stumble', 'fall', 'gets-up']) stopEffects(key);
  game.flashTimer = 0;
  release();
  stopEffects('zoom-in');
  stopEffects('zoom-out');
  game.reconstruction = r;
  if (r.time===0) beginTransfer();
  else if (impact) noise('fall');
}

function reconstructTick(dt) {
  const r = game.reconstruction;
  const before = r.time;
  r.time += dt;
  if (before < -dissolve) {
    advanceDeath(r.rag,game.model,r.arena,Math.min(dt,-dissolve-before));
  }
  if (before < 0 && r.time >= 0) beginTransfer();
  if (r.time >= 0) {
    live.life += dt;
    if (before < transit && r.time >= transit) noise('new-u-wings', 1, stationSound);
    if (before < deployEnd && r.time >= deployEnd) noise('new-u-build', 1, stationSound);
    const deploy = r.time >= transit && r.time < deployEnd + build;
    game.stationTime = advanceStation(game.stationTime, stationTarget(0, deploy), dt);
  }
  if (r.time >= finish) {
    game.receipt = { cause: r.cause, remaining: 8 };
    game.reconstruction = null;
    menuSound('menu-appears');
    afterReconstruction(game, r.cause);
  }
}

const suitTargets = () => poseAt(game.model,game.mode,game.clock,null,true);

function loseBalance(kind, wall = false, impact = 0) {
  if (!kind || game.footing?.kind === 'fall') return;
  const fall = kind === 'fall';
  if (!fall && game.footing) return;
  const front = fall && forwardFall(game, wall);
  const turn = fall ? collapseSite(front).turn : 0;
  const rag = fall ? beginFall(suitTargets(), {
    previous:wall ? null : game.flightSample, impact, player:game.player, yaw:game.yaw,
    front, wall, clearance:wall ? 0 : slideRoom(front,turn),
  }) : null;
  game.footing = {kind, time:0, wall, front, turn, rag, side:live.phase < .5 ? 1 : -1};
  spendStamina(game, kind);
  if (fall) stopEffects('stumble');
  else noise('stumble');
  game.remain = 0;
  if (fall || wall) game.player.vx = game.player.vz = 0;
  else {
    game.player.vx *= .38;
    game.player.vz *= .38;
  }
  if (!fall) return;
  game.recovery = game.impact = 0;
  release();
  game.aimOn = false;
  game.cmd = '';
  game.injection = null;
  resetZoom(game);
  stopEffects('zoom-in');
  stopEffects('zoom-out');
}
function keyedSound(name,level) { noise(name==='stow' ? 'rifle-putting-back':'sg1/'+name,level); }
function tick(dt) {
  game.time += dt;
  if (game.receipt && (game.receipt.remaining -= dt) <= 0) game.receipt = null;
  if (game.reconstruction) {
    reconstructTick(dt);
    doorTick(dt);
    worldTick(dt);
    return;
  }
  lifeSupportTick(game, dt);
  treatmentTick(game, dt, noise);
  symptomTick(game, dt);
  if (game.truck.ride) {
    vehicleTick(game,dt,keyedSound);
    advanceFooting(game,dt,noise);
    moveTick(dt);
    doorTick(dt);
    game.remain-=dt;
    const cause=survivalTick(game.air,game.player.x,game.player.z,game.altitude,game.open,dt,game.vitals);
    if(cause)return die(cause);
    const fatal=worldTick(dt);
    if(!game.vitals.health)return die('shot',fatal);
    dialogueTick(game,false);
    return;
  }
  const aim = game.rightOn || ['Aim', 'Aimed', 'Single', 'Lower'].includes(game.mode);
  const low = game.ducked || game.keys.ControlLeft || game.keys.ControlRight;
  advanceFooting(game, dt, noise);
  const f = game.footing;
  const down = f?.kind === 'fall';
  const p = game.player;
  if (f?.rag) {
    const [dx,dz] = advanceFall(f.rag,f.time,suitTargets());
    const steps = Math.ceil(Math.hypot(dx,dz)/.04);
    for (let i=0;i<steps;i++) move(dx/steps,dz/steps);
    if (f.time >= fallSeconds) f.rag = null;
  }
  if (!down) {
    steer(game, dt, aim, low, map.cars);
    rememberLid();
    const N = Math.ceil((dt * Math.hypot(p.vx, p.vz)) / 0.04) || 1;
    for (let i = 0; i < N; i++) {
      // Collision resolution removes the normal velocity. Classify the
      // incoming velocity, not the speed left after the push.
      const vx = p.vx, vz = p.vz;
      const approach = move(vx * dt / N, vz * dt / N);
      if (!approach) continue;
      const reaction = wallReaction(game, approach, low || live.crouch > .35, aim, Math.hypot(vx,vz));
      if (reaction) {
        loseBalance(reaction, true);
        break;
      }
    }
  }
  const landing = verticalTick(dt);
  if (landing && !game.vitals.health) return die('fall',null,landing.impact);
  if (landing) loseBalance(landing.kind,false,landing.impact);
  const distance = Math.hypot(p.x - station.x, p.z - station.z, game.altitude);
  const goal = stationTarget(distance, false);
  if (goal !== game.stationGoal) {
    game.stationGoal = goal;
    stopEffects(goal ? 'new-u-pack' : 'new-u-start');
    noise(goal ? 'new-u-start' : 'new-u-pack', 1, stationSound);
  }
  game.stationTime = advanceStation(game.stationTime, goal, dt);
  const speed = Math.hypot(p.vx, p.vz);
  game.moving = speed > 0.23;
  game.locomotion = low
    ? 'duck'
    : !game.moving
      ? 'stand'
      : speed > speeds.walk && !aim
        ? 'run'
        : 'walk';
  if (!down && game.keys.ArrowLeft) game.yaw -= dt * 1.72;
  if (!down && game.keys.ArrowRight) game.yaw += dt * 1.72;
  if (game.keys.ArrowUp) game.pitch = Math.min(1.39, game.pitch + dt * 1.18);
  if (game.keys.ArrowDown) game.pitch = Math.max(-1.39, game.pitch - dt * 1.18);
  doorTick(dt);
  const death = survivalTick(game.air, p.x, p.z, game.altitude, game.open, dt, game.vitals);
  if (death) return die(death);
  game.flashTimer = Math.max(0, game.flashTimer - dt * 20);
  game.kick *= Math.exp(-dt * 21);
  const phase = live.phase;
  // Sample before the last airborne gait update so the incoming limb
  // velocities can be recovered even when the next tick lands.
  const falling = approachingFall();
  game.flightSample = falling && dt>0
    ? {pose:sampleJoints(suitTargets()),dt} : null;
  advance(dt);
  const fatalShot = worldTick(dt);
  if (!game.vitals.health) return die('shot',fatalShot);
  dialogueTick(game, falling);
  // Consecutive ticks can differ in length at a render frame boundary.
  game.lastBody = dt > 0 && (game.deployment.phase === 'attack' || game.officeAlert || game.air.exposure > survivalLimit - 1)
    ? {pose:sampleBody(game.footing?.rag ? poseAt(game.model,game.mode,game.clock) : suitTargets()),time:game.time}
    : null;
  const planted = game.moving && !game.airborne && !live.air &&
    Math.floor(phase * 2) !== Math.floor(live.phase * 2);
  if (planted) contact();
  game.remain -= dt;
}

// Keep doors, the squad, ragdolls and impacts on the simulation clock.
// While the player is absent the squad has no target to fire at.
function worldTick(dt) {
  for (const drop of game.drops) advanceDrop(drop,dt,game.shotRay,noise);
  let zones, avatar, body, fatalShot;
  battleTick(game, dt, {
    eyeY: game.altitude + EYE - .318 * live.crouch - (game.footing ? footingPose(game.footing).drop : 0),
    visorOpen: live.visor > .5,
    ray, sound: noise, voice,
    hurt: (hit, dir) => {
      live.pain = .00001;
      if (!game.vitals.health) fatalShot = { ...hit, dir, avatar };
    },
    player: () => {
      if (!zones) {
        avatar = poseAt(game.model,game.mode,game.clock);
        body = actorTransform();
        zones = playerZones(avatar,body);
      }
      return zones;
    },
    suitHit: (o,d,limit) => stampSuit(game.vitals,game.model.suit,avatar.pose,body,o,d,limit),
  });
  for (let s of game.sparks) {
    s.life -= dt;
    s.p = vadd(s.p, s.v, dt);
    s.v[1] -= 3.71 * dt;
  }
  game.sparks = game.sparks.filter((s) => s.life > 0);
  return fatalShot;
}
let phase = 0;
function loop(t) {
  const elapsed = Math.max(0, (t - game.last) * .001);
  game.last = t;
  const transitioning = game.paused ? phase < 1 || $('menu').hidden : phase > 0;
  let dt = elapsed;
  if (transitioning) {
    const step = stasis(phase, game.paused, elapsed);
    phase = step.phase;
    game.speed = step.speed;
    dt = step.seconds;
    game.redraw = true;
    cv.style.filter = phase ? `blur(${1 - game.speed}vh)` : '';
    $('visor').style.opacity = $('helios').style.opacity = game.speed;
    if (game.paused && phase >= .42 && $('menu').hidden) showMenu();
  }
  // Lens motion uses input timestamps. Exclude frozen wall time from its clock.
  if (transitioning || game.paused) {
    game.zoomStart += (elapsed - (transitioning ? dt : 0)) * 1000;
  }
  if (game.active || transitioning) {
    dt = Math.min(.16, dt);
    const frameTime = dt;
    // Keep one final, clipped sample for shots shorter than a display
    // frame. Multiple catch-up ticks update the same round in place.
    if(dt>0) game.tracers=game.bullets.slice();
    game.magnification = sampleZoom(game, t);
    while (dt > 0.0167) {
      tick(0.0167);
      dt -= 0.0167;
    }
    if (dt > 0) tick(dt);
    if (game.truck.ride || game.player.z < 26.5 || !canTrack(game,live.visor)) game.targetLock = null;
    else if (game.active && frameTime > 0) {
      const motion = game.footing && footingPose(game.footing);
      trackHead(game,sightView(game,live,EYE,motion),innerHeight,frameTime,noise);
    }
    game.mix?.update(game, map, game.altitude + EYE - 0.318 * live.crouch, ray);
    syncSpeech();
    if (transitioning) worldSpeed(game.speed);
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
function start(automatic = false) {
  if (!game.model) return;
  if (game.paused) menuSound('time-resume');
  game.first = false;
  game.active = true;
  game.paused = false;
  game.redraw = true;
  game.last = performance.now();
  game.freeMouse = !game.lock;
  $('menu').hidden = true;
  cv.focus();
  if (automatic !== true) capture();
}
function capture() {
  soundOn();
  if (game.lock) return;
  game.freeMouse = false;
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
  if (game.first || game.paused) return;
  game.last = performance.now();
  menuSound('time-freeze');
  game.active = false;
  game.paused = true;
  game.redraw = true;
  game.keys = {};
  game.repairTime = null;
  stopEffects('zoom-in');
  stopEffects('zoom-out');
  setZoom(game, false, game.last);
  release();
  if (document.hidden) game.audio?.suspend();
  if (document.pointerLockElement) document.exitPointerLock();
}

// Reuse the loaded scene and the one existing frame loop for subsequent games.
export function restart() {
  phase = 0;
  game.first = game.redraw = true;
  game.active = game.paused = false;
  game.time = 0;
  game.speed = 1;
  cv.style.filter = '';
  $('helios').style.opacity = '1';
  $('visor').style.opacity = '0';
  resetLevel();
  game.mix?.update(game, map, EYE, ray);
  worldSpeed(1);
}

export { loop, start, pause, capture };

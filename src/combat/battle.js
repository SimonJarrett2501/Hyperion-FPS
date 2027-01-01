import { advanceRounds, flyby, impact, launch, shotSpread } from './ballistics.js';
import { clamp, diff, mixv, norm, vadd } from '../core/math.js';
import { plantFloor } from '../physics/plant.js';
import { gallery, bay, lookoutHalfWidth } from '../levels/plant.js';
import { combatants } from './roster.js';
import { warehouse, ground, onApproach } from './arena.js';
import { advanceReaction, hitMotion } from './hitReaction.js';
import { animate } from './rig.js';
import { repel } from '../vehicles/drive.js';
import { collapse, simulate } from './ragdoll.js';
import { defaultLayer, category, trace, deltaZones, firstDeltaHit, takeHit, freshVitals } from './damage.js';
import { newVoices, updateVoices } from './voices.js';
import { gunfire } from '../player/dialogue.js';
import { balance } from './balance.js';

const rand = (a, b) => a + (b - a) * Math.random();
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const bearing = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export function initBattle(g, cargo) {
  g.arena = warehouse(cargo);
  restartBattle(g);
}
export function restartBattle(g) {
  g.vitals = freshVitals();
  g.bullets = [];
  g.tracers = [];
  g.deployment = {phase:'idle',slide:1,posts:[]};
  g.enemies = [[-14,62],[14,62],[-18,70],[10,70],[-12,79],[12,79]].map(([x,z],i)=>{
    const e=soldier(i,x,ground,z);
    const path=g.arena.wander(e);
    run(e,path.length ? path : g.arena.route(e,{x:0,z:70}),'run');
    return e;
  });
  g.guards = [];
  for (const upper of [false,true]) {
    const posts=upper ? [-4,-.6,3.2,7.5] : [-4.2,-1.6,1.6,5.6];
    for(const x of posts) {
      const e=soldier(balance.count+g.guards.length,x,ground+(upper?gallery:0),upper?92.24:94.8);
      Object.assign(e,{office:true,upper,yaw:0});
      run(e,officeRoute(e),'run');
      animate(e);
      g.guards.push(e);
    }
  }
  g.voices = newVoices(balance.count,g.guards.length);
}
function soldier(i,x,y,z) {
  const e = {
    id: i,
    notice: 0,
    forward: 1,
    lateral: 0,
    x,y,z,
    yaw: Math.PI,
    pitch: 0,
    phase: 0,
    pose: new Float32Array(64 * 16),
    hp: balance.health * balance.deltaFraction,
    vx: 0,
    vz: 0,
    stride: 0,
    duck: 0,
    rollProgress: 0,
    reaction: null,
    recoil: 0,
    flash: 0,
    mode: 'run',
    burst: 0,
    reload: balance.reaction,
    seen: 0,
    rollDelay: 0,
    path: [],
    scan: 0,
    visible: false,
    wait: 0,
  };
  animate(e);
  return e;
}
function run(e, path, mode) {
  e.path = path;
  e.mode = mode;
  e.wait = 0;
  e.travel = 0;
}
// Do not acquire a target through a wall, from a map-zone trigger or behind the
// patrol. A short exposure is sufficient in the open, longer when crouching.
function spot(e, g, io, eye) {
  const s = balance.sight;
  const crouched = g.locomotion === 'duck' && !g.airborne;
  const range = crouched ? (g.arena.byWall(g.player) ? s.concealed : s.crouched) : s.upright;
  const d = distance(e, g.player);
  const inCone = Math.abs(turn(e.yaw, bearing(e, g.player))) < s.halfAngle;
  if (d > range || !inCone || e.rollProgress || !lineClear(io.ray, e.points.skull, eye)) {
    e.notice = 0;
    return false;
  }
  e.notice += 0.12;
  return d < 3 || e.notice >= (crouched ? 0.6 : 0.24);
}
function takePost(e, g) {
  const posts = g.deployment.posts;
  if (!e.post) {
    posts.sort((a, b) => distance(a.hide, e) - distance(b.hide, e));
    e.post = posts.shift();
  }
  if (!e.post) return;
  const path = g.arena.route(e, e.post.hide);
  if (path.length) run(e, path, 'cover');
}
function signalAttack(g) {
  const dep = g.deployment;
  dep.phase = 'attack';
  for (const e of g.enemies) {
    if (e.dead) continue;
    e.seen = 6;
    e.scan = 0;
    e.reload = balance.reaction;
    // Everyone breaks cover on the same tick. No firing until the muzzle
    // and eye have a clear lane. Off-axis posts move into the aisle.
    const firing = e.post?.peek;
    const path = firing ? g.arena.route(e, firing) : [];
    run(e, path, 'rush');
  }
}
function orders(g, dt, io, eye) {
  const dep = g.deployment;

  if (dep.phase === 'attack') return;
  if (dep.hit) {
    signalAttack(g);
    return;
  }
  if (!onApproach(g.player)) return;
  const team = g.enemies.filter((e) => !e.dead);
  if (dep.phase === 'idle') {
    let spotter;
    for (const e of team) {
      e.scan -= dt;
      if (e.scan > 0) continue;
      e.scan = 0.12;
      if (spot(e, g, io, eye)) {
        spotter = e;
        break;
      }
    }
    if (!spotter) return;
    dep.phase = 'ambush';
    dep.sighting = { x: g.player.x, z: g.player.z };
    dep.posts = g.arena.ambush(g.player, io.eyeY, balance.count);
    for (const e of team) takePost(e, g);
  }
  if (
    team.some(
      (e) =>
        distance(e, g.player) <= balance.attackRange &&
        (e.mode === 'hide' || lineClear(io.ray, e.points.skull, eye)),
    )
  )
    signalAttack(g);
}

function aim(e, g, duration) {
  e.mode = 'aim';
  e.crouchAim = e.visible && distance(e, g.player) >= balance.crouchRange;
  // Give the soldier time to settle and finish a burst after the current cooldown.
  e.wait = e.crouchAim ? Math.max(duration, e.reload + 4 * balance.burstInterval) : duration;
}

function plan(e, g, hidden) {
  if (g.deployment.phase === 'idle') {
    run(e, g.arena.wander(e), 'run');
    return;
  }
  if (g.deployment.phase === 'ambush') {
    if (!e.post && !g.deployment.posts.length) {
      run(e, g.arena.wander(e), 'run');
      return;
    }
    if (e.mode === 'cover' && e.post && distance(e, e.post.hide) < 0.2) e.mode = 'hide';
    else if (e.mode !== 'hide') takePost(e, g);
    return;
  }
  if (e.mode === 'rush') {
    if (e.visible) {
      aim(e, g, rand(1, 2));
    } else {
      const candidates = g.arena.nodes
        .filter((q) => !hidden(q))
        .sort((a, b) => distance(e, a) - distance(e, b));
      const dest = candidates.find((p) => distance(p, e) > 1);
      run(e, dest ? g.arena.route(e, dest) : g.arena.wander(e), 'run');
    }
    return;
  }
  const arena = g.arena;
  if (e.mode === 'hide') {
    if (!e.visible && e.wait > 0) return;
    run(e, [e.peek], 'peek');
    return;
  }
  if (e.mode === 'cover') {
    e.mode = 'hide';
    e.wait = rand(1.05, 2.9);
    return;
  }
  if (e.mode === 'peek' || (e.visible && e.mode === 'run' && Math.random() < 0.6)) {
    aim(e, g, rand(0.85, 1.62));
    return;
  }
  if (e.mode === 'aim' && e.wait > 0) return;
  if (e.seen > 0 && Math.random() < 0.74) {
    const place = arena.cover(e, g.player, hidden);
    if (place) {
      e.peek = place.peek;
      run(e, place.path, 'cover');
      return;
    }
  }
  run(e, arena.wander(e), 'run');
}
function manoeuvre(e, g, dt, hidden) {
  e.wait -= dt;
  e.rollDelay -= dt;
  const patrol = g.deployment.phase === 'idle' && !e.rollProgress;
  e.patrol = patrol;
  if (e.travel > (patrol ? 16 : 8) && e.path.length) run(e, [], 'run');
  if (g.deployment.phase === 'ambush' && !e.post && !e.rollProgress) takePost(e, g);
  if (!e.path.length && !e.rollProgress) plan(e, g, hidden);
  followPath(e,g,dt);
}
function followPath(e,g,dt) {
  const patrol=e.patrol;
  const target = e.path[0];
  if (
    !e.office &&
    target &&
    !e.rollProgress &&
    e.rollDelay <= 0 &&
    distance(e, target) > 4 &&
    e.visible &&
    e.mode !== 'peek' &&
    e.mode !== 'rush'
  ) {
    e.rollProgress = 0.001;
    e.rollDelay = rand(3, 6);
  }
  const rolling = e.rollProgress > 0;
  if (rolling) {
    e.rollProgress += dt / 0.66;
    if (e.rollProgress >= 1) e.rollProgress = 0;
  }
  const face =
    target && (rolling || !e.visible)
      ? target
      : !e.office && g.deployment.phase === 'ambush'
        ? g.deployment.sighting
        : g.player;
  const delta = turn(e.yaw, bearing(e, face));
  e.yaw += clamp(delta, -dt * 9, dt * 9);
  const x = e.x,
    z = e.z;
  if (target) {
    e.travel += dt;
    const dir = bearing(e, target);
    const stride = Math.min(
      distance(e, target),
      dt * balance.speed * (patrol ? 0.5 : e.mode === 'peek' ? 0.63 : 1),
    );
    e.x += Math.sin(dir) * stride;
    e.z += Math.cos(dir) * stride;
    if (distance(e, target) < 0.045) e.path.shift();
    e.lateral = Math.sin(dir - e.yaw);
    e.forward = Math.cos(dir - e.yaw);
  }
  // Separation is local. A short replan recovers if a neighbour pushed a
  // runner into a different aisle.
  const team=e.office ? g.guards : g.enemies;
  for (const b of [...team, g.player]) {
    if (b === e || b.dead || Math.abs(e.y-(b===g.player ? g.altitude : b.y))>1.9)
      continue;
    const len = distance(e, b);
    if (len > 0.001 && len < 0.67) {
      const correction = Math.min(dt * 3, (0.67 - len) * (b === g.player ? 1 : 0.5)) / len;
      e.x += (e.x - b.x) * correction;
      e.z += (e.z - b.z) * correction;
    }
  }
  if(e.office) confineOffice(e);
  else g.arena.confine(e, 0.435);
  e.vx = (e.x - x) / dt;
  e.vz = (e.z - z) / dt;
  const speed = Math.hypot(e.vx, e.vz);
  e.stride += clamp(speed / balance.speed - e.stride, -dt * 6, dt * 6);
  e.stride = clamp(e.stride, 0, 1);
  e.phase += dt * speed * 3.45;
  if (e.mode === 'aim' && !e.visible) e.crouchAim = false;
  const low = e.mode === 'hide' || (e.mode === 'aim' && e.crouchAim);
  e.duck += clamp(Number(low) - e.duck, -dt * 4, dt * 4);
}
function lineClear(ray, from, to) {
  const delta = diff(to, from);
  return ray(from, norm(delta)).t >= Math.hypot(...delta) - 0.01;
}

function enemyShot(e, g, io, delay) {
  const zones = io.player();
  const choice = Math.random();
  const targets =
    choice < 0.12
      ? zones.slice(0, 2)
      : choice < 0.63
        ? zones.filter(([key]) => /chest|abdomen/.test(key))
        : zones.slice(2).filter(([,bone]) => bone !== 'palm');
  const [, , a, b] = targets[Math.floor(Math.random() * targets.length)];
  const aim = mixv(a, b, Math.random());
  const delta = diff(aim, e.muzzle);
  const error = shotSpread(e) * Math.max(5, Math.hypot(...delta));
  const dir = norm(delta.map((v) => v + rand(-error, error)));
  // Safety check only. Never save a predicted hit or destination.
  if (!lineClear(g.shotRay ?? io.ray, e.points.neck, e.muzzle)) return;
  const range=Math.hypot(...delta);
  for (const f of combatants(g)) {
    if (f === e || f.dead) continue;
    if (trace(deltaZones(f.points), e.muzzle, dir, range)) return;
  }
  io.sound('delta-shot', clamp(11 / Math.max(1, distance(e, g.player)), 0.42, 1));
  e.recoil = 1;
  e.flash = 0.067;
  launch(g,e.muzzle,dir,e,delay);
  gunfire(g, true);
}

// Sample the current poses only as the round crosses them. A squadmate
// stepping into Delta fire stops it without introducing friendly damage.
function stepGunfire(g,dt,io,eye) {
  if(!g.bullets.length) return;
  const squad=combatants(g);
  advanceRounds(g,dt,io,(round,dir,limit)=>{
    const {p,shooter}=round;
    const nearby=squad.filter(e=>e!==shooter && !e.dead &&
      Math.hypot(...diff(e.points.pelvis,p))<=limit+2);
    const delta=firstDeltaHit(nearby,p,dir,limit);
    if(!shooter) {
      if(delta.hit) woundDelta(g,delta,dir);
      return delta.hit;
    }
    if(!g.reconstruction && g.vitals.health>0) {
      const stop=delta.hit?.t ?? limit;
      const hit=trace(io.player(),p,dir,stop);
      if(hit) {
        const exposed = hit.zone==='face' && io.visorOpen;
        let layer = defaultLayer(hit.zone);
        if(io.suitHit && !exposed) {
          // The outer plate may lie just before a substep boundary while
          // its capsule is just after it. Include that part of the flight.
          const back = Math.min(round.distance,.5);
          const wall = (g.shotRay ?? io.ray)(p,dir,hit.t+.5);
          layer = io.suitHit(vadd(p,dir,-back),dir,back+wall.t) ?? layer;
        }
        if (!exposed && layer !== 'suit') impact(io.sound,true,hit.point);
        if (takeHit(g.vitals,hit.zone,io.visorOpen,layer)) io.hurt(hit,dir);
        return hit;
      }
      if(!round.whistled) round.whistled=flyby(io.sound,eye,p,dir,stop);
    }
    return delta.hit;
  });
}

const controlRoom = {
  surface:(x,z,y)=>plantFloor(x,z,y,.2),
  contact(p,r,y) {
    p.x=clamp(p.x,-9.72+r,9.72-r);
    const lookout=y>=4.1 && Math.abs(p.x)<bay.half-r;
    p.z=clamp(p.z,(lookout ? bay.front : 88.85)+r,96.34-r);
    if(lookout && p.z<bay.back) {
      const half=lookoutHalfWidth(p.z)-r;
      p.x=clamp(p.x,-half,half);
    }
  }
};
// Clear strips between the desks, the stair opening and the gallery rail.
// The two overlapping rectangles on each floor share a crossing at z=90.4.
const aisles = {
  lower:[[-5.36,90.30,9.28,95.9],[-.84,89.26,3.34,90.5]],
  upper:[[-4.8,90.30,9.28,92.46],[-2.48,86.26,2.48,90.5]],
};
const area=([a,b,c,d])=>(c-a)*(d-b);
const strips = e=>e.upper ? aisles.upper : aisles.lower;
const inside = (p,[a,b,c,d])=>p.x>=a && p.x<=c && p.z>=b && p.z<=d;
function officeRoute(e) {
  const areas=strips(e);
  const [main,side]=areas;
  const [a,b,c,d]=rand(0,area(main)+area(side))<area(main) ? main : side;
  const dest={x:rand(a,c),z:rand(b,d)};
  if(areas.some(area=>inside(e,area) && inside(dest,area))) return [dest];
  // Cross anywhere along the shared width, never through a console.
  const [left,,right]=side;
  return [{x:rand(left,right),z:90.4},dest];
}
function confineOffice(e) {
  let best=Infinity,x=e.x,z=e.z;
  for(const [a,b,c,d] of strips(e)) {
    const px=clamp(e.x,a,c),pz=clamp(e.z,b,d);
    const dist=Math.hypot(e.x-px,e.z-pz);
    if(dist<best) {best=dist;x=px;z=pz;}
  }
  e.x=x;
  e.z=z;
  if(e.upper) e.y=z<=bay.back ? bay.floor : ground+gallery;
}
function guard(e,g,dt,eye) {
  e.scan-=dt;
  if(g.reconstruction || g.player.z<54 || g.player.z>139) e.visible=false;
  else if(e.scan<=0) {
    e.scan=.12;
    e.visible=!!g.shotRay && lineClear(g.shotRay,e.points.skull,eye);
  }
  if(e.visible) g.officeAlert=true;
  e.patrol=!e.visible;
  e.wait-=dt;
  if (e.visible && e.mode==='run') {
    e.path=[];
    aim(e,g,rand(.85,1.62));
  } else if (!e.path.length || e.travel>8) {
    if(!e.visible || (e.mode==='aim' && e.wait<=0))
      run(e,officeRoute(e),e.visible ? 'peek' : 'run');
    else if(e.mode!=='aim') {
      e.path=[];
      aim(e,g,rand(.85,1.62));
    }
  }
  followPath(e,g,dt);
}

// Resolve against the moving chassis after navigation. Contact below the
// lethal threshold displaces a soldier without resetting his current orders.
export function truckContact(g,e) {
  const t=g.truck;
  if(!t || e.office || e.dead || e.y>=t.base[13]+2.8 || e.y+1.93<=t.base[13])return false;
  if(!repel(t,e,.36))return false;
  g.arena.confine(e,.36);
  if(Math.abs(t.speed)<=15/3.6)return false;
  const sign=Math.sign(t.speed), dir=[sign*Math.sin(t.yaw),0,-sign*Math.cos(t.yaw)];
  animate(e);
  e.hp=0;
  collapse(e,dir,'pelvis');
  for(const v of Object.values(e.physics.velocity)) {
    v[0]+=dir[0]*Math.abs(t.speed)*.59;
    v[1]+=.72;
    v[2]+=dir[2]*Math.abs(t.speed)*.59;
  }
  return true;
}
export function battleTick(g, dt, io) {
  const v = g.vitals;
  v.flash = Math.max(0, v.flash - dt);
  v.hit = Math.max(0, v.hit - dt);
  const dep = g.deployment;
  if (dt < 1e-6) return;
  g.officeAlert=false;
  const eye = [g.player.x, io.eyeY, g.player.z];
  if (!g.reconstruction) orders(g, dt, io, eye);
  updateVoices(g, io);
  const fighting = dep.phase === 'attack';
  const hidden = (p) => g.arena.concealed(p, g.player, io.eyeY);
  for (const e of combatants(g)) {
    if (e.dead) {
      simulate(e, e.office ? controlRoom : g.arena, dt);
      continue;
    }
    advanceReaction(e,dt);
    e.recoil = Math.max(0, e.recoil - dt * 8);
    e.flash = Math.max(0, e.flash - dt);
    if (e.office) {
      guard(e,g,dt,eye);
    } else if (fighting) {
      e.scan -= dt;
      if (g.reconstruction) e.visible = false;
      else if (e.scan <= 0) {
        e.scan = 0.12;
        e.visible = onApproach(g.player) && lineClear(io.ray, e.points.skull, eye);
      }
      e.seen = e.visible ? 6 : Math.max(0, e.seen - dt);
    }
    if (!e.office) manoeuvre(e, g, dt, hidden);
    if (truckContact(g,e)) continue;
    const range = distance(g.player, e);
    const pitch = Math.atan2(eye[1] - 0.4 - (e.y + 1.45 - e.duck * 0.35), range);
    e.pitch = e.visible ? clamp(pitch, -0.68, 0.93) : 0;
    animate(e);
    if (
      (!e.office && !fighting) ||
      !e.visible ||
      e.rollProgress ||
      e.mode === 'hide' ||
      Math.abs(turn(e.yaw, bearing(e, g.player))) > 0.24
    ) {
      e.burst = 0;
      e.reload = Math.max(e.reload - dt, 0.28);
      continue;
    }
    e.reload -= dt;
    if (e.mode === 'aim' && e.crouchAim && e.duck < 0.99) continue;
    if (e.reload <= 0) {
      if (e.burst <= 0) e.burst = 2 + Math.floor(Math.random() * 3);
      enemyShot(e, g, io, Math.max(0,dt+e.reload));
      e.reload = --e.burst ? balance.burstInterval : rand(1.05, 2.15);
    }
  }
  stepGunfire(g,dt,io,eye);
}

export function rpkHit(g, origin, dir, limit) {
  const contact=firstDeltaHit(combatants(g),origin,dir,limit);
  if(!contact.hit) return false;
  return woundDelta(g,contact,dir);
}

function woundDelta(g,{target,hit},dir) {
  if (!target.office) g.deployment.hit = true;
  target.hp = Math.max(0, target.hp - balance.rpk[category(hit.zone)]);
  target.seen = 6;
  g.vitals.hit = 0.15;
  if (!target.hp) collapse(target, dir, hit.bone, hit.point);
  else target.reaction = hitMotion(target.points, hit.point, dir, hit.bone);
  return true;
}

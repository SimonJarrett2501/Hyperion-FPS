import { stamp } from '../physics/decals.js';
import { flyby, impact, shotSpread } from './ballistics.js';
import { clamp, diff, mixv, norm, step, vadd } from '../core/math.js';
import { GRAVITY } from '../physics/kinematics.js';
import { warehouse, ground, onApproach } from './arena.js';
import { animate } from './rig.js';
import { collapse, simulate } from './ragdoll.js';
import { category, trace, deltaZones, takeHit, freshVitals } from './damage.js';
import { newVoices, updateVoices } from './voices.js';
import { balance } from './balance.js';

const rand = (a, b) => a + (b - a) * Math.random();
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const bearing = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const door = { x: -7.036, z: 87.67, y: 4.225 };
const rail = { z: 86.68, y: 5.348 };
export function initBattle(g, cargo) {
  g.arena = warehouse(cargo);
  restartBattle(g);
}
export function restartBattle(g) {
  g.enemies = [];
  g.vitals = freshVitals();
  g.deployment = {
    phase: 'idle', clock: 0, sent: 0, slide: 0, posts: [], refill: null,
    wave: Array.from({ length: balance.count }, (_, i) => i),
  };
  g.voices = newVoices(balance.count);
}
function arrive(g, i) {
  const e = {
    id: i,
    notice: 0,
    forward: 1,
    lateral: 0,
    x: door.x,
    y: door.y,
    z: door.z,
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
    hurt: 0,
    recoil: 0,
    flash: 0,
    mode: 'drop',
    timer: 0,
    burst: 0,
    reload: balance.reaction,
    seen: 0,
    rollDelay: 0,
    lane: -7.36 + (i % 3) * 0.79,
    landing: { x: -4.65 + i * 1.36, z: 80.51 + (i % 3) * 0.395 },
    path: [],
    scan: 0,
    visible: false,
    wait: 0,
  };
  animate(e);
  // Reuse the casualty's slot and voice ID, retiring its ragdoll and rifle.
  g.enemies[i] = e;
  return e;
}
function run(e, path, mode) {
  e.path = path;
  e.mode = mode;
  e.wait = 0;
  e.travel = 0;
}
function deploy(e, dt, arena) {
  const t = (e.timer += dt),
    a = step(0, 0.62, t);
  const before = [e.x, e.z];
  e.x = door.x + (e.lane - door.x) * a;
  e.z = door.z + (rail.z - door.z) * step(0.16, 0.62, t);
  e.y = door.y + (rail.y - door.y) * step(0.21, 0.63, t);
  e.duck = 0.45 + 0.48 * step(0.23, 0.58, t);
  e.stride = 0.58;
  e.phase += dt * 11;
  if (t > 0.64) {
    // Start the ballistic part on the handrail with a small upward impulse.
    const lift = 0.86,
      flight = (lift + Math.sqrt(lift * lift + 2 * GRAVITY * (rail.y - ground))) / GRAVITY;
    const seconds = Math.min(t - 0.64, flight),
      u = seconds / flight;
    e.x = e.lane + (e.landing.x - e.lane) * u;
    e.z = rail.z + (e.landing.z - rail.z) * u;
    e.y = rail.y + lift * seconds - 0.5 * GRAVITY * seconds * seconds;
    e.vy = lift - GRAVITY * seconds;
    e.yaw = bearing({ x: e.lane, z: rail.z }, e.landing);
    e.duck = 0.38 + 0.49 * (1 - step(0, 0.23, u)) + 0.42 * step(0.82, 1, u);
    e.stride = 0.22;
    if (seconds === flight) {
      e.y = ground;
      e.vy = 0;
      e.duck = 0.94;
      e.rollProgress = 0.001;
      e.rollDelay = rand(2.5, 5);
      const end = { x: e.x + Math.sin(e.yaw) * 3.9, z: e.z + Math.cos(e.yaw) * 3.9 };
      run(e, arena.free(end) && arena.clear(e, end) ? [end] : arena.wander(e), 'run');
    }
  }
  e.vx = (e.x - before[0]) / dt;
  e.vz = (e.z - before[1]) / dt;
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
    if (e.dead || e.mode === 'drop') continue;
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
  const team = g.enemies.filter((e) => !e.dead && e.mode !== 'drop');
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
  const target = e.path[0];
  if (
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
      : g.deployment.phase === 'ambush'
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
  for (const b of [...g.enemies, g.player]) {
    if (b === e || b.dead || b.mode === 'drop' || (b === g.player && g.altitude > ground + 1.9))
      continue;
    const len = distance(e, b);
    if (len > 0.001 && len < 0.67) {
      const correction = Math.min(dt * 3, (0.67 - len) * (b === g.player ? 1 : 0.5)) / len;
      e.x += (e.x - b.x) * correction;
      e.z += (e.z - b.z) * correction;
    }
  }
  g.arena.confine(e, 0.435);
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

function enemyShot(e, g, io, eye) {
  const zones = io.player();
  const choice = Math.random();
  const targets =
    choice < 0.12
      ? zones.slice(0, 2)
      : choice < 0.63
        ? zones.filter(([key]) => /chest|abdomen/.test(key))
        : zones.slice(2);
  const [, , a, b] = targets[Math.floor(Math.random() * targets.length)];
  const aim = mixv(a, b, Math.random());
  const delta = diff(aim, e.muzzle);
  const error = shotSpread(e) * Math.max(5, Math.hypot(...delta));
  const dir = norm(delta.map((v) => v + rand(-error, error)));
  const wall = (g.shotRay ?? io.ray)(e.muzzle, dir);
  const hit = trace(zones, e.muzzle, dir, wall.t);
  // Do not fire through a teammate or extend a rifle through a crate.
  if (!lineClear(io.ray, e.points.neck, e.muzzle)) return;
  for (const f of g.enemies) {
    if (f === e || f.dead) continue;
    if (trace(deltaZones(f.points), e.muzzle, dir, hit?.t ?? wall.t)) return;
  }
  io.sound('delta-shot', clamp(11 / Math.max(1, distance(e, g.player)), 0.42, 1));
  e.recoil = 1;
  e.flash = 0.067;
  if (hit) {
    if (g.vitals.armour > 0 && !(hit.zone === 'face' && io.visorOpen)) impact(io.sound, true);
    if (takeHit(g.vitals, hit.zone, io.visorOpen)) io.hurt();
  } else {
    flyby(io.sound, eye, e.muzzle, dir, wall.t);
    if (wall.t < 60) impact(io.sound, wall.metal, wall.point);
    stamp(g.marks, wall);
    if (wall.t >= 45) return;
    for (let i = 0; i < 4; i++)
      g.sparks.push({
        p: wall.point,
        v: vadd([rand(-1, 1), rand(0, 1), rand(-1, 1)], wall.n, 1.5),
        life: rand(0.09, 0.18),
      });
  }
}
const opening = .43;
function advanceDeployment(g, dt) {
  const dep = g.deployment;
  dep.clock += dt;
  if (dep.refill !== null) {
    dep.refill -= dt;
    if (dep.refill <= 1e-8) {
      // Snapshot the vacancies only at expiry. A casualty during this entry
      // sequence starts the next minute, even if that slot just came back.
      dep.wave = g.enemies.filter(e => e.dead).map(e => e.id);
      dep.sent = 0;
      dep.clock = opening + Math.max(0, -dep.refill);
      dep.refill = null;
      if (dep.wave.length === balance.count) {
        dep.phase = 'idle';
        dep.hit = false;
        dep.posts = [];
        g.voices.ambushCalled = false;
      }
    }
  }
  // Open in advance so the first replacement steps out at exactly 60 s.
  const close = dep.wave.length * balance.spacing;
  dep.slide = dep.refill !== null && dep.refill < opening
    ? step(0, opening, opening - dep.refill)
    : step(0, opening, dep.clock) * (1 - step(close + .4, close + .87, dep.clock));
  if (dep.sent < dep.wave.length && dep.clock >= opening + dep.sent * balance.spacing)
    arrive(g, dep.wave[dep.sent++]);
}

export function battleTick(g, dt, io) {
  const v = g.vitals;
  v.flash = Math.max(0, v.flash - dt);
  v.hit = Math.max(0, v.hit - dt);
  const dep = g.deployment;
  if (dt < 1e-6) return;
  advanceDeployment(g, dt);
  const eye = [g.player.x, io.eyeY, g.player.z];
  if (!g.reconstruction) orders(g, dt, io, eye);
  updateVoices(g, io);
  const fighting = dep.phase === 'attack';
  const hidden = (p) => g.arena.concealed(p, g.player, io.eyeY);
  for (const e of g.enemies) {
    if (e.dead) {
      simulate(e, g.arena, dt);
      continue;
    }
    e.hurt = Math.max(0, e.hurt - dt * 5);
    e.recoil = Math.max(0, e.recoil - dt * 8);
    e.flash = Math.max(0, e.flash - dt);
    if (e.mode === 'drop') {
      deploy(e, dt, g.arena);
      animate(e);
      continue;
    }
    if (fighting) {
      e.scan -= dt;
      if (g.reconstruction) e.visible = false;
      else if (e.scan <= 0) {
        e.scan = 0.12;
        e.visible = onApproach(g.player) && lineClear(io.ray, e.points.skull, eye);
      }
      e.seen = e.visible ? 6 : Math.max(0, e.seen - dt);
    }
    manoeuvre(e, g, dt, hidden);
    const range = distance(g.player, e);
    const pitch = Math.atan2(eye[1] - 0.4 - (e.y + 1.45 - e.duck * 0.35), range);
    e.pitch = e.visible ? clamp(pitch, -0.68, 0.93) : 0;
    animate(e);
    if (
      !fighting ||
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
      enemyShot(e, g, io, eye);
      e.reload = --e.burst ? balance.burstInterval : rand(1.05, 2.15);
      if (!v.health) return;
    }
  }
}

export function rpkHit(g, origin, dir, limit) {
  let target = null,
    hit = null;
  for (const e of g.enemies) {
    if (e.dead) continue;
    const h = trace(deltaZones(e.points), origin, dir, limit);
    if (h) {
      limit = h.t;
      hit = h;
      target = e;
    }
  }
  if (!target) return false;
  g.deployment.hit = true;
  target.hp = Math.max(0, target.hp - balance.rpk[category(hit.zone)]);
  target.hurt = 1;
  target.seen = 6;
  g.vitals.hit = 0.15;
  if (!target.hp) {
    collapse(target, dir, hit.bone);
    g.deployment.refill ??= balance.reinforcementDelay;
  }
  return true;
}

import { mul, step, vadd, dot, diff, norm, rot, tr, clamp } from '../core/math.js';
import { live } from '../player/animation.js';
import { noise } from '../core/audio.js';
import { game } from '../core/state.js';
import { map } from '../levels/sg1.js';
import { closestPoint } from '../levels/doors.js';

// Coordinates in metres. The rigid body carries the clip, not vice versa.
const GRAVITY = 3.71,
  LIFT = Math.sqrt(2 * GRAVITY * 1.99),
  EYE = 1.89;
const hop = () => game.altitude;
const hulls = map.solids.slice(-map.cars.length);
const fixedSolids = map.solids.slice(0, -map.cars.length);
const cabins = map.cars.map(([x, z], i) => {
  let b = hulls[i].slice();
  b[3] = x + 1.765;
  return b;
});
const hoodHeight = (u) => 1.665 + 0.15 * (3.7242 - clamp(u, 1.7242, 3.7242));
function floorY(x, z) {
  let floor = 0;
  for (let [cx, cz] of map.cars) {
    let u = x - cx,
      w = Math.abs(z - cz);
    if (u > 1.75 && u < 4.19 && w < 1.6) {
      if (u < 3.81 && w < 1.06) floor = hoodHeight(u) - Math.max(0, w - 0.6) * 0.534;
      else if (u < 3.81) floor = 1.465;
      else floor = 0.84;
    }
  }
  return floor;
}
function ceilingAt(x, z) {
  if (x < -5.54) return z > 20.44 ? 3.04 : 4.21;
  if (x < -4.72 && z > 16.22 && z < 20.28) return 4;
  return Math.min(4.84, 8.57 - Math.abs(x));
}
function takeOff() {
  if (
    game.airborne ||
    game.ducked ||
    live.crouch > 0.35 ||
    map.doors.some((d) => Math.hypot(game.player.x - d.x, game.player.z - d.z) < 0.72)
  )
    return;
  game.vertical = LIFT;
  game.airborne = true;
  live.jump = 0.066;
}
function verticalTick(dt) {
  let floor = floorY(game.player.x, game.player.z);
  if (!game.airborne && game.altitude - floor > 0.14) {
    game.airborne = true;
    game.vertical = 0;
  }
  if (game.airborne) {
    let ceiling = ceilingAt(game.player.x, game.player.z) - 2.004;
    game.altitude += game.vertical * dt - 0.5 * GRAVITY * dt * dt;
    game.vertical -= GRAVITY * dt;
    if (game.altitude >= ceiling) {
      game.altitude = ceiling;
      game.vertical = Math.min(0, game.vertical);
    }
    if (game.altitude <= floor + 0.0001 && game.vertical <= 0) {
      if (game.vertical < -0.9) noise(floor ? 'deck' : 'floor');
      game.airborne = false;
      game.vertical = 0;
      game.stepTime = 0;
    }
  }
  if (!game.airborne) {
    game.altitude = floor;
    live.jump = 0;
  } else {
    let closing = game.vertical < 0 ? 1 - step(0.02, 0.55, game.altitude - floor) : 0;
    live.jump = Math.max(0.065, 0.5 - (0.43 * game.vertical) / LIFT, 0.95 * closing);
  }
}

function basisCam(y, p) {
  return [
    [Math.cos(y), 0, Math.sin(y)],
    [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)],
  ];
}
function actorTransform() {
  return mul(tr(game.player.x, game.altitude, game.player.z), rot(1, Math.PI - game.yaw));
}
function ray(org, v, skip = 0) {
  let near = 60,
    normHit = [0, 1, 0],
    obj = null;
  function slab(o, n, b, axes, ob) {
    let lo = 0,
      hi = near,
      dir,
      axisId;
    for (let j = 0; j < 3; j++) {
      if (Math.abs(n[j]) < 1e-7) {
        if (o[j] < b[j] || o[j] > b[j + 3]) return;
        continue;
      }
      let a = (b[j] - o[j]) / n[j],
        c = (b[j + 3] - o[j]) / n[j];
      if (Math.min(a, c) > lo) {
        lo = Math.min(a, c);
        dir = n[j] > 0 ? -1 : 1;
        axisId = j;
      }
      hi = Math.min(hi, Math.max(a, c));
      if (lo >= hi) return;
    }
    if (lo > skip && lo < near) {
      near = lo;
      normHit = axes[axisId].map((x) => x * dir);
      obj = ob;
    }
  }
  const base = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let b of fixedSolids) slab(org, v, b, base, b);
  for (let i = 0; i < hulls.length; i++) {
    let b = hulls[i],
      cx = map.cars[i][0],
      cz = map.cars[i][1];
    slab(org, v, cabins[i], base, b);
    slab(org, v, [cx + 1.765, 0, b[2], cx + 3.81, 1.465, b[5]], base, b);
    slab(org, v, [cx + 3.81, 0, b[2], b[3], 0.84, b[5]], base, b);
    let u = org[0] - cx,
      d = (hoodHeight(2) + 0.3 - org[1] - 0.15 * u) / (v[1] + 0.15 * v[0]);
    if (
      d > skip &&
      d < near &&
      u + d * v[0] >= 1.765 &&
      u + d * v[0] < 3.81 &&
      Math.abs(org[2] + d * v[2] - cz) < 1.06
    ) {
      near = d;
      normHit = norm([0.15, 1, 0]);
      obj = b;
    }
  }
  for (let d of map.doors) {
    let a = [d.side, base[1], d.normal],
      w = diff(org, d.start);
    slab(
      a.map((p) => dot(w, p)),
      a.map((p) => dot(v, p)),
      [0, 0, -0.054, 1, 2.25, 0.054],
      a,
      d,
    );
  }
  let ceil = org[0] < -5.5 ? (org[2] > 20.45 ? 3.5 : 5) : 6;
  if (Math.abs(v[1]) > 0.001) {
    let dist = ((v[1] < 0 ? 0 : ceil) - org[1]) / v[1];
    if (dist > 0 && dist < near) {
      near = dist;
      normHit = [0, v[1] > 0 ? -1 : 1, 0];
      obj = null;
    }
  }
  return { t: near, n: normHit, point: vadd(org, v, near), obj };
}
function move(dx, dz) {
  let x = game.player.x + dx,
    z = game.player.z + dz;
  function push(X, Z, r) {
    let dist = Math.hypot(x - X, z - Z);
    if (dist < r && dist > 1e-7) {
      x = X + ((x - X) * r) / dist;
      z = Z + ((z - Z) * r) / dist;
    }
  }
  for (let it = 0; it < 3; it++) {
    for (let [a, b, c, d, e, f] of fixedSolids) {
      if (b > game.altitude + 1.976 - live.crouch * 0.317 || e <= 0) continue;
      push(clamp(x, a, d), clamp(z, c, f), 0.214);
    }
    for (let i = 0; i < hulls.length; i++) {
      let [a, , c, r, , f] = hulls[i],
        cx = map.cars[i][0],
        cz = map.cars[i][1];
      let u = x - cx,
        margin = game.airborne ? 0.007 : 0.095;
      let high = game.altitude + margin;
      if (high >= 0.84) r = cx + 3.81;
      if (high >= 1.465) r = cabins[i][3];
      push(clamp(x, a, r), clamp(z, c, f), 0.214);
      if (high >= 1.465 && high < hoodHeight(u)) {
        let edge = clamp(0.6 + (hoodHeight(u) - high) / 0.534, 0.6, 1.06);
        let width = edge;
        let nose = cx + clamp(3.7242 - (high - 1.665) / 0.15, 1.765, 3.81);
        if (high < 1.665) nose = cx + 3.81;
        push(clamp(x, a, nose), clamp(z, cz - width, cz + width), 0.082);
      }
    }
    for (let d of map.doors) push(...closestPoint(d, x, z), 0.269);
  }
  if (Math.abs(x - game.player.x) < Math.abs(dx) * 0.15) game.player.vx = 0;
  if (Math.abs(z - game.player.z) < Math.abs(dz) * 0.15) game.player.vz = 0;
  game.player.x = x;
  game.player.z = z;
}

export { EYE, hop, takeOff, verticalTick, basisCam, actorTransform, ray, move };

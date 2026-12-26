import {
  roof,
  windshield,
  roofWidth,
  hoodFront,
  bumper,
  fender,
  hoodHeight,
  support,
  bayClearance,
} from './sg1.js';
import { roofHeight } from '../levels/layout.js';
import { mul, vadd, dot, diff, norm, rot, tr, clamp } from '../core/math.js';
import { live } from '../player/animation.js';
import { noise } from '../core/audio.js';
import { game } from '../core/state.js';
import { map } from '../levels/sg1.js';
import { closestPoint } from '../levels/doors.js';
import { integrateHeight, launch } from './kinematics.js';

const EYE = 1.89;
const hop = () => game.altitude;
const hulls = map.solids.slice(-map.cars.length);
const fixedSolids = map.solids.slice(0, -map.cars.length);
const cabins = map.cars.map(([x, z], i) => [
  hulls[i][0],
  0,
  z - roofWidth,
  x + windshield,
  roof,
  z + roofWidth,
]);
function floorY(x, z) {
  for (const [cx, cz] of map.cars) {
    const h = support(x - cx, Math.abs(z - cz));
    // A ledge overhead cannot be a landing surface.
    if (h && h <= game.altitude + (game.airborne ? 0.025 : 0.095)) return h;
  }
  return 0;
}
function ceilingAt(x, z) {
  const h = roofHeight(x, z);
  if (h === 3.5) return 3.04;
  if (h === 5) return bayClearance;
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
  launch(game);
}
function verticalTick(dt) {
  const { x, z } = game.player;
  const floor = floorY(x, z);
  const impact = integrateHeight(game, dt, floor, ceilingAt(x, z) - 2.004);
  if (impact > 0.9) noise(floor ? 'deck' : 'floor');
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
    slab(org, v, [b[0], 0, b[2], cx + hoodFront, fender, b[5]], base, b);
    slab(org, v, [cx + hoodFront, 0, b[2], b[3], bumper, b[5]], base, b);
    let u = org[0] - cx,
      d = (hoodHeight(2) + 0.3 - org[1] - 0.15 * u) / (v[1] + 0.15 * v[0]);
    if (
      d > skip &&
      d < near &&
      u + d * v[0] >= windshield &&
      u + d * v[0] < hoodFront &&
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
  const ceil = roofHeight(org[0], org[2]);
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
  let truckContact = false;
  for (let it = 0; it < 3; it++) {
    for (let [a, b, c, d, e, f] of fixedSolids) {
      if (b > game.altitude + 1.976 - live.crouch * 0.317 || e <= 0) continue;
      push(clamp(x, a, d), clamp(z, c, f), 0.214);
    }
    for (let i = 0; i < hulls.length; i++) {
      let [a, , c, r, , f] = hulls[i],
        cx = map.cars[i][0],
        cz = map.cars[i][1];
      const high = game.altitude + (game.airborne ? 0.007 : 0.095);
      if (high >= roof) continue;
      const prevX = x,
        prevZ = z;
      if (high < fender) {
        if (high >= bumper) r = cx + hoodFront;
        push(clamp(x, a, r), clamp(z, c, f), 0.214);
      } else {
        push(clamp(x, a, cx + windshield), clamp(z, cz - roofWidth, cz + roofWidth), 0.214);
        const edge = clamp(0.6 + (hoodHeight(x - cx) - high) / 0.534, 0.6, 1.06);
        const nose = Math.min(hoodFront, (hoodHeight(0) - high) / 0.15);
        if (nose > windshield)
          push(clamp(x, cx + windshield, cx + nose), clamp(z, cz - edge, cz + edge), 0.082);
      }
      if (x !== prevX || z !== prevZ) truckContact = true;
    }
    for (let d of map.doors) push(...closestPoint(d, x, z), 0.269);
  }
  // While ascending, slide up the obstacle without spending the approach
  // velocity. Once the boots clear the edge it carries the player over it.
  if (!(truckContact && game.airborne && game.vertical > 0)) {
    if (Math.abs(x - game.player.x) < Math.abs(dx) * 0.15) game.player.vx = 0;
    if (Math.abs(z - game.player.z) < Math.abs(dz) * 0.15) game.player.vz = 0;
  }
  game.player.x = x;
  game.player.z = z;
}

export { EYE, hop, takeOff, verticalTick, basisCam, actorTransform, ray, move };

import { localXZ,repel } from '../vehicles/drive.js';
import { profileWalls } from './profiles.js';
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
import { metalFloor, station, vestibuleEnd, hasFloorPlan, roofHeight, rampGrade, rampHeight, groundHeight } from '../levels/layout.js';
import { mul, vadd, dot, diff, norm, rot, tr, clamp } from '../core/math.js';
import { footingPose, landingReaction } from '../player/footing.js';
import { live } from '../player/animation.js';
import { contact } from '../core/audio.js';
import { game } from '../core/state.js';
import { map } from '../levels/sg1.js';
import { closestPoint } from '../levels/doors.js';
import { cargoSupport, exposedTops, lip, facingLip, bodyRadius } from './cargo.js';
import { strideScale } from '../player/wounds.js';
import { integrateHeight, launch, wishDirection, speeds } from './kinematics.js';

import { bay, inLookout } from '../levels/plant.js';
import { nearbyPlant, plantFloor, plantRoof } from './plant.js';
import { land } from './landing.js';
const EYE = 1.89;
const hop = () => game.altitude;
const hulls = map.solids.slice(-map.cars.length);
const fixedSolids = map.solids.slice(0, -map.cars.length)
  .filter(b=>Math.abs(b[2]-88.007)>.0001); // the two leaves now move
const metalSolids = new Set(map.metalSolids.map((i) => map.solids[i]));
// Body and swept hatch. The low circular base is a walkable floor.
fixedSolids.push([station.x - 0.24, 0, station.z - 0.65, station.x + 0.25, 1.65, station.z + 0.15]);
metalSolids.add(fixedSolids.at(-1));
const cabins = map.cars.map(([x, z], i) => [
  hulls[i][0],
  0,
  z - roofWidth,
  x + windshield,
  roof,
  z + roofWidth,
]);
// Keep oriented instances in model space for both character and weapon tests.
function toHull([x, y, z, a], width, height, depth) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return {
    origin: [x, y, z],
    axes: [
      [c, 0, -s],
      [0, 1, 0],
      [s, 0, c],
    ],
    bounds: [-width / 2, 0, -depth / 2, width / 2, height, depth / 2],
  };
}
const crateHeight = 2.604;
const cargo = map.cargo.map((p) => toHull(p, 2.9, crateHeight, 7.02));
const tops = exposedTops(cargo);
const barriers = map.barriers.map((p) => toHull(p, 6.6, 1.2, 0.802));
const propHulls = [...cargo, ...barriers];
function floorY(x, z) {
  const t=game.truck;
  const [u,w]=localXZ(t,x,z), h=support(u,Math.abs(w));
  if(h && t.base[13]+h<=game.altitude+.095)return t.base[13]+h;
  if(inLookout(x,z) && game.altitude>4.08) return plantFloor(x,z,game.altitude,.14);
  if(z>86.5 && z<=88 && game.altitude>4.08 && x>=-8.17 && x<=-3.082)
    return Math.max(groundHeight(x,z,map.deck,game.altitude),plantFloor(x,z,game.altitude,.14));
  if(z>88) {
    let y=plantFloor(x,z,game.altitude,game.airborne ? .025 : .21);
    // Below the road deck the first surface can be a furnace, pipe or transfer platform.
    if (z>=219 && game.altitude<rampHeight(88)-.1 && game.plantRay) {
      const hit=game.plantRay([x,game.altitude+.025,z],[0,-1,0],65);
      if(hit.point) y=Math.max(y,hit.point[1]);
    }
    return y;
  }
  for (const [cx, cz] of map.cars) {
    const h = support(x - cx, Math.abs(z - cz));
    // A ledge overhead cannot be a landing surface.
    if (h && h <= game.altitude + (game.airborne ? 0.025 : 0.095)) return h;
  }
  return groundHeight(x, z, map.deck, game.altitude);
}
function ceilingAt(x, z) {
  if(inLookout(x,z) && game.altitude>4.08) return plantRoof(x,z,game.altitude);
  if(z>86.5 && z<=88 && game.altitude>3.9 && x>=-8.18 && x<=-3.08)
    return Math.min(roofHeight(x,z),plantRoof(x,z,game.altitude));
  if(z>88) return plantRoof(x,z,game.altitude);
  if (!hasFloorPlan(x, z)) return Infinity;
  if (z >= 58) return Math.min(roofHeight(x,z), game.warehouseClearance(x,z));
  if (z > 26.9 && x < 5.65) return rampHeight(z) + 5.163;
  const h = roofHeight(x, z);
  if (h === 3.5) return 3.04;
  if (h === 5) return bayClearance;
  if (x < -4.72 && z > 16.22 && z < 20.28) return 4;
  return Math.min(4.84, 8.57 - Math.abs(x));
}
// Capture before horizontal integration to catch walking off the edge too.
export function rememberLid() {
  if (game.airborne) return;
  game.apex=game.altitude;
  const { x, z } = game.player;
  const y = z > 54 ? cargoSupport(tops,x,z,game.altitude) : -Infinity;
  game.cargoLaunch = Math.abs(y-game.altitude) < .01 ? y : null;
}
export function approachingFall() {
  return game.airborne && (game.apex-game.altitude>6 ||
    landingReaction(game.cargoLaunch,game.altitude,crateHeight) === 'fall');
}

function takeOff() {
  if (
    game.airborne ||
    game.ducked ||
    live.crouch > 0.35 ||
    map.doors.some((d) => Math.hypot(game.player.x - d.x, game.player.z - d.z) < 0.72)
  )
    return;
  rememberLid();
  launch(game);
}
function verticalTick(dt) {
  const { x, z } = game.player;
  let floor = floorY(x, z);
  if (z > 54) {
    const edge = cargoSupport(tops, x, z, game.altitude);
    floor = Math.max(floor, edge);
    if (game.airborne && game.vertical > 0) {
      // Transfer weight as soon as the rising bevel meets the boot.
      if (edge > game.altitude) game.vertical = 0;
      else if (Math.hypot(game.player.vx, game.player.vz) < .2) {
        // A jump from rest against a wall has no approach momentum.
        const dir = wishDirection(game);
        if (dir.length && facingLip(tops, x, z, game.altitude, dir.x, dir.z)) {
          const reach = speeds.aim * strideScale(game);
          game.player.vx = dir.x * reach;
          game.player.vz = dir.z * reach;
        }
      }
    }
  }
  const impact = integrateHeight(game, dt, floor, ceilingAt(x, z) - 2.004);
  if (impact > 0.9) contact(true);
  if (impact > 0) {
    const damage = land(game,floor);
    const reaction = damage ? 'fall' : landingReaction(game.cargoLaunch, floor, crateHeight);
    game.cargoLaunch = null;
    if (reaction) return {kind:reaction,impact};
  }
}

function basisCam(y, p) {
  return [
    [Math.cos(y), 0, Math.sin(y)],
    [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)],
  ];
}
function actorTransform() {
  if(game.truck.ride)return game.truck.ride.body;
  const turn = game.footing ? footingPose(game.footing).turn : 0;
  return mul(tr(game.player.x, game.altitude, game.player.z), rot(1, Math.PI - game.yaw - turn));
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
  for (const ob of propHulls) {
    const delta = diff(org, ob.origin);
    slab(
      ob.axes.map((a) => dot(delta, a)),
      ob.axes.map((a) => dot(v, a)),
      ob.bounds,
      ob.axes,
      ob,
    );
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
  // Intersect each grade separately. The gap in the grating has no floor.
  function plane(originY, slope, minZ, maxZ, up) {
    const dy = v[1] - slope * v[2];
    if (Math.abs(dy) < 1e-7 || dy * up >= 0) return;
    const d = (originY + slope * org[2] - org[1]) / dy;
    if (d <= skip || d >= near) return;
    const z = org[2] + d * v[2],
      x = org[0] + d * v[0];
    if (z < minZ || z > maxZ) return;
    const floor = groundHeight(x, z, map.deck);
    if (!Number.isFinite(floor) || (up > 0 && Math.abs(originY + slope * z - floor) > 1e-5)) return;
    near = d;
    normHit = norm([0, up, -slope * up]);
    obj = null;
  }
  plane(0, 0, -Infinity, vestibuleEnd, 1);
  for (const height of station.heights)
    plane(station.y + height, 0, station.z - station.radius, station.z + station.radius, 1);
  plane(-30.5 * rampGrade, rampGrade, 30.5, 56.5, 1);
  plane(26 * rampGrade, 0, 56.5, Infinity, 1);
  if (org[2] > -10.7) {
    if (org[2] >= 30.5 && org[2] <= 56.5 && org[0] < 5.65) plane(6 - 30.5 * rampGrade, rampGrade, 30.5, 56.5, -1);
    else plane(roofHeight(org[0], org[2]), 0, -10.7, Infinity, -1);
  }
  if (org[2]+near*Math.max(0,v[2])>87.5 && game.plantRay) {
    const surface=game.plantRay(org,v,near);
    if(surface.t>skip && surface.t<near) return {...surface,obj:surface.object};
  }
  const point = vadd(org, v, near);
  const metal = obj
    ? !Array.isArray(obj) || metalSolids.has(obj)
    : normHit[1] > 0 && metalFloor(point[0], point[2]);
  return { t: near, n: normHit, point, obj, metal };
}
function move(dx, dz) {
  let x = game.player.x + dx,
    z = game.player.z + dz;
  let wallSpeed = 0;
  function push(X, Z, r, wall = false) {
    let dist = Math.hypot(x - X, z - Z);
    if (dist < r && dist > 1e-7) {
      if (wall) {
        const {vx,vz} = game.player;
        wallSpeed = Math.max(wallSpeed, ((X-x)*vx+(Z-z)*vz)/dist);
      }
      x = X + ((x - X) * r) / dist;
      z = Z + ((z - Z) * r) / dist;
    }
  }
  let climbContact = false;
  for (let it = 0; it < 3; it++) {
    for (let [a, b, c, d, e, f] of fixedSolids) {
      if (b > game.altitude + 1.976 - live.crouch * 0.317 || e <= game.altitude + 0.002) continue;
      push(clamp(x, a, d), clamp(z, c, f), 0.214, e >= game.altitude + EYE);
    }
    const truck=game.truck;
    const height=game.altitude-truck.base[13];
    if(height<roof-.02 && height> -2.05) {
      const q={x,z};
      if(repel(truck,q,.214)) {
        const [u,w]=localXZ(truck,x,z);
        if(height+.055<support(clamp(u,-4,4),Math.min(1.5,Math.abs(w)))) {x=q.x;z=q.z;}
      }
    }
    if(game.altitude>4 && z>=bay.front-.4 && z<=bay.back+.4) {
      // Project onto each actual pane, including both angled returns.
      push(clamp(x,-bay.nose,bay.nose),bay.front,.3,true);
      for(const side of [-1,1]) {
        const dx=side*(bay.half-bay.nose), dz=bay.back-bay.front;
        const t=clamp(((x-side*bay.nose)*dx+(z-bay.front)*dz)/(dx*dx+dz*dz),0,1);
        push(side*bay.nose+t*dx,bay.front+t*dz,.3,true);
      }
    }
    if(z>bay.front-.4) for(const [a,b,c,d,e,f] of nearbyPlant(x,z)) {
      if(b>game.altitude+2.004 || e<=game.altitude+(game.airborne ? .007 : .21)) continue;
      push(clamp(x,a,d),clamp(z,c,f),.214,e>=game.altitude+EYE);
    }
    if(z>=219) profileWalls(x,z,game.altitude+(game.airborne ? .007 : .21),
      game.altitude+2.004-live.crouch*.317,push);
    // Rotate into the footprint before resolving a rounded contact.
    const contacts = z > 54 ? tops : z < -50 ? barriers : [];
    for (const hull of contacts) {
      const { origin: [ox, , oz], axes: [a, , b], bounds: q } = hull;
      if (contacts === tops && game.altitude >= lip(hull)) continue;
      if (Math.abs(x - ox) > 4.5 || Math.abs(z - oz) > 4.5) continue;
      const u = clamp((x - ox) * a[0] + (z - oz) * a[2], q[0], q[3]);
      const v = clamp((x - ox) * b[0] + (z - oz) * b[2], q[2], q[5]);
      const prevX = x, prevZ = z;
      push(ox + u * a[0] + v * b[0], oz + u * a[2] + v * b[2], bodyRadius);
      if (contacts === tops && (x !== prevX || z !== prevZ)) climbContact = true;
    }
    // Invisible stop across the entire span, including the outboard walkway.
    // It blocks a jump around either end but is never a bullet target.
    z = Math.max(z, map.barriers[0][2]);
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
      if (x !== prevX || z !== prevZ) climbContact = true;
    }
    for (let d of map.doors) push(...closestPoint(d, x, z), 0.269);
  }
  // Never snap a player down through a crate when moving sideways under
  // a truss. Include the next step on the bevel and allow sliding along it.
  if (z>88 || (z >= 58 && game.altitude > -.1)) {
    const fits = (px,pz) =>
      Math.max(game.altitude, cargoSupport(tops,px,pz,game.altitude)) + 2.004 <= ceilingAt(px,pz) + 1e-6;
    if (!fits(x,z)) {
      if (fits(x,game.player.z)) z=game.player.z;
      else if (fits(game.player.x,z)) x=game.player.x;
      else ({x,z}=game.player);
    }
  }
  // While ascending, slide up the obstacle without spending the approach
  // velocity. Once the boots clear the edge it carries the player over it.
  if (!(climbContact && game.airborne && game.vertical > 0)) {
    if (Math.abs(x - game.player.x) < Math.abs(dx) * 0.15) game.player.vx = 0;
    if (Math.abs(z - game.player.z) < Math.abs(dz) * 0.15) game.player.vz = 0;
  }
  game.player.x = x;
  game.player.z = z;
  return wallSpeed;
}

export { EYE, hop, takeOff, verticalTick, basisCam, actorTransform, ray, move };

// Sweep the whole lying footprint in the direction of travel. The upright
// movement capsule alone would let the head and pack slide through cargo.
export function slideRoom(front, turn) {
  const {x,z,vx,vz} = game.player;
  if (!vx && !vz) return 0;
  const d = norm([vx,0,vz]);
  const angle = game.yaw + turn;
  const a = Math.sin(angle), b = -Math.cos(angle);
  let room = Infinity;
  for (const offset of [-.22,.22]) {
    for (const reach of [0,.45,.9,1.35,1.85]) {
      const along = front ? reach : -reach;
      const from = [x+a*along-b*offset,game.altitude+.34,z+b*along+a*offset];
      room = Math.min(room,ray(from,d).t-.24);
    }
  }
  return Math.max(0,room);
}

// Find room to fall in the selected direction without putting the helmet through a crate,
// wall or railing. Prefer the current facing when there is enough clearance.
export function collapseSite(front = false, preferred = 0) {
  const { x, z } = game.player;
  const under = ray([x, game.altitude + .15, z], [0, -1, 0]);
  const y = under.t < 10 ? under.point[1] : game.altitude;
  let turn = 0, best = -1;
  for (const delta of [preferred, 0, .65, -.65, 1.35, -1.35, 2, -2, Math.PI]) {
    const angle = game.yaw + delta;
    const sign = front ? 1 : -1;
    const direction = [sign * Math.sin(angle), 0, -sign * Math.cos(angle)];
    let room = Math.min(2.22, ray([x, y + .38, z], direction).t);
    const end = vadd([x, y + .38, z], direction, 1.86);
    if (ray(end, [0, -1, 0]).t > .65) room *= .25;
    if (room > best) {
      best = room;
      turn = delta;
    }
    if (room >= 2.22) break;
  }
  return { y, turn };
}

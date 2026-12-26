import { mul, step, rot, tr, trans, clamp } from '../core/math.js';
import { noise } from '../core/audio.js';
import { game } from '../core/state.js';
import { msg } from '../ui/hud.js';
import { map } from './sg1.js';
import { ray } from '../physics/movement.js';

function swing(d, k) {
  d.q = k;
  let a = d.a + k * 1.571 * d.sign;
  let p = [d.x - 0.5 * Math.cos(d.a), 0, d.z + 0.5 * Math.sin(d.a)];
  d.transform = mul(mul(tr(...p), rot(1, a)), tr(0.5, 0, 0));
  d.start = p;
  d.end = trans(d.transform, [0.5, 0, 0]);
  d.side = [Math.cos(a), 0, -Math.sin(a)];
  d.normal = [Math.sin(a), 0, Math.cos(a)];
}
function handle(d, k) {
  d.h = k;
  d.handle = mul(
    d.transform,
    mul(mul(tr(0.343, 1.38, 0), rot(2, k * Math.PI * 0.5)), tr(-0.343, -1.38, 0)),
  );
}
function setupDoors() {
  map.doors.forEach((d, i) => {
    Object.assign(d, { sign: i == 5 ? -1 : 1, t: 0, busy: false, goal: 0 });
    swing(d, 0);
    handle(d, 0);
  });
}
setupDoors();
function closestPoint(d, x, z) {
  let k = clamp((x - d.start[0]) * d.side[0] + (z - d.start[2]) * d.side[2], 0, 1);
  return [d.start[0] + k * d.side[0], d.start[2] + k * d.side[2]];
}
function interact() {
  let d = focusDoor();
  if (!d) return;
  if (d.lock) {
    noise('tap');
    msg('Дверь заперта');
    d.tryT = 0.26;
    return;
  }
  if (d.busy) return;
  game.remain = 0;
  d.busy = true;
  d.goal = d.q < 0.5 ? 1 : 0;
  d.t = 0;
  d.begin = d.q;
  noise('snap');
}
function focusDoor() {
  let best = 1.76,
    near = null;
  const { x, z } = game.player;
  const forwardX = Math.sin(game.yaw),
    forwardZ = -Math.cos(game.yaw);
  for (const d of map.doors) {
    const [px, pz] = closestPoint(d, x, z);
    const r = Math.hypot(px - x, pz - z);
    if (r >= best) continue;
    // The jamb can hide the nearest corner even when the middle of the leaf
    // is in plain view from the narrow passage beside a parked SG-1.
    const visible = (tx, tz) => {
      const dx = tx - x,
        dz = tz - z,
        length = Math.hypot(dx, dz);
      if (length < 1e-6) return true;
      if (dx * forwardX + dz * forwardZ <= 0.43 * length && r >= 0.46) return false;
      const hit = ray([x, 1.3, z], [dx / length, 0, dz / length]);
      return hit.obj === d || hit.t >= length - 0.055;
    };
    if (visible(px, pz) || visible((d.start[0] + d.end[0]) / 2, (d.start[2] + d.end[2]) / 2)) {
      near = d;
      best = r;
    }
  }
  return near;
}
function doorTick(dt) {
  for (let d of map.doors) {
    if (d.tryT > 0) {
      d.tryT = Math.max(0, d.tryT - dt);
      handle(d, 0.102 * Math.sin((Math.PI * d.tryT) / 0.26));
    }
    if (!d.busy) continue;
    let t = d.t + dt;
    if (d.t < 0.22 && t >= 0.22) noise('servo');
    let old = d.q;
    swing(d, d.begin + (d.goal - d.begin) * step(0.232, 1.02, t));
    let [x, z] = closestPoint(d, game.player.x, game.player.z);
    if (Math.hypot(x - game.player.x, z - game.player.z) < 0.252 && d.q !== old) {
      swing(d, old);
      handle(d, d.h);
      msg('Отступи от створки', 0.28);
      continue;
    }
    d.t = t;
    handle(d, step(0, 0.215, t) * (1 - step(0.978, 1.225, t)));
    if (t >= 1.23) {
      d.busy = false;
      noise('snap');
    }
  }
}

export { setupDoors, closestPoint, interact, focusDoor, doorTick };

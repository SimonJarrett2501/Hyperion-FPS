import { gateOccupied } from '../vehicles/road.js';
import { advanceGates, resetGates, switchGate } from './gates.js';
import { balance } from '../combat/balance.js';
import { speak } from '../player/dialogue.js';
import { repairTick, kitPosition } from '../player/treatment.js';
import { live } from '../player/animation.js';
import { cycleSeconds, initialAtmosphere, syncLocks, cycleTick, beginCycle } from './atmosphere.js';
import { inChamber } from './layout.js';
import { mul, step, rot, tr, trans, clamp } from '../core/math.js';
import { noise } from '../core/audio.js';
import { game } from '../core/state.js';
import { msg } from '../ui/hud.js';
import { map } from './sg1.js';
import { controlAt } from './controls.js';
import { basisCam, EYE, ray } from '../physics/movement.js';

function swing(d, k) {
  d.q = k;
  let a = d.a + k * 1.571 * d.sign;
  let p = [d.x - 0.5 * Math.cos(d.a), d.y ?? 0, d.z + 0.5 * Math.sin(d.a)];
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
  resetGates();
  game.air = initialAtmosphere();
  syncLocks(game.air, map.doors);
  map.doors.forEach((d, i) => {
    Object.assign(d, { sign: i == 5 ? -1 : 1, tryT: 0, t: 0, busy: false, goal: 0 });
    swing(d, 0);
    handle(d, 0);
  });
}
setupDoors();
function closestPoint(d, x, z) {
  let k = clamp((x - d.start[0]) * d.side[0] + (z - d.start[2]) * d.side[2], 0, 1);
  return [d.start[0] + k * d.side[0], d.start[2] + k * d.side[2]];
}
function focusPanel() {
  const { x, z } = game.player;
  return controlAt(
    [x, EYE - live.crouch * .318 + game.altitude, z],
    basisCam(game.yaw,game.pitch)[1],
    game.shotRay,
  );
}
function lockHint(d) {
  if (!d.airlock) return 'Заперто';
  return inChamber(game.player.x, game.player.z)
    ? 'Выровняй давление на панели'
    : 'Вызови шлюз кнопкой у двери';
}
export function focusKit() {
  const {x,z} = game.player;
  const y = EYE - live.crouch * .318 + game.altitude;
  if (Math.hypot(x-kitPosition[12], y-kitPosition[13], z-kitPosition[14]) > 1.86) return false;
  return !!game.shotRay([x,y,z], basisCam(game.yaw, game.pitch)[1], 1.86).object?.repairKit;
}
function interact() {
  if (focusKit()) {
    if (game.vitals.armour >= balance.armour) msg('Броня в норме');
    else {
      game.repairTime = 0;
      game.remain = 0;
    }
    return;
  }
  const control = focusPanel();
  if (control) {
    game.remain = 0;
    const accepted = control.gate ? switchGate(control.gate,game.player,noise,gateOccupied(game.truck,control.gate)) : beginCycle(game.air, map.doors, control.type);
    game.air.press = { control, time: game.time, accepted };
    noise(accepted ? 'button-granted' : 'button-denied', 1, control.center);
    return;
  }
  let d = focusDoor();
  if (!d) return;
  if (d.lock) {
    noise('door-handle-blocked');
    speak(game, 'locked');
    msg(d.airlock ? lockHint(d) : 'Дверь заперта');
    d.tryT = 0.26;
    return;
  }
  if (d.busy) return;
  game.remain = 0;
  d.busy = true;
  d.goal = d.q < 0.5 ? 1 : 0;
  d.t = 0;
  d.begin = d.q;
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
      const hit = ray([x, (d.y ?? 0) + 1.3, z], [dx / length, 0, dz / length]);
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
  advanceGates(dt,game.player,g=>gateOccupied(game.truck,g));
  if (game.repairTime != null && repairTick(game,dt,focusKit(),noise)) {
    msg('Броня восстановлена');
    speak(game, 'repair');
  }
  const before = game.air.remaining;
  cycleTick(game.air, map.doors, game.player.x, game.player.z, dt);
  if (before === cycleSeconds && game.air.cycling && game.air.remaining < before) noise('airlock');
  for (let d of map.doors) {
    if (d.tryT > 0) {
      d.tryT = Math.max(0, d.tryT - dt);
      handle(d, 0.102 * Math.sin((Math.PI * d.tryT) / 0.26));
    }
    if (!d.busy) continue;
    let t = d.t + dt;
    if (d.t === 0 && t > 0) noise('door-handle-open');
    let old = d.q;
    swing(d, d.begin + (d.goal - d.begin) * step(0.232, 1.02, t));
    let [x, z] = closestPoint(d, game.player.x, game.player.z);
    if (Math.hypot(x - game.player.x, z - game.player.z) < 0.252 && d.q !== old) {
      swing(d, old);
      handle(d, d.h);
      msg('Отступи от створки', 0.28);
      continue;
    }
    if (d.t < 0.232 && t >= 0.232) noise('door-operated');
    if (d.t < 0.978 && t >= 0.978) noise('door-handle-close');
    d.t = t;
    handle(d, step(0, 0.215, t) * (1 - step(0.978, 1.225, t)));
    if (t >= 1.23) d.busy = false;
  }
}

export { setupDoors, closestPoint, interact, focusDoor, focusPanel, lockHint, doorTick };

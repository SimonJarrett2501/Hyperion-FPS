import { clamp, step, invQ, qmul, axis, iq, Z, local, trans, vadd, diff } from '../core/math.js';
import { LIFT, RECOVERY, speeds } from '../physics/kinematics.js';

export function restingGait() {
  return {
    move: 0,
    run: 0,
    phase: 0,
    crouch: 0,
    turn: 0,
    strafe: 0,
    back: 0,
    air: 0,
    jump: 0,
    compression: 0,
  };
}

// +X points to the soldier's left in the GLB. Derive the gait from momentum
// after collision response, including while braking or rotating the camera.
export function direction({ vx, vz }, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const left = -vx * c - vz * s,
    forward = vx * s - vz * c;
  const angle = (Math.atan2(left, Math.abs(forward)) * 180) / Math.PI;
  const side = step(45, 85, Math.abs(angle));
  return {
    back: +(forward < 0),
    strafe: side * Math.sign(left),
    turn: clamp(angle, -45, 45) * (forward < 0 ? -1 : 1) * (1 - side),
  };
}

export function advanceGait(gait, state, dt) {
  const approach = (v, to, rate) => v + clamp(to - v, -dt * rate, dt * rate);
  const { airborne, player, moving, aimLock, model } = state;
  // Freeze the last planted pose for takeoff. Only gravity advances the jump.
  gait.air = approach(gait.air, +airborne, airborne ? 7 : 6);
  if (airborne) {
    const phase = clamp(0.5 - (0.255 * state.vertical) / LIFT, 0.245, 0.785);
    gait.jump = gait.jump ? approach(gait.jump, phase, 1.6) : phase;
    gait.compression = 0;
    return;
  }
  gait.jump = gait.air ? approach(gait.jump, 0.765, 1.8) : 0;
  const t = 1 - state.recovery / RECOVERY;
  gait.compression = state.recovery ? state.impact * Math.sin(Math.PI * t) ** 2 : 0;
  const speed = Math.hypot(player.vx, player.vz);
  if (moving) {
    const target = direction(player, state.yaw);
    if (!gait.move) {
      gait.phase = target.strafe > 0 ? 0.5 : 0;
      Object.assign(gait, target);
    } else {
      gait.back = approach(gait.back, target.back, 6);
      gait.strafe = approach(gait.strafe, target.strafe, 7);
      gait.turn = approach(gait.turn, target.turn, 320);
    }
  }
  gait.move = approach(gait.move, +moving, 5);
  const low = state.locomotion === 'duck';
  const running = aimLock || low ? 0 : step(speeds.walk, speeds.run, speed);
  gait.run = approach(gait.run, running, aimLock ? 6.5 : 4);
  gait.crouch = approach(gait.crouch, +low, 1.75);
  if (!moving) return;
  const duration = (key) => {
    const side = Math.abs(gait.strafe),
      forward = key === 'Crouch' ? 'CrouchForward' : key;
    const clips = model.acts;
    const straight =
      clips[forward].duration * (1 - gait.back) + clips[key + 'Back'].duration * gait.back;
    return straight * (1 - side) + clips[key + 'Left'].duration * side;
  };
  const cycle =
    (duration('Walk') * (1 - gait.run) + duration('Run') * gait.run) * (1 - gait.crouch) +
    duration('Crouch') * gait.crouch;
  const pace = low ? speeds.duck : speeds.walk + (speeds.run - speeds.walk) * gait.run;
  gait.phase = (gait.phase + (dt * Math.min(1.15, speed / pace)) / cycle) % 1;
}

// Counter-rotate at the actual joint. Keep the spine's local attachment,
// world orientation, both hands and the rifle's aim intact.
export function turnPelvis(hips, spine, degrees) {
  if (!degrees) return;
  const old = hips.rotation || iq;
  const pivot = trans(local(hips), spine.translation || Z);
  hips.rotation = qmul(axis(1, degrees), old);
  // When the pelvis rolls, the spine socket is off the vertical turn axis.
  const shift = diff(pivot, trans(local(hips), spine.translation || Z));
  hips.translation = vadd(hips.translation || Z, shift);
  spine.rotation = qmul(invQ(hips.rotation), qmul(old, spine.rotation || iq));
}

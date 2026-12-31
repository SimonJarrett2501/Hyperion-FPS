import { jumpHeightScale, legsImpaired, strideScale } from '../player/wounds.js';
import { critical, stamina, limitedSprint, drainStamina, jumpCost } from '../player/treatment.js';
import { sprintLimit } from '../levels/atmosphere.js';
import { roof, windshield } from './sg1.js';

// Metres and seconds. Turning in flight rotates momentum, never adds to it.
export const GRAVITY = 3.71;
export const LIFT = Math.sqrt(2 * GRAVITY * 1.99);
export const RECOVERY = 0.32;
const AIR_TURN = Math.PI / 20; // 9°/s at full lateral input
export const speeds = { duck: 1.43, aim: 2.06, walk: 2.94, run: 6.25 };

export const canSprint = state => !legsImpaired(state) && !state.treatment && !(state.air?.exposure >= sprintLimit) &&
  !critical(state) && (!limitedSprint(state) || (!state.exhausted && stamina(state) > 0));

export function wishDirection({ keys, yaw }) {
  const side = +!!keys.KeyD - +!!keys.KeyA;
  const forward = +!!keys.KeyW - +!!keys.KeyS;
  const length = Math.hypot(side, forward);
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const x = (side * c + forward * s) / Math.max(1, length);
  const z = (side * s - forward * c) / Math.max(1, length);
  return { x, z, length };
}

export function steer(state, dt, aim, low, cars = []) {
  const { player, keys } = state;
  const { x, z, length } = wishDirection(state);
  const { vx, vz } = player;
  const stride = strideScale(state);

  if (state.airborne) {
    const speed = Math.hypot(vx, vz);
    if (!length) return;
    // A standing jump against the truck has no approach velocity. Let the
    // suit pull toward the nose or windshield only on the way up.
    if (
      state.vertical > 0 &&
      vx <= 0 &&
      speed < speeds.walk * stride &&
      x < -0.55 &&
      cars.some(
        ([cx, cz]) =>
          Math.abs(player.z - cz) < 1.4 &&
          player.x - cx >= windshield &&
          player.x - cx <= 4.65 &&
          state.altitude < roof,
      )
    ) {
      const top = (aim ? speeds.aim : speeds.walk) * stride;
      const pull = Math.min(-x * top, Math.sqrt(Math.max(0, top * top - vz * vz)));
      player.vx = Math.min(vx, -pull);
      return;
    }
    if (!speed) return;
    const correction = (vx * z - vz * x) / speed;
    const turn = correction * AIR_TURN * dt;
    player.vx = vx * Math.cos(turn) - vz * Math.sin(turn);
    player.vz = vz * Math.cos(turn) + vx * Math.sin(turn);
    return;
  }

  const fatigue = !canSprint(state);
  const sprint = !fatigue && (keys.ShiftLeft || keys.ShiftRight);
  const top = (low ? speeds.duck : aim ? speeds.aim : sprint ? speeds.run : speeds.walk) * stride;
  const dx = top * x - vx,
    dz = top * z - vz;
  // Boots regain traction over the first planted step.
  const traction = 1 - (0.45 * state.recovery) / RECOVERY;
  const f = Math.min(1, ((length ? 19 : 15) * traction * dt) / (Math.hypot(dx, dz) || 1));
  player.vx += dx * f;
  player.vz += dz * f;
  const speed = Math.hypot(player.vx, player.vz);
  if ((aim || fatigue) && speed > top && !state.recovery) {
    player.vx *= top / speed;
    player.vz *= top / speed;
  }
}

export function launch(state) {
  if (state.airborne || state.recovery > 0) return;
  const cost = jumpCost(state);
  if (stamina(state) + 1e-8 < cost) return;
  drainStamina(state, cost);
  state.airborne = true;
  // Height is proportional to the square of the takeoff speed.
  state.vertical = LIFT * Math.sqrt(jumpHeightScale(state) * (state.treatment ? .5 : 1));
}

// floor and ceiling are the lower and upper limits for the character's feet.
// Return the impact speed once, on the step at which contact is restored.
export function integrateHeight(state, dt, floor, ceiling) {
  state.recovery = Math.max(0, state.recovery - dt);
  if (!state.airborne && state.altitude - floor > 0.14) {
    state.airborne = true;
    state.vertical = 0;
    state.recovery = 0;
  }
  if (!state.airborne) {
    state.altitude = floor;
    return 0;
  }
  // Exact apex even when it lies between two integration ticks.
  const t = Math.min(dt,Math.max(0,state.vertical/GRAVITY));
  state.apex = Math.max(state.apex ?? state.altitude,
    Math.min(ceiling,state.altitude+state.vertical*t-.5*GRAVITY*t*t));
  state.altitude += state.vertical * dt - 0.5 * GRAVITY * dt * dt;
  state.vertical -= GRAVITY * dt;
  if (state.altitude >= ceiling) {
    state.altitude = ceiling;
    state.vertical = Math.min(0, state.vertical);
  }
  if (state.altitude <= floor + 0.0001 && state.vertical <= 0) {
    const impact = -state.vertical;
    state.airborne = false;
    state.altitude = floor;
    state.vertical = 0;
    state.recovery = RECOVERY;
    state.impact = Math.min(1, impact / LIFT);
    return impact;
  }
  return 0;
}

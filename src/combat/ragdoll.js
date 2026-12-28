import { vadd, diff, dot, clamp } from '../core/math.js';
import { ground } from './arena.js';
import { GRAVITY } from '../physics/kinematics.js';
import { dress, radius } from './rig.js';

// Use the same step for projections and velocity recovery even when the
// frame loop hands us a fraction of a millisecond left over after a tick.
const step = 1 / 120;
const rifle = ['gun', 'tip', 'sight', 'stock'];
const core = ['pelvis', 'neck', 'leftHip', 'rightHip', 'leftShoulder', 'rightShoulder'];

function island(points, keys, weapon) {
  const links = [];
  const length = (a, b) => Math.hypot(...diff(points[a], points[b]));
  function brace(a, b, lo = 0, hi = lo) {
    const d = length(a, b);
    links.push([a, b, Math.max(0, d - lo), d + hi]);
  }
  const rigid = weapon ? rifle : core;
  rigid.forEach((a, i) => rigid.slice(i + 1).forEach((b) => brace(a, b)));
  if (!weapon) {
    brace('neck', 'skull');
    brace('pelvis', 'skull', 0.035, 0.018);
    for (const s of ['left', 'right']) {
      brace(s + 'Shoulder', 'skull', 0.015);
      for (const [a, b, c] of [
        ['Shoulder', 'Elbow', 'Hand'],
        ['Hip', 'Knee', 'Foot'],
      ]) {
        const root = s + a,
          joint = s + b,
          end = s + c;
        brace(root, joint);
        brace(joint, end);
        // Bound flexion relative to the last pose, including crouches and rolls.
        // The end-to-end distance also stops the joint going through straight.
        const reach = length(root, joint) + length(joint, end);
        const span = length(root, end);
        const arm = a === 'Shoulder';
        links.push([
          root,
          end,
          Math.max(span - (arm ? 0.16 : 0.24), Math.min(span, reach * 0.48)),
          Math.max(span, Math.min(reach - 0.006, span + (arm ? 0.2 : 0.25))),
        ]);
      }
      // Restrict shoulder and thigh rotation relative to the torso.
      brace(s + 'Hip', s + 'Elbow', 0.17, 0.17);
      brace(s + 'Shoulder', s + 'Knee', 0.21, 0.15);
      brace('pelvis', s + 'Hand', 0.27, 0.18);
    }
    brace('leftKnee', 'rightKnee', 0.13, 0.19);
    brace('leftFoot', 'rightFoot', 0.28, 0.32);
  }
  return { keys, links, weapon, still: 0, asleep: false };
}

export function collapse(e, direction, bone) {
  e.dead = true;
  e.flash = e.burst = 0;
  const p = e.points;
  const body = Object.keys(p).filter((k) => !rifle.includes(k));
  const velocity = {};
  const carry = Math.min(0.42, 2.5 / (Math.hypot(e.vx, e.vz) || 1));
  for (const key in p) {
    const impulse =
      key === bone ? 1.55 : key.endsWith('Foot') ? 0.04 : rifle.includes(key) ? 0.32 : 0.5;
    velocity[key] = vadd([e.vx * carry, Math.min(0, e.vy || 0), e.vz * carry], direction, impulse);
  }
  e.physics = {
    velocity,
    age: 0,
    remainder: 0,
    asleep: false,
    islands: [island(p, body, false), island(p, rifle, true)],
  };
}

function solve(e, arena, part) {
  const { keys, links, weapon } = part;
  const p = e.points,
    velocity = e.physics.velocity;
  const old = {};
  let energy = 0;
  for (const k of keys) {
    old[k] = p[k];
    velocity[k][1] -= GRAVITY * step;
    energy += dot(velocity[k], velocity[k]);
    p[k] = vadd(p[k], velocity[k], step);
  }
  const hits = new Set();
  for (let i = 0; i < 8; i++) {
    for (const [a, b, min, max] of links) {
      const d = diff(p[b], p[a]),
        n = Math.sqrt(dot(d, d));
      if (n < 1e-6 || (n >= min && n <= max)) continue;
      const k = (0.5 * (n - clamp(n, min, max))) / n;
      for (let j = 0; j < 3; j++) {
        p[a][j] += k * d[j];
        p[b][j] -= k * d[j];
      }
    }
    for (const key of keys) {
      const v = p[key],
        r = radius(key);
      const pt = { x: v[0], z: v[2] };
      const floor = arena.surface(pt.x, pt.z, v[1] - r);
      if (floor === ground) arena.confine(pt, r);
      v[0] = pt.x;
      v[2] = pt.z;
      if (v[1] <= floor + r) {
        v[1] = floor + r;
        hits.add(key);
      }
    }
  }
  // A point pushed out of geometry must not launch the rest of the rig.
  // Limit the velocity correction and account for each island's energy
  // independently so a wedged stock can never accelerate the body.
  let after = 0;
  const mean = [0, 0, 0];
  for (const key of keys) {
    const v = velocity[key];
    const contact = hits.has(key);
    const drag = Math.exp(-step * (contact ? 16 : 0.5));
    for (let j = 0; j < 3; j++) {
      const delta = (p[key][j] - old[key][j]) / step;
      v[j] = clamp(delta, Math.min(0, v[j]) - 1, Math.max(0, v[j]) + 1) * drag;
    }
    if (contact) v[1] = 0;
    else v[1] = Math.min(v[1], weapon ? 0.25 : 0.65);
    after += dot(v, v);
    for (let j = 0; j < 3; j++) mean[j] += v[j] / keys.length;
  }
  const scale = after > energy ? Math.sqrt(energy / after) : 1;
  // Dampen relative motion, leaving the downward motion of the whole
  // skeleton intact. A falling rifle and a grounded torso sleep separately.
  const damping = 1 - Math.exp(-step * (hits.size ? 2.15 : 1.5));
  let peak = 0;
  for (const key of keys) {
    const v = velocity[key];
    for (let j = 0; j < 3; j++) v[j] = scale * (v[j] + (mean[j] - v[j]) * damping);
    if (hits.has(key)) v[1] = 0;
    peak = Math.max(peak, dot(v, v));
  }
  part.still = hits.size && peak < 0.0064 ? part.still + step : 0;
  if (part.still >= 0.22) {
    for (const key of keys) velocity[key].fill(0);
    part.asleep = true;
  }
}

export function simulate(e, arena, dt) {
  const state = e.physics;
  if (state.asleep || dt <= 0) return;
  state.remainder += dt;
  if (state.remainder < step) return;
  while (state.remainder + 1e-10 >= step && !state.asleep) {
    state.remainder -= step;
    state.age += step;
    for (const part of state.islands) if (!part.asleep) solve(e, arena, part);
    state.asleep = state.islands.every((part) => part.asleep);
  }
  dress(e);
}

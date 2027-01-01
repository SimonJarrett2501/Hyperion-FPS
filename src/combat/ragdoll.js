import { vadd, diff, dot, clamp } from '../core/math.js';
import { hitMotion, hitVelocity } from './hitReaction.js';
import { selfContact } from './selfContact.js';
import { ground } from './arena.js';
import { dampNeck, limitJoints } from '../physics/joints.js';
import { GRAVITY } from '../physics/kinematics.js';
import { dress, radius } from './rig.js';

// Use the same step for projections and velocity recovery even when the
// frame loop hands us a fraction of a millisecond left over after a tick.
const step = 1 / 120;
const maxRise = 0.65; // m/s, including the instant the pose is released
const rifle = ['gun', 'tip', 'sight', 'stock'];
const core = ['pelvis', 'neck', 'leftHip', 'rightHip', 'leftShoulder', 'rightShoulder'];

export function island(points, keys, weapon, mounts = []) {
  const links = [],
    unfold = [];
  const length = (a, b) => Math.hypot(...diff(points[a], points[b]));
  function brace(a, b, lo = 0, hi = lo) {
    const d = length(a, b);
    links.push([a, b, Math.max(0, d - lo), d + hi]);
  }
  const rigid = weapon ? rifle : core.concat(mounts);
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
          Math.max(span, reach - 0.006),
        ]);
      }
      // Restrict shoulder and thigh rotation relative to the torso.
      links.push([s + 'Hip', s + 'Elbow', 0.26, 0.79]);
      for (const [joint, span] of [
        ['Knee', 0.87],
        ['Foot', 1.27],
      ]) {
        const a = s + 'Shoulder',
          b = s + joint;
        const d = Math.min(length(a, b), joint === 'Knee' ? 0.66 : 0.77);
        const limit = [a, b, d, 1.55];
        links.push(limit);
        unfold.push({ limit, d, span });
      }
      links.push(['pelvis', s + 'Hand', 0.27, 0.99]);
    }
    links.push(['leftKnee', 'rightKnee', 0.235, 0.525]);
    links.push(['leftFoot', 'rightFoot', 0.26, 0.72]);
  }
  const neckLength = weapon ? 0 : length('neck','skull');
  return { keys, links, unfold, weapon, neckLength, relax: 0, still: 0, asleep: false };
}

export function collapse(e, direction, bone, point = e.points[bone]) {
  e.dead = true;
  e.flash = e.burst = 0;
  const p = e.points;
  const body = Object.keys(p).filter((k) => !rifle.includes(k));
  const velocity = {};
  const carry = Math.min(0.42, 2.5 / (Math.hypot(e.vx, e.vz) || 1));
  const drift = [e.vx * carry, Math.min(0, e.vy || 0), e.vz * carry];
  const shot = hitMotion(p,point,direction,bone);
  for (const key of body) {
    velocity[key] = vadd(drift,hitVelocity(shot,p,key));
    if (e.reaction) velocity[key] = vadd(velocity[key],hitVelocity(e.reaction,p,key));
  }
  for (const key of rifle) {
    velocity[key] = vadd(drift,direction,.32);
    if (e.reaction) velocity[key] = vadd(velocity[key],hitVelocity(e.reaction,p,'rightHand'));
  }
  for (const key of body) velocity[key][1] = Math.min(maxRise,velocity[key][1]);
  e.reaction = null;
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
  if (!weapon) dampNeck(velocity.skull, velocity.neck);
  const old = {};
  let energy = 0;
  for (const k of keys) {
    old[k] = p[k];
    velocity[k][1] -= GRAVITY * step;
    energy += dot(velocity[k], velocity[k]);
    p[k] = vadd(p[k], velocity[k], step);
  }
  if (!weapon) {
    const u = part.relax;
    for (const { limit, d, span } of part.unfold) limit[2] = d + u * (span - d);
  }
  const hits = new Set();
  for (let i = 0; i < 8; i++) {
    if (!weapon && (i === 0 || i === 4))
      selfContact(p, Math.max(0, 1 - Math.abs(p.pelvis[1] - p.neck[1]) * 1.8) * part.relax);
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
    if (!weapon) limitJoints(p, part.neckLength);
    for (const key of keys) {
      const v = p[key],
        r = e.radii?.[key] ?? radius(key);
      const pt = { x: v[0], z: v[2] };
      const floor = arena.surface(pt.x, pt.z, v[1] - r);
      if (arena.contact) arena.contact(pt,r,v[1]);
      else if (floor === ground) arena.confine(pt, r);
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
    else v[1] = Math.min(v[1], weapon ? 0.25 : maxRise);
    after += dot(v, v);
    for (let j = 0; j < 3; j++) mean[j] += v[j] / keys.length;
  }
  // Extra friction once the torso and several limbs are down keeps
  // small contact corrections from turning into a persistent slide.
  const supported =
    !weapon &&
    part.relax === 1 &&
    hits.size >= 5 &&
    Math.abs(p.neck[1] - p.pelvis[1]) < 0.18 &&
    (hits.has('pelvis') || hits.has('neck'));
  const scale = (after > energy ? Math.sqrt(energy / after) : 1) * (supported ? 0.75 : 1);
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
  // If both boots are still supporting an upright torso, buckle at the
  // knees. A small lateral lean lets gravity carry it clear of the wall.
  if (!weapon && hits.size && e.physics.age > 0.6 && p.neck[1] - p.pelvis[1] > 0.46) {
    const side = diff(p.leftShoulder, p.rightShoulder);
    for (const k of ['neck', 'leftShoulder', 'rightShoulder', 'skull']) {
      velocity[k][0] += side[0] * step * 3;
      velocity[k][2] += side[2] * step * 3;
    }
  }
  if (
    !weapon &&
    (part.relax ||
      core.some((k) => hits.has(k)) ||
      hits.has('skull') ||
      hits.has('leftElbow') ||
      hits.has('rightElbow'))
  ) {
    part.relax = Math.min(1, part.relax + step * 0.94);
  }
  part.still = hits.size && (weapon || part.relax >= 1) && peak < 0.0064 ? part.still + step : 0;
  if (part.still >= 0.22) {
    for (const key of keys) velocity[key].fill(0);
    part.asleep = true;
  }
}

export function simulatePhysics(e, arena, dt) {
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
}

export function simulate(e, arena, dt) {
  simulatePhysics(e,arena,dt);
  dress(e);
}

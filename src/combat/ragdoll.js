import { vadd, diff, dot } from '../core/math.js';
import { ground } from './arena.js';
import { GRAVITY } from '../physics/kinematics.js';
import { dress, radius } from './rig.js';

// Constraint lengths come from the final animated pose. Keep torso and hip
// frames rigid, but let the extremities swing independently in Mars gravity.
export function collapse(e, direction, bone) {
  e.dead = true;
  e.flash = e.burst = 0;
  const p = e.points;
  const links = [],
    velocity = {};
  const link = (a, b) => {
    links.push([a, b, Math.hypot(...diff(p[a], p[b])), false]);
  };
  const core = ['pelvis', 'neck', 'leftHip', 'rightHip', 'leftShoulder', 'rightShoulder'];
  core.forEach((a, i) => core.slice(i + 1).forEach((b) => link(a, b)));
  link('neck', 'skull');
  for (const s of ['left', 'right']) {
    link(s + 'Shoulder', 'skull');
    for (const [a, b, c] of [
      ['Shoulder', 'Elbow', 'Hand'],
      ['Hip', 'Knee', 'Foot'],
    ]) {
      link(s + a, s + b);
      link(s + b, s + c);
      // Limit hyperextension without freezing the bend at impact.
      links.push([
        s + a,
        s + c,
        Math.hypot(...diff(p[s + a], p[s + b])) + Math.hypot(...diff(p[s + b], p[s + c])) - 0.005,
        true,
      ]);
    }
  }
  link('gun', 'tip');
  link('gun', 'sight');
  link('sight', 'tip');
  link('gun', 'stock');
  link('stock', 'tip');
  link('sight', 'stock');
  for (const key in p) {
    const impulse = key === bone ? 3.9 : key.includes('Foot') ? 0.08 : key === 'tip' ? 1.9 : 0.78;
    velocity[key] = vadd([e.vx * 0.53, (e.vy || 0) + 0.09, e.vz * 0.53], direction, impulse);
  }
  e.physics = { links, velocity, age: 0 };
}
function solve(e, arena, dt) {
  const { velocity, links } = e.physics,
    p = e.points;
  const old = {};
  for (const k in p) {
    old[k] = p[k];
    velocity[k][1] -= GRAVITY * dt;
    p[k] = vadd(p[k], velocity[k], dt);
  }
  const hits = new Set();
  for (let i = 0; i < 7; i++) {
    for (const [a, b, len, limit] of links) {
      const d = diff(p[b], p[a]),
        n = Math.sqrt(dot(d, d));
      if (n < 0.00001 || (limit && n <= len)) continue;
      const k = ((n - len) * 0.5) / n;
      for (let j = 0; j < 3; j++) {
        p[a][j] += k * d[j];
        p[b][j] -= k * d[j];
      }
    }
    for (const key in p) {
      const v = p[key],
        r = radius(key);
      const pt = { x: v[0], z: v[2] };
      const floor = arena.surface(pt.x, pt.z, v[1] - r);
      if (floor === ground) arena.confine(pt, r);
      v[0] = pt.x;
      v[2] = pt.z;
      if (v[1] < floor + r) {
        v[1] = floor + r;
        hits.add(key);
      }
    }
  }
  let max = 0;
  for (const key in p) {
    const friction = hits.has(key) ? Math.exp(-dt * 18) : Math.exp(-dt * 0.52);
    const v = (velocity[key] = diff(p[key], old[key]).map((x) => (x * friction) / dt));
    max = Math.max(max, dot(v, v));
  }
  return max;
}
export function simulate(e, arena, dt) {
  const state = e.physics;
  if (state.asleep || dt < 1e-5) return;
  state.age += dt;
  const n = Math.ceil(dt * 100);
  for (let i = 0; i < n; i++) {
    const speed2 = solve(e, arena, dt / n);
    if (state.age > 1 && speed2 < 0.0025) state.asleep = true;
  }
  dress(e);
}

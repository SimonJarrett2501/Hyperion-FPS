import { clamp, cross, diff, dot, norm, vadd } from '../core/math.js';

const sides = [['left', 1], ['right', -1]];

// The centre joint must stay on the flexing side of the root-to-tip
// chord. Bound twist about that chord even when the limb is nearly straight.
// Split the reaction across all three points so it cannot translate the body.
function hinge(a, b, c, pole, knee, forward) {
  const axis = norm(diff(c, a));
  let normal = knee ? cross(axis, pole) : vadd(pole, axis, -dot(pole, axis));
  // A fully abducted leg or an arm aligned with its pole still has a
  // valid bend direction. Use the chest normal at this singularity.
  if (dot(normal, normal) < 1e-6) {
    normal = vadd(forward, axis, -dot(forward, axis));
    if (!knee) normal = normal.map(x => -x);
  }
  const bend = norm(normal);
  const across = cross(axis, bend);
  const offset = diff(b, a);
  const flex = dot(offset, bend), drift = dot(offset, across);
  const lift = Math.max(0, .006 - flex);
  // Knees track the pelvis. The shoulder allows more forearm rotation.
  const limit = (flex + lift) * (knee ? .14 : .85);
  const steer = clamp(drift, -limit, limit) - drift;
  if (!lift && !steer) return;
  const scale = Math.min(1, .012 / Math.hypot(lift, steer));
  for (let i = 0; i < 3; i++) {
    const move = (bend[i] * lift + across[i] * steer) * scale;
    b[i] += .68 * move;
    a[i] -= .12 * move;
    c[i] -= .56 * move;
  }
}

// Limit neck swing relative to the torso, with a weak centering spring.
const cone = Math.PI / 10;
export function limitJoints(p, neckLength) {
  const up = norm(diff(p.neck, p.pelvis));
  const hips = norm(diff(p.leftHip, p.rightHip));
  const shoulders = norm(diff(p.leftShoulder, p.rightShoulder));
  const forward = norm(cross(shoulders, up));
  for (const [s, sign] of sides) {
    hinge(p[s + 'Hip'], p[s + 'Knee'], p[s + 'Foot'], hips, true, forward);
    const pole = shoulders.map((x, i) => .75 * sign * x - up[i] - .6 * forward[i]);
    hinge(p[s + 'Shoulder'], p[s + 'Elbow'], p[s + 'Hand'], pole, false, forward);
  }
  const head = diff(p.skull, p.neck);
  const lateral = vadd(head, up, -dot(head, up));
  const radius = Math.hypot(...lateral);
  const width = Math.min(.998 * radius, Math.sin(cone) * neckLength);
  const height = Math.sqrt(neckLength ** 2 - width ** 2);
  for (let i = 0; i < 3; i++) {
    const move = clamp(height * up[i] + lateral[i] * width / (radius || 1) - head[i], -.01, .01);
    p.skull[i] += .9 * move;
    p.neck[i] -= .1 * move;
  }
}

// Dissipate relative velocity at 120 Hz without damping the fall itself.
// The upper torso takes a smaller share of the impulse than the helmet.
export function dampNeck(skull, neck) {
  for (let i = 0; i < 3; i++) {
    const relative = skull[i] - neck[i];
    skull[i] -= .12 * relative;
    neck[i] += .04 * relative;
  }
}

import {
  norm,
  cross,
  dot,
  diff,
  tr,
  mul,
  rot,
  vadd,
  mixv,
  trans,
  step,
  clamp,
} from '../core/math.js';
import { react } from './hitReaction.js';
import { balance } from './balance.js';

export const joints = {
  body: 0,
  head: 1,
  leftArm: 2,
  leftFore: 3,
  leftHand: 4,
  rightArm: 5,
  rightFore: 6,
  rightHand: 7,
  leftThigh: 8,
  leftShin: 9,
  leftBoot: 10,
  rightThigh: 11,
  rightShin: 12,
  rightBoot: 13,
  weapon: 14,
};
const scale = balance.height / 1.806;
const sides = [
  ['left', 1],
  ['right', -1],
];
function frame(p, up, right) {
  const y = norm(up);
  let z = cross(right, y);
  if (dot(z, z) < 0.00001) z = cross([0, 0, 1], y);
  z = norm(z);
  return [...cross(y, z), 0, ...y, 0, ...z, 0, ...p, 1];
}

// Two-link joint in the plane defined by its pole, maintaining both lengths.
function hinge(a, b, pole, l, r) {
  const v = diff(b, a),
    n = norm(v);
  const d = clamp(Math.hypot(...v), Math.abs(l - r) + 0.001, l + r);
  const t = (d * d + l * l - r * r) / (2 * d);
  const bend = norm(vadd(pole, n, -dot(pole, n)));
  return vadd(vadd(a, n, t), bend, Math.sqrt(Math.max(0, l * l - t * t)));
}
export function animate(e) {
  const p = (e.points = {});
  const poles = e.reaction && {};
  const cycle = e.phase,
    run = e.stride,
    low = e.duck;
  // Cadence already follows speed. Retain a full walking step at half
  // speed instead of cutting both reach and cadence in half.
  const reach = e.patrol ? Math.min(1, run * 1.85) : run;
  const turn = e.rollProgress;
  const tuck = step(0, 0.26, turn) * (1 - step(0.72, 1, turn));
  const bob = run * 0.033 * Math.cos(2 * cycle);
  const tilt = 0.07 + run * 0.13 + low * 0.23;
  const spine = rot(0, tilt + tuck * 0.78);
  const neck = trans(spine, [0, 0.605, 0]);
  p.pelvis = [0, 0, 0];
  p.neck = neck;
  p.skull = vadd(neck, trans(rot(0, tilt + 0.7 * tuck - e.pitch * 0.55), [0, 0.152, 0]));
  const aim = mul(
    rot(1, -0.02 + 1.33 * tuck),
    rot(0, -e.pitch + (e.visible ? 0 : 0.2 * run) + 0.46 * tuck - e.recoil * 0.083),
  );
  const grip = mixv(
    vadd(neck, [-0.119, -0.155, 0.202 - 0.044 * e.recoil]),
    [-0.115, 0.292, 0.485],
    tuck,
  );
  const gun = mul(tr(...grip), aim);
  const height = 0.94 + bob - 0.34 * low - 0.11 * run - 0.065 * (reach - run);
  for (const [s, k] of sides) {
    const hip = (p[s + 'Hip'] = [k * 0.116, 0, 0]);
    const shoulder = (p[s + 'Shoulder'] = trans(spine, [k * 0.197, 0.536, 0]));
    const hand = (p[s + 'Hand'] = trans(gun, k > 0 ? [0.019, 0.045, 0.294] : [0, 0, 0]));
    const elbowPole = [k * 0.57, -1, -0.22];
    p[s + 'Elbow'] = hinge(shoulder, hand, elbowPole, 0.323, 0.292);
    const swing = k * Math.sin(cycle);
    const lift = Math.max(0, k * Math.cos(cycle));
    // Tuck in the rotating torso frame. Otherwise the foot can start a
    // lethal hit directly beside the hip, flipping the knee's bend plane.
    const ankle = (p[s + 'Foot'] = mixv(
      [
        k * 0.118 + e.lateral * reach * 0.091 * swing,
        0.104 - height + run * 0.218 * lift,
        k * 0.093 + reach * 0.329 * swing * e.forward - low * (k > 0 ? -0.168 : 0.258),
      ],
      trans(spine, [k * 0.155, -0.23, 0.235]),
      tuck,
    ));
    const kneePole = mixv([k * (0.1 + 0.31 * low), 0.04, 1], trans(spine, [k * 0.1, 0.04, 1]), tuck);
    p[s + 'Knee'] = hinge(hip, ankle, kneePole, 0.425, 0.421);
    if (poles) {
      poles[s+'Elbow'] = elbowPole;
      poles[s+'Knee'] = kneePole;
    }
  }
  const roll = mul(rot(2, tuck * 0.38), rot(0, Math.PI * 2 * turn));
  const root = mul(rot(1, e.yaw), roll);
  for (const key in p) p[key] = trans(root, p[key]).map((x) => x * scale);
  let gunRotation = mul(root, aim);
  if (poles) {
    for (const key in poles) poles[key] = trans(root,poles[key],0);
    gunRotation = mul(react(e, hinge, tuck, poles),gunRotation);
  }
  // Fit the rolling body to the floor using the lowest joint after the hit.
  let y = Infinity;
  for (const key in p) y = Math.min(y, p[key][1] - radius(key));
  const pivot = [e.x, e.y - y, e.z];
  for (const key in p) p[key] = vadd(p[key], pivot);
  p.gun = p.rightHand.slice();
  p.tip = vadd(p.gun, trans(gunRotation, [0, 0, 0.649]));
  p.stock = vadd(p.gun, trans(gunRotation, [0, 0, -0.307]));
  p.sight = vadd(p.gun, trans(gunRotation, [0, 0.101, 0]));
  dress(e);
}

export function radius(name) {
  if (name === 'skull') return 0.139 * scale;
  if (name === 'pelvis' || name === 'neck') return 0.15 * scale;
  if (name === 'tip' || name === 'sight') return 0.027;
  if (name === 'gun') return 0.122;
  if (name === 'stock') return 0.049;
  if (name.endsWith('Foot')) return 0.104 * scale;
  return (name.endsWith('Hand') ? 0.056 : 0.087) * scale;
}

// Both the animated and physical skeletons use world-space joint centres.
export function dress(e) {
  const p = e.points;
  const right = norm(diff(p.leftShoulder, p.rightShoulder));
  function bone(id, m) {
    for (let i = 0; i < 12; i++) m[i] *= scale;
    e.pose.set(m, joints[id] * 16);
  }
  bone('body', frame(p.pelvis, diff(p.neck, p.pelvis), right));
  bone('head', frame(p.neck, diff(p.skull, p.neck), right));
  for (const [s] of sides) {
    for (const [part, first, last] of [
      ['Arm', 'Shoulder', 'Elbow'],
      ['Fore', 'Elbow', 'Hand'],
      ['Thigh', 'Hip', 'Knee'],
      ['Shin', 'Knee', 'Foot'],
    ]) {
      const a = p[s + first],
        b = p[s + last];
      bone(s + part, frame(a, diff(a, b), right));
    }
    bone(s + 'Hand', frame(p[s + 'Hand'], diff(p[s + 'Elbow'], p[s + 'Hand']), right));
    bone(
      s + 'Boot',
      frame(p[s + 'Foot'], e.dead ? diff(p[s + 'Knee'], p[s + 'Foot']) : [0, 1, 0], right),
    );
  }
  const f = norm(diff(p.tip, p.gun)),
    r = norm(cross(diff(p.sight, p.gun), f));
  const gun = [...r, 0, ...cross(f, r), 0, ...f, 0, ...p.gun, 1];
  e.pose.set(gun, joints.weapon * 16);
  e.muzzle = trans(gun, [0, 0.076, 0.649]);
}

import { I, cross, diff, dot, norm, vadd, local, trans } from '../core/math.js';

// Keep the old response time, angular budget and ragdoll speed scale.
// Velocities are in world metres/s and radians/s. No assumed soldier mass.
const duration = 0.2, maxAngle = 0.19;
const push = 0.5, direct = 1.55;

export function hitMotion(p, point, dir, bone) {
  // Approximate the supported torso as a lever about the pelvis. The
  // shoulder span gives a shorter turning radius about the spine.
  const spine = diff(p.neck, p.pelvis), up = norm(spine);
  const width = diff(p.leftShoulder, p.rightShoulder);
  const moment = cross(diff(point, p.pelvis), dir);
  const axial = dot(moment, up);
  const bend = vadd(moment, up, -axial);
  const tilt = direct / dot(spine,spine);
  const omega = vadd(bend.map(x => x*tilt), up, direct*axial/dot(width,width));
  const speed = Math.hypot(...omega);
  // The pulse peaks at T/sqrt(5). Bound off-centre hits on outstretched limbs.
  const limit = maxAngle * Math.sqrt(5) / (duration * .8**2);
  return { dir: Array.from(dir), bone, omega: omega.map(x => x * Math.min(1,limit/(speed||1))), age: 0 };
}

export function advanceReaction(e, dt) {
  if (!e.reaction) return;
  e.reaction.age += dt;
  if (e.reaction.age >= duration) e.reaction = null;
}

// Run on the fresh world pose before building bone matrices and hit zones.
// The same motion carries the rifle and both grips. Refit the legs to the
// original animated foot targets so a hit cannot slide a planted boot.
export function react(e, hinge, tuck, poles) {
  const {age, dir, omega, bone} = e.reaction;
  const t = age * (1 - (age / duration)**2)**2;
  if (!t) return I;
  const p = e.points, pivot = p.pelvis;
  const angle = Math.hypot(...omega) * t;
  const q = norm(omega).map(x => x * Math.sin(angle/2));
  const rotation = local({rotation:[...q, Math.cos(angle/2)]});
  const shift = vadd(pivot, dir, push*t);
  const leg = /Knee|Foot/.test(bone);
  // Yield at the knees under a leg hit. Grounded shots cannot lift both feet.
  shift[1] = Math.min(pivot[1],shift[1]) - (leg ? push*t : 0);
  const legs = [];
  for (const side of ['left','right']) {
    const hip = p[side+'Hip'], knee = p[side+'Knee'], foot = p[side+'Foot'];
    const pole = trans(rotation,poles[side+'Knee'],0);
    legs.push({side, foot, pole, thigh: Math.hypot(...diff(knee,hip)), shin: Math.hypot(...diff(foot,knee))});
  }
  for (const key in p) p[key] = vadd(shift,trans(rotation,diff(p[key],pivot),0));
  // During a roll the boots move with the rest of the body.
  for (const {side, foot, thigh, shin} of legs) {
    const hip = p[side+'Hip'], end = p[side+'Foot'];
    for (let j=0;j<3;j++) end[j] = foot[j] + tuck*(end[j]-foot[j]);
    const reach = (thigh+shin)**2 - (hip[0]-end[0])**2 - (hip[2]-end[2])**2;
    const lower = hip[1]-end[1]-Math.sqrt(Math.max(0,reach));
    if (lower>0) for (const k in p) if (!k.endsWith('Foot')) p[k][1] -= lower;
  }
  for (const {side, pole, thigh, shin} of legs) {
    const bend = leg && bone.startsWith(side) ? vadd(pole,dir,direct*t) : pole;
    p[side+'Knee'] = hinge(p[side+'Hip'],p[side+'Foot'],bend,thigh,shin);
  }
  if (/Elbow|Hand/.test(bone)) {
    const side = bone.startsWith('left') ? 'left' : 'right';
    const a = p[side+'Shoulder'], b = p[side+'Elbow'], c = p[side+'Hand'];
    const pole = trans(rotation,poles[side+'Elbow'],0);
    p[side+'Elbow'] = hinge(a,c,vadd(pole,dir,direct*t),
      Math.hypot(...diff(b,a)),Math.hypot(...diff(c,b)));
  }
  return rotation;
}

// A second round can be lethal during the first reaction. Differentiate
// the same pulse to carry its remaining motion into the free skeleton.
export function hitVelocity(motion, p, key) {
  const {dir,omega,bone,age} = motion;
  const u2 = (age / duration)**2, gain = (1-u2)*(1-5*u2);
  const speed = key === bone ? direct : key.endsWith('Foot') ? .04 : push;
  const v = cross(omega,diff(p[key],p.pelvis));
  return dir.map((d,i) => gain*(d*speed + (key.endsWith('Foot') ? 0 : v[i])));
}

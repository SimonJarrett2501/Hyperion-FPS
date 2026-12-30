import { vadd, diff, dot, mixv, trans, norm } from '../core/math.js';
import { balance } from './balance.js';

export function freshVitals() {
  return { health: balance.health, armour: balance.armour, zones: {}, flash: 0, hit: 0 };
}
export const damageColors = ['#78b9fa', '#53f389', '#ffdf3d', '#ff8b25', '#ff333e'];
export function takeHit(vitals, zone, open) {
  const group = category(zone);
  const armour = vitals.armour;
  const exposed = zone === 'face' && open;
  const part = group === 'head' ? 'head' : zone;
  const plate = zone.endsWith('chest');
  if (armour > 0 && !exposed) {
    vitals.armour = Math.max(0, vitals.armour - balance.wear[group]);
    // The last intact point still absorbs this shot. Only wounds update Helios.
    if (plate || armour === balance.armour) return false;
  }
  // Cap the HUD colour only. A new hit on a red zone must survive an earlier dose.
  vitals.zones[part] = (vitals.zones[part] || 0) + 1;
  vitals.flash = 0.32;
  if (exposed) {
    vitals.exposedFace = true;
    vitals.zones.head = 4;
    vitals.health = 0;
    return true;
  }
  // Use the armour before this shot. Normalize the curve to 0 at full and 1 at empty.
  const wear = 1 - armour / balance.armour;
  const fraction = (balance.damageBase ** wear - 1) / (balance.damageBase - 1);
  const amount = balance.ak[plate ? 'chest' : group] * fraction;
  vitals.health = Math.max(0, vitals.health - amount);
  return true;
}
export function category(zone) {
  return zone === 'head' || zone === 'face'
    ? 'head'
    : /chest|abdomen/.test(zone)
      ? 'torso'
      : 'limb';
}

// Distance along a unit ray to a capsule with spherical caps.
function capsule(o, d, a, b, r) {
  const axis = diff(b, a),
    rel = diff(o, a);
  const len = dot(axis, axis),
    u = dot(axis, d),
    v = dot(axis, rel);
  const k = len - u * u,
    m = len * dot(rel, d) - u * v;
  const disc = m * m - k * (len * (dot(rel, rel) - r * r) - v * v);
  if (disc >= 0 && k > 1e-10) {
    const t = (-m - Math.sqrt(disc)) / k;
    if (t > 0 && v + t * u >= 0 && v + t * u <= len) return t;
  }
  let t = Infinity;
  for (const center of [a, b]) {
    const w = diff(o, center),
      s = dot(w, d),
      h = s * s - dot(w, w) + r * r;
    if (h >= 0 && -s > Math.sqrt(h)) t = Math.min(t, -s - Math.sqrt(h));
  }
  return t;
}

export function trace(zones, o, d, limit = Infinity) {
  let hit = null;
  for (const [zone, bone, a, b, r] of zones) {
    const t = capsule(o, d, a, b, r);
    if (t < limit) {
      hit = { zone, bone, t, point: vadd(o, d, t) };
      limit = t;
    }
  }
  return hit;
}

export function firstDeltaHit(enemies, origin, dir, limit) {
  let target = null,
    hit = null;
  for (const e of enemies) {
    if (e.dead) continue;
    const h = trace(deltaZones(e.points), origin, dir, limit);
    if (h) {
      limit = h.t;
      hit = h;
      target = e;
    }
  }
  return { target, hit };
}

export function deltaZones(p) {
  const zones = [
    ['head', 'skull', mixv(p.neck, p.skull, 0.35), p.skull, 0.132],
    ['chest', 'neck', mixv(p.pelvis, p.neck, 0.47), mixv(p.pelvis, p.neck, 0.81), 0.191],
    ['abdomen', 'pelvis', p.pelvis, mixv(p.pelvis, p.neck, 0.38), 0.167],
  ];
  for (const s of ['left', 'right']) {
    for (const [a, b, r] of [
      ['Hip', 'Knee', 0.105],
      ['Knee', 'Foot', 0.087],
      ['Shoulder', 'Elbow', 0.091],
      ['Elbow', 'Hand', 0.069],
    ])
      zones.push([s + b, s + b, p[s + a], p[s + b], r]);
  }
  return zones;
}

// Transform the same animated nodes that render the third-person player.
// Only the small forward capsule inside the face opening bypasses the helmet.
export function playerZones(av, body) {
  const at = (name) => trans(body, av.center(name));
  const neck = at('Neck'),
    head = at('Head'),
    eyes = mixv(at('Eye.R'), at('Eye.L'), 0.5);
  const front = norm(diff(eyes, mixv(head, neck, 0.1)));
  const zones = [
    ['face', 'head', vadd(eyes, front, -0.022), mixv(eyes, at('Respirator'), 0.82), 0.078],
    ['head', 'head', head, vadd(head, [0, 0.139, 0]), 0.129],
  ];
  const hip = at('Pelvis');
  // Follow the breastplate even when a shoulder swings out with the rifle.
  // Overlap the two halves at the sternum without covering the forearms.
  const chest = at('Chest');
  const right = norm(diff(at('UpperArm.R'), at('UpperArm.L')));
  for (const [s, k] of [
    ['right', 'R'],
    ['left', 'L'],
  ]) {
    const arm = at('UpperArm.' + k),
      elbow = at('Forearm.' + k),
      hand = at('Hand.' + k);
    const leg = at('Thigh.' + k),
      knee = at('Shin.' + k),
      foot = at('Foot.' + k);
    const low = mixv(hip, leg, 0.79);
    const high = mixv(neck, arm, 0.54);
    const mid = mixv(low, high, 0.48);
    const plate = (t) => vadd(mixv(chest, neck, t), right, k === 'R' ? 0.082 : -0.082);
    for (const [type, a, b, r] of [
      ['chest', plate(0.23), plate(0.78), 0.14],
      ['abdomen', low, mid, 0.12],
      ['upper-arm', arm, elbow, 0.098],
      ['hand', elbow, hand, 0.087],
      ['thigh', leg, mixv(leg, knee, 0.89), 0.105],
      ['shin', knee, mixv(knee, foot, 0.87), 0.09],
      ['foot', foot, at('Toe.' + k), 0.088],
    ])
      zones.push([s + '-' + type, type, a, b, r]);
    // The Hand joint is the wrist. Continue to the knuckles through the glove.
    zones.push([s + '-hand', 'palm', hand, at('Middle.' + k), .06]);
  }
  return zones;
}

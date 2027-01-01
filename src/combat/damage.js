import { vadd, diff, dot, mixv, trans, norm } from '../core/math.js';
import { balance } from './balance.js';

// Helios has one head, two chest halves, two abdominal halves and five
// limb segments per side. Half the local red threshold is the top of yellow.
const groups = {head:1, chest:2, torso:2, limb:10};
const yellowWeight = Object.entries(groups).reduce((sum,[group,count]) =>
  sum + count * balance.ak[group] * balance.redHits[group] / 2, 0);
const hpScale = (balance.health - balance.yellowReserve) / yellowWeight;
const region = id => id.endsWith('chest') ? 'chest' : category(id);
const fatal = id => id==='head' || id.endsWith('chest');

// Keep exact HUD and stamina thresholds stable across fractional hits.
function remaining(hp) {
  if (Math.abs(hp - balance.yellowReserve) < 1e-8) return balance.yellowReserve;
  return hp < 1e-8 ? 0 : hp;
}

export function freshVitals() {
  return { health: balance.health, armour: balance.armour, zones: {}, loss: {}, flash: 0, hit: 0 };
}
export const damageColors = ['#78b9fa', '#53f389', '#ffdf3d', '#ff8b25', '#ff333e'];

// Keep fractional HP even between colour changes and beyond red on a limb.
export function setWound(v, id, hp) {
  if (hp <= 1e-8) {
    delete v.loss[id];
    delete v.zones[id];
    return;
  }
  const group = region(id);
  const fraction = hp / (balance.ak[group] * balance.redHits[group] * hpScale);
  v.loss[id] = hp;
  if (fraction >= 1-1e-10) v.zones[id] = 4;
  else if (fraction > .5+1e-10) v.zones[id] = 3;
  else if (fraction > .25+1e-10) v.zones[id] = 2;
  else v.zones[id] = 1;
}

// Unlocalised causes (a fall or hypoxia) end at the station. Only surviving
// green and yellow injuries count against the reconstructed soldier's HP.
export function rebuiltVitals(previous) {
  const v = freshVitals();
  v.armour = previous.armour;
  v.marks = previous.marks;
  for (const [id, hp] of Object.entries(previous.loss ?? {})) {
    if (previous.zones[id] >= 3) continue;
    setWound(v,id,hp);
    v.health -= hp;
  }
  v.health = remaining(v.health);
  return v;
}

export function defaultLayer(zone) {
  if (zone.endsWith('chest')) return 'plate';
  if (zone.endsWith('abdomen')) return 'suit';
  return 'metal';
}

export function absorption(layer, armour) {
  const a = armour / balance.armour;
  if (layer === 'suit') return .1*a;
  // Each half of wear doubles the previous loss of protection: 25, then 50 points.
  if (layer === 'plate') return 1.25 - .25 * 4**(1-a);
  return .1 + .9*a;
}

export function takeHit(v, zone, open, layer = defaultLayer(zone)) {
  if (v.health <= 0) return false;
  if (zone === 'face' && open) {
    v.exposedFace = true;
    setWound(v,'head',balance.ak.head * balance.redHits.head * hpScale);
    v.health = 0;
    v.flash = .32;
    return true;
  }
  const group = category(zone), id = group === 'head' ? 'head' : zone;
  const passed = 1 - absorption(layer,v.armour);
  v.armour = Math.max(0, v.armour - balance.wear[group]);
  if (passed <= 0) return false;
  const hp = balance.ak[region(id)] * passed * hpScale;
  setWound(v,id,(v.loss[id] || 0) + hp);
  v.flash = .32;
  v.health = fatal(id) && v.zones[id] === 4 ? 0 : remaining(v.health-hp);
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

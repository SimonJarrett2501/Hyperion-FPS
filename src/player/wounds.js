// The HUD and hard limits use actual wounds. Continuous penalties follow the
// same levels on simulation time, without restarting the ramp on a second hit.
const effects = game => game.vitals?.effects?.zones ?? game.vitals?.zones;
export function advanceWounds(vitals, dt, healthEffect) {
  const state = vitals.effects ??= { zones: {}, health: 0 };
  if (dt <= 0) return;
  const weight = -Math.expm1(-dt / .2);
  const follow = (from, to) => {
    const value = from + (to - from) * weight;
    return Math.abs(value - to) < .0001 ? to : value;
  };
  state.health = follow(state.health, healthEffect);
  const z = state.zones;
  for (const id in vitals.zones)
    z[id] = follow(z[id] || 0, Math.min(4, vitals.zones[id]));
  for (const id in z) {
    if (vitals.zones[id]) continue;
    z[id] = follow(z[id], 0);
    if (!z[id]) delete z[id];
  }
}

// Overlapping segments in the same group use the worst visible injury.
const severity = level => Math.min(4, level || 0) / 4;

function arm(game, side) {
  const z = effects(game);
  return z ? severity(Math.max(z[side+'-upper-arm'] || 0, z[side+'-hand'] || 0)) : 0;
}

// Barely perceptible at green, with most of the separation at orange/red.
export const headWound = game => severity(effects(game)?.head) ** 2;

export function abdomenWound(game, z = game.vitals?.zones) {
  return z ? severity(Math.max(z['right-abdomen'] || 0, z['left-abdomen'] || 0)) : 0;
}

const legSegments = ['right-thigh', 'left-thigh', 'right-shin', 'left-shin', 'right-foot', 'left-foot'];

export function legWound(game, z = game.vitals?.zones) {
  let worst = 0;
  if (z) for (const id of legSegments) worst = Math.max(worst, z[id] || 0);
  return severity(worst);
}

// Count distinct HUD segments across both legs before smoothing the penalty.
export function legsImpaired(game) {
  const zones = game.vitals?.zones;
  if (!zones) return false;
  let yellow = 0;
  for (const id of legSegments) {
    if (zones[id] >= 3) return true;
    if (zones[id] === 2 && ++yellow === 2) return true;
  }
  return false;
}

// The right hand holds the grip, the left supports the fore-end.
export const aimDurationScale = game => 1 + arm(game, 'right');
export const automaticRecoil = game => 1 + 3 * arm(game, 'right') + .25 * arm(game, 'left');
export const strideScale = game => 1 - .35 * legWound(game, effects(game));
export function jumpHeightScale(game) {
  const z = effects(game);
  const legs = legsImpaired(game) ? legWound(game, z) : 0;
  return (1 - .30 * abdomenWound(game, z)) * (1 - .40 * legs);
}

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

export function legWound(game, z = game.vitals?.zones) {
  return z ? severity(Math.max(z['right-thigh'] || 0, z['left-thigh'] || 0,
    z['right-shin'] || 0, z['left-shin'] || 0, z['right-foot'] || 0, z['left-foot'] || 0)) : 0;
}

// The right hand holds the grip, the left supports the fore-end.
export const aimDurationScale = game => 1 + arm(game, 'right');
export const automaticRecoil = game => 1 + 3 * arm(game, 'right') + .25 * arm(game, 'left');
export const strideScale = game => 1 - .35 * legWound(game, effects(game));
export function jumpHeightScale(game) {
  const z = effects(game);
  return (1 - .30 * abdomenWound(game, z)) * (1 - .40 * legWound(game, z));
}

// Read the live Helios zones, so healing a wound also removes its effects.
// Overlapping segments in the same group use the worst visible injury.
const severity = level => Math.min(4, level || 0) / 4;

function arm(game, side) {
  const z = game.vitals?.zones;
  return z ? severity(Math.max(z[side+'-upper-arm'] || 0, z[side+'-hand'] || 0)) : 0;
}

export const headWound = game => severity(game.vitals?.zones?.head);

export function abdomenWound(game) {
  const z = game.vitals?.zones;
  return z ? severity(Math.max(z['right-abdomen'] || 0, z['left-abdomen'] || 0)) : 0;
}

export function legWound(game) {
  const z = game.vitals?.zones;
  return z ? severity(Math.max(z['right-thigh'] || 0, z['left-thigh'] || 0,
    z['right-shin'] || 0, z['left-shin'] || 0, z['right-foot'] || 0, z['left-foot'] || 0)) : 0;
}

// The right hand holds the grip, the left supports the fore-end.
export const aimDurationScale = game => 1 + arm(game, 'right');
export const automaticRecoil = game => 1 + 3 * arm(game, 'right') + .25 * arm(game, 'left');
export const strideScale = game => 1 - .35 * legWound(game);
export const jumpHeightScale = game => (1 - .30 * abdomenWound(game)) * (1 - .40 * legWound(game));

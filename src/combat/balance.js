// Game tuning. Distances in metres, times in seconds.
export const balance = {
  count: 6,
  health: 100,
  armour: 100,
  deltaFraction: 0.25,
  height: 1.88,
  speed: 5.75,
  spacing: 1.15,
  // Metres down the ramp, in a low stance, and low alongside cover.
  sight: { upright: 52, crouched: 23, concealed: 7, halfAngle: (58 * Math.PI) / 180 },
  attackRange: 8,
  burstInterval: 0.115,
  reaction: 0.75,
  spread: 0.05,
  crouchedSpread: 0.035,
  crouchRange: 8,
  flybyRadius: 1.35,
  rpk: { head: 32, torso: 17, limb: 13 },
  ak: { head: 32, torso: 18, limb: 12 },
  wear: { head: 14, torso: 10, limb: 6 },
  protectedFraction: 0.5,
};

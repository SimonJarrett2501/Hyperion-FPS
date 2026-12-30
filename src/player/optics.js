import { step } from '../core/math.js';

// Sample from input timestamps. The simulation's catch-up cap must not stretch the lens travel.
export const travelMs = 1200;
export function resetZoom(s) {
  s.zoomHeld = false;
  s.zoomFrom = s.zoomStart = 0;
  s.magnification = 1;
}
function travel(s, now) {
  const elapsed = Math.max(0, now - s.zoomStart) / travelMs;
  return Math.min(1, Math.max(0, s.zoomFrom + (s.zoomHeld ? elapsed : -elapsed)));
}
export function setZoom(s, down, now) {
  if (s.open || s.zoomHeld === down) return false;
  s.zoomFrom = s.third ? 0 : travel(s, now);
  s.zoomStart = now;
  s.zoomHeld = down;
  return true;
}
export function sampleZoom(s, now) {
  const f = s.open || s.third ? 0 : travel(s, now);
  return 1 + 3 * f * f * (3 - 2 * f);
}
export function lensFov(degrees, magnification) {
  // Scale the focal length so the image scale is exact, including when aiming.
  return Math.atan(Math.tan(degrees * Math.PI / 360) / magnification) * 360 / Math.PI;
}

export function aimBlend(game) {
  return game.mode === 'Aim'
    ? step(0, 0.55, game.clock)
    : game.mode === 'Lower'
      ? 1 - step(0, 0.55, game.clock)
      : +(game.mode === 'Single' || game.mode === 'Aimed');
}

// Keep the projected lock radius, moving eye and rendered lens in sync.
export function sightView(game,live,eyeHeight,motion,ad = aimBlend(game)) {
  const fovShift =
    game.air.vision * (4.69 * Math.sin(1.95 * live.life) + 2.08 * Math.sin(2.72 * live.life));
  const eyeY = eyeHeight - 0.318 * live.crouch + game.altitude,
    groundMove = live.move * (1 - live.air),
    bob =
      -0.045 * live.compression +
      groundMove *
        (0.016 + 0.015 * live.run) *
        (1 - ad * 0.86) *
        Math.sin(live.phase * 4 * Math.PI);
  const eye = [game.player.x, eyeY + bob - (motion?.drop || 0), game.player.z];
  const pitchOffset = game.kick*.016 + (motion?.pitch || 0);
  const fov = lensFov((game.third ? 66 : 68 - 21*ad) + fovShift,game.magnification);
  return {eye, pitchOffset, fov, eyeY, bob, groundMove, fovShift};
}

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

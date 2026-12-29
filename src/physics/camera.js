import { diff, norm, vadd } from '../core/math.js';

// Sweep the centre and the four corners of the lens toward the desired eye.
// At 64° vertical FOV the 25 mm near plane has a half-height below 16 mm.
// Pad the aperture for grazing walls, and stop short of any transverse hit.
export function clearLens(trace, focus, eye, right, up, aspect) {
  const delta = diff(eye, focus);
  const direction = norm(delta);
  let distance = Math.hypot(...delta);
  const limit = distance + .12;
  for (const [x, y] of [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const from = vadd(vadd(focus, right, x * (.02 * aspect + .03)), up, y * .05);
    distance = Math.min(distance, trace(from, direction, limit).t - .12);
  }
  return vadd(focus, direction, Math.max(.001, distance));
}

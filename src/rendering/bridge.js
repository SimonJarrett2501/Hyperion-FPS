import { inView } from './visibility.js';

// Render-only continuation of the north bridge. The last authored pier
// is at -93.61 m. Pair the bays so that the diagonal braces alternate.
export const pitch = 12.79;
export const repeatLength = 2 * pitch;
export const pairs = 10;
export const fadeEnd = 335;
const lastPier = -93.61;

export function bridgeVisibility(endZ, door) {
  const bounds = [-15.4, -44, lastPier - pairs * repeatLength - 2.6, 15.4, 7.1, endZ];
  // Even when both leaves are shut, their windows line up with the walkway.
  // Project the widest part of the extension back through the outer opening.
  const left = door.x - 0.51,
    right = door.x + 0.51;
  const opening = [left, 0, door.z, right, 2.26, door.z];
  return (pv, eye) => {
    if (eye[2] > door.z) {
      const t = (eye[2] - door.z) / (door.z - endZ);
      if (eye[0] < left + (left - bounds[3]) * t || eye[0] > right + (right - bounds[0]) * t)
        return false;
      if (!inView(pv, opening)) return false;
    }
    return inView(pv, bounds);
  };
}

export function bridgeMesh(endZ) {
  const vertices = [];
  // Same vertex layout and directional bake as the exterior, no lightmap.
  function quad(a, b, c, d, normal, rgb, kind = 3) {
    const [x, y, z] = normal;
    const light = kind === 5 ? 1 : 0.85 + 0.26 * y + 0.14 * x - 0.12 * z;
    const tint = [(rgb >> 16) * 1.16, ((rgb >> 8) & 255) * 1.02, (rgb & 255) * 0.93];
    const color = tint.map((v) => (light * v) / 255);
    for (const point of [a, b, c, a, c, d])
      vertices.push(...point, x, y, z, 0, 0, kind, ...color, -1, -1);
  }
  const face = (l, r, b, t, z, color, kind) =>
    quad([l, b, z], [r, b, z], [r, t, z], [l, t, z], [0, 0, 1], color, kind);
  const strip = (l, r, y, z, w, color, kind, up = 1) =>
    quad([l, y, z], [r, y, z], [r, y, w], [l, y, w], [0, up, 0], color, kind);
  const side = (x, sign, y, h, z, w, color, kind, lift = 0) =>
    quad(
      [x, y, z],
      [x, y + h, z],
      [x, y + h + lift, w],
      [x, y + lift, w],
      [sign, 0, 0],
      color,
      kind,
    );

  // A continuous deck. Lane paint is evaluated in world space in the shader.
  const u = endZ,
    v = u - repeatLength;
  strip(-5.62, 5.62, 0, u, v, 0x8a8176, 0);
  strip(-5.94, 5.94, -1.068, u, v, 0x8a8176, 0, -1);
  for (const s of [-1, 1]) {
    strip(s * 5.62, s * 5.94, 0.079, u, v, 0x3e474f);
    side(s * 5.62, -s, 0, 0.079, u, v, 0x3e474f);
    side(s * 5.94, s, -1.068, 1.147, u, v, 0x3e474f);
    // Past the broken span, the grating and handrails narrow to a few pixels.
    const rail = -11.1875 + s * 0.959;
    side(rail, s, -0.38, 0.41, u, v, 0x3e474f);
    side(rail, s, 1.095, 0.082, u, v, 0xd8a635);
    side(rail, s, 0.54, 0.06, u, v, 0x555960);
    for (let j = 0; j < 14; ++j) {
      const z = u - ((j + 0.5) * repeatLength) / 14;
      face(rail - 0.031, rail + 0.031, 0.03, 1.095, z, 0x3e474f);
    }
  }
  strip(-12.1875, -10.1875, 0, u, v, 0x9a9d98, 16);

  for (let j = 0; j < 2; ++j) {
    const near = lastPier - j * pitch;
    const z = near - pitch;
    face(-14.96, 14.96, -2.931, -1.199, z + 0.798, 0x5d5853);
    for (const x of [-13.73, -7.396, 7.396, 13.73]) {
      // Only the camera-facing half of each chamfered pier can be seen.
      const front = z + 2.44,
        rear = z - 2.44;
      face(x - 1.116, x + 1.116, -44, 7.09, front, 0x5c5754, 0);
      face(x - 1.54, x + 1.54, 5.97, 6.85, z + 2.55, 0x494347);
      for (const s of [-1, 1]) {
        const a = x + s * 1.116,
          b = x + s * 1.479;
        quad(
          [a, -44, front],
          [b, -44, front - 0.363],
          [b, 7.09, front - 0.363],
          [a, 7.09, front],
          [s * Math.SQRT1_2, 0, Math.SQRT1_2],
          0x5c5754,
          0,
        );
        side(b, s, -44, 51.09, front - 0.363, rear, 0x5c5754, 0);
        side(x + s * 1.54, s, 5.97, 0.88, z + 2.55, z - 2.55, 0x494347);
        face(x + s * 1.095 - 0.15, x + s * 1.095 + 0.15, 4.53, 4.72, z + 2.623, 0xff7833, 5);
        face(x + s * 1.233 - 0.067, x + s * 1.233 + 0.067, 0.487, 3.223, z + 2.531, 0xbd8332, 4);
      }
      // Ties and braces terminate inside the piers. Omit hidden end caps.
      const a = front - 0.12,
        b = near - 2.32;
      // Elevation, brace rise and the orientation of the first bay at this tier.
      for (const [y, rise, flipped] of [
        [6.44, 0, false],
        [-1.25, 7.69, false],
        [-10.1, 8.71, true],
        [-18.6, 8.71, true],
        [-27.2, 8.71, false],
      ]) {
        for (const s of [-1, 1]) {
          side(x + s * 0.57, s, y - 0.446, 0.892, a, b, 0x514b49);
          if (!rise) continue;
          const reverse = flipped !== (j === 1);
          side(
            x + s * 0.503,
            s,
            y - 0.69,
            1.38,
            reverse ? b : a,
            reverse ? a : b,
            0x605955,
            3,
            rise,
          );
        }
        strip(x - 0.57, x + 0.57, y - 0.446, a, b, 0x514b49, 3, -1);
      }
    }
  }
  return new Float32Array(vertices);
}

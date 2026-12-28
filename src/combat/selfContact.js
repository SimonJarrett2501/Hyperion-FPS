import { clamp, diff, dot, norm } from '../core/math.js';

// Bone capsules in metres. Neighbours sharing a socket must be allowed
// to rotate into one another. Use the whole shaft for all other contacts.
const trunk = ['pelvis', 'neck', 0.182];
const head = ['neck', 'skull', 0.14];
const sides = [
  ['left', 1],
  ['right', -1],
];
const limbs = sides.flatMap(([s]) => [
  [s + 'Shoulder', s + 'Elbow', 0.095],
  [s + 'Elbow', s + 'Hand', 0.085],
  [s + 'Hip', s + 'Knee', 0.11],
  [s + 'Knee', s + 'Foot', 0.101],
]);
const pairs = [];
for (let i = 0; i < limbs.length; i++) {
  const limb = limbs[i];
  if (i % 2 === 1) pairs.push([limb, trunk]);
  pairs.push([limb, head]);
  for (let j = i + 1; j < limbs.length; j++) {
    if (limb[1] !== limbs[j][0]) pairs.push([limb, limbs[j]]);
  }
}

// Project the two closest points apart, sharing the correction across the
// endpoints by their lever arms. Cap each correction to keep impacts quiet.
function separate(p, [a, b, r], [c, d, s], side) {
  const A = p[a],
    B = p[b],
    C = p[c],
    D = p[d],
    gap = r + s;
  for (let j = 0; j < 3; j++) {
    if (
      Math.max(A[j], B[j]) + gap < Math.min(C[j], D[j]) ||
      Math.max(C[j], D[j]) + gap < Math.min(A[j], B[j])
    )
      return;
  }
  const u = diff(B, A),
    v = diff(D, C),
    w = diff(A, C);
  const uu = dot(u, u),
    vv = dot(v, v),
    uv = dot(u, v),
    uw = dot(u, w),
    vw = dot(v, w);
  const det = uu * vv - uv * uv;
  let t = det > 1e-10 ? clamp((uv * vw - vv * uw) / det, 0, 1) : 0;
  const h = vv > 1e-10 ? clamp((uv * t + vw) / vv, 0, 1) : 0;
  t = uu > 1e-10 ? clamp((uv * h - uw) / uu, 0, 1) : 0;
  for (let j = 0; j < 3; j++) w[j] += t * u[j] - h * v[j];
  const dist = Math.sqrt(dot(w, w));
  if (dist >= gap) return;
  const k = Math.min(0.009, (gap - dist) * 0.8) / ((1 - t) ** 2 + t * t + (1 - h) ** 2 + h * h);
  for (let j = 0; j < 3; j++) {
    const delta = k * (dist > 1e-7 ? w[j] / dist : side[j]);
    A[j] += delta * (1 - t);
    B[j] += delta * t;
    C[j] -= delta * (1 - h);
    D[j] -= delta * h;
  }
}

export function selfContact(p, relax) {
  const lateral = norm(diff(p.leftShoulder, p.rightShoulder));
  const down = norm(diff(p.pelvis, p.neck));
  for (const [a, b] of pairs) separate(p, a, b, lateral);
  // Preserve the anatomical side through a roll. Ease out of a tucked
  // position after impact instead of retaining the running pose forever.
  for (const [s, sign] of sides) {
    const limb = (joint, root, width, extension) => {
      const point = p[s + joint],
        offset = diff(point, p[s + root]);
      const distance = sign * dot(offset, lateral);
      const out = clamp(width - distance, 0, distance < -0.1 ? 0.005 : 0.0016);
      const along = clamp(extension - dot(offset, down), 0, 0.0012) * relax;
      for (let j = 0; j < 3; j++) {
        const corr = out * sign * lateral[j] + along * down[j];
        point[j] += 0.75 * corr;
        p[s + root][j] -= 0.25 * corr;
      }
    };
    limb('Knee', 'Hip', -0.005, 0.32);
    limb('Foot', 'Hip', 0.012, 0.729);
    limb('Elbow', 'Shoulder', 0.082, 0.01);
    limb('Hand', 'Shoulder', -0.08, 0.045);
  }
}

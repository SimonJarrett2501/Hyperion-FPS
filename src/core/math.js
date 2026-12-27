const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  Z = [0, 0, 0],
  one = [1, 1, 1],
  iq = [0, 0, 0, 1],
  rad = Math.PI / 180;
function mul(a, b) {
  let r = new Float32Array(16);
  for (let i = 0; i < 16; i++) {
    let k = i & 3,
      j = i & 12;
    r[i] = a[k] * b[j] + a[k + 4] * b[j + 1] + a[k + 8] * b[j + 2] + a[k + 12] * b[j + 3];
  }
  return r;
}
function local({
  rotation: [x, y, z, w] = iq,
  translation: [a, b, c] = Z,
  scale: [u, v, s] = one,
}) {
  return [
    (1 - 2 * y * y - 2 * z * z) * u,
    (2 * x * y + 2 * w * z) * u,
    (2 * x * z - 2 * w * y) * u,
    0,
    (2 * x * y - 2 * w * z) * v,
    (1 - 2 * x * x - 2 * z * z) * v,
    (2 * y * z + 2 * w * x) * v,
    0,
    (2 * x * z + 2 * w * y) * s,
    (2 * y * z - 2 * w * x) * s,
    (1 - 2 * x * x - 2 * y * y) * s,
    0,
    a,
    b,
    c,
    1,
  ];
}
const sat = (v) => Math.max(0, Math.min(1, v));
function step(a, b, x) {
  let u = sat((x - a) / (b - a));
  return u * u * (3 - 2 * u);
}
function qmul([x, y, z, w], [a, b, c, d]) {
  return [
    w * a + x * d + y * c - z * b,
    w * b - x * c + y * d + z * a,
    w * c + x * b - y * a + z * d,
    w * d - x * a - y * b - z * c,
  ];
}
const invQ = ([x, y, z, w]) => [-x, -y, -z, w];
function axis(i, deg) {
  let a = [0, 0, 0, Math.cos((deg * rad) / 2)];
  a[i] = Math.sin((deg * rad) / 2);
  return a;
}
function mixv(a, b, k) {
  return Array.from(a, (x, i) => x + (b[i] - x) * k);
}
function mixq(a, b, k) {
  let q = mixv(a, b, a.reduce((s, x, i) => s + x * b[i], 0) < 0 ? -k : k);
  if (a.reduce((s, x, i) => s + x * b[i], 0) < 0)
    q = mixv(
      a,
      b.map((x) => -x),
      k,
    );
  let n = Math.hypot(...q);
  return q.map((x) => x / n);
}
const vadd = (a, b, t = 1) => a.map((x, i) => x + b[i] * t),
  dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0),
  diff = (a, b) => vadd(a, b, -1),
  norm = (a) => a.map((x) => x / (Math.hypot(...a) || 1));
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];
const rot = (i, angle) => local({ rotation: axis(i, angle / rad) }),
  tr = (...translation) => local({ translation }),
  trans = (M, a, w = 1) =>
    [0, 1, 2].map((i) => M[i] * a[0] + M[i + 4] * a[1] + M[i + 8] * a[2] + M[i + 12] * w);
function project(e, d, rt, fov, r, near = 0.025) {
  const far = 430;
  const up = cross(rt, d),
    s = 1 / Math.tan((fov * rad) / 2),
    m = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    m[i * 4] = ((i < 3 ? rt[i] : -dot(rt, e)) * s) / r;
    m[i * 4 + 1] = (i < 3 ? up[i] : -dot(up, e)) * s;
    m[i * 4 + 3] = i < 3 ? d[i] : -dot(d, e);
    m[i * 4 + 2] =
      (m[i * 4 + 3] * (far + near)) / (far - near) -
      (i === 3 ? (2 * far * near) / (far - near) : 0);
  }
  return m;
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export {
  I,
  Z,
  iq,
  rad,
  mul,
  local,
  sat,
  step,
  qmul,
  invQ,
  axis,
  mixv,
  mixq,
  vadd,
  dot,
  diff,
  norm,
  cross,
  rot,
  tr,
  trans,
  project,
  clamp,
};

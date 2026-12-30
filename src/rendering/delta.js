import { gl, createBuffer } from './webgl.js';
import { diff, cross, norm } from '../core/math.js';
import { resource } from '../levels/sg1.js';
import { includeMesh } from '../ui/targets.js';
import { joints } from '../combat/rig.js';

// The supplied orthographic sheet doubles as the atlas. Each section carries
// its own front, rear and optional side UV rectangles, in sheet pixels.
function armour() {
  const skin = [],
    glow = [];
  let joint,
    out = skin;
  const add = (a, b, c) => {
    const n = norm(cross(diff(b, a).slice(0, 3), diff(c, a).slice(0, 3)));
    for (const v of [a, b, c]) out.push(...v.slice(0, 3), ...n, v[3] / 2048, v[4] / 1152, joint);
  };
  // Profiles go from bottom to top. Width and depth are half extents.
  function loft(x, z, rings, front, back = front, side, count = 10, box = false) {
    const first = rings[0][0],
      height = rings.at(-1)[0] - first;
    const samples = box
      ? [
          [-1, 1],
          [1, 1],
          [1, -1],
          [-1, -1],
        ]
      : Array.from({ length: count }, (_, i) => {
          const a = (2 * Math.PI * (i - 0.5)) / count;
          return [Math.sin(a), Math.cos(a)];
        });
    for (let i = 0; i < samples.length; i++) {
      const a = samples[i],
        b = samples[(i + 1) % samples.length];
      const lateral = side && Math.abs(a[0] + b[0]) > Math.abs(a[1] + b[1]);
      const rear = a[1] + b[1] < 0;
      const [u, v, w, h] = lateral ? side : rear ? back : front;
      function point([r, t], [y, rx, rz, offset = 0]) {
        const f = lateral ? t : rear ? -r : r;
        return [
          x + r * rx,
          y,
          z + t * rz + offset,
          u + (f + 1) * w * 0.5,
          v + h * (1 - (y - first) / height),
        ];
      }
      for (let k = 1; k < rings.length; k++) {
        const p = point(a, rings[k - 1]),
          q = point(b, rings[k - 1]);
        const r = point(b, rings[k]),
          s = point(a, rings[k]);
        add(p, q, r);
        add(p, r, s);
      }
      for (const ring of [rings[0], rings.at(-1)]) {
        const center = point([0, 0], ring),
          p = point(a, ring),
          q = point(b, ring);
        if (ring === rings[0]) add(center, q, p);
        else add(center, p, q);
      }
    }
  }
  const panel = (x, y, z, w, h, d, tex, side = tex) =>
    loft(
      x,
      z,
      [
        [y - h / 2, w / 2, d / 2],
        [y + h / 2, w / 2, d / 2],
      ],
      tex,
      tex,
      side,
      4,
      true,
    );
  const cloth = [242, 569, 44, 35],
    steel = [189, 346, 29, 34],
    black = [250, 267, 27, 23];
  joint = joints.body;
  loft(
    0,
    0,
    [
      [-0.07, 0.187, 0.12],
      [0.04, 0.197, 0.139],
      [0.17, 0.17, 0.126],
      [0.46, 0.218, 0.132],
      [0.55, 0.205, 0.11],
      [0.6, 0.106, 0.099],
    ],
    [176, 263, 201, 341],
    [1668, 258, 202, 346],
    [1686, 270, 81, 228],
  );
  // Raised breastplate, split belt, back plate and collar.
  loft(
    0,
    0.112,
    [
      [0.247, 0.143, 0.033],
      [0.304, 0.18, 0.05],
      [0.483, 0.168, 0.055],
      [0.53, 0.124, 0.038],
    ],
    [182, 302, 191, 123],
    steel,
    steel,
    8,
  );
  loft(
    0,
    -0.099,
    [
      [0.125, 0.155, 0.03],
      [0.478, 0.178, 0.05],
      [0.554, 0.147, 0.035],
    ],
    black,
    [1680, 259, 177, 249],
    steel,
    8,
  );
  loft(
    0,
    0.006,
    [
      [0.5, 0.113, 0.117],
      [0.61, 0.149, 0.14],
      [0.677, 0.14, 0.129],
      [0.688, 0.126, 0.121],
    ],
    [205, 218, 142, 81],
    [1700, 207, 138, 58],
    [1214, 216, 152, 79],
  );
  panel(0, 0.206, 0.153, 0.132, 0.112, 0.022, [240, 434, 81, 76], black);
  loft(
    0,
    0.128,
    [
      [-0.101, 0.067, 0.021],
      [0.074, 0.117, 0.034],
      [0.11, 0.113, 0.026],
    ],
    [217, 523, 121, 102],
    black,
    steel,
    8,
  );
  for (const s of [-1, 1]) {
    panel(s * 0.149, 0.203, 0.098, 0.094, 0.15, 0.12, [180, 433, 56, 86], black);
    panel(s * 0.147, 0.541, 0.09, 0.056, 0.135, 0.08, [172, 249, 42, 62], black);
    panel(s * 0.151, 0.22, -0.112, 0.086, 0.144, 0.063, [321, 435, 63, 81], black);
  }
  panel(0.125, 0.468, 0.16, 0.052, 0.107, 0.032, [331, 303, 29, 57], black);

  joint = joints.head;
  loft(
    0,
    0.012,
    [
      [-0.03, 0.077, 0.074],
      [0.021, 0.095, 0.106],
      [0.109, 0.112, 0.111],
      [0.207, 0.109, 0.094],
    ],
    [224, 140, 105, 107],
    [1715, 144, 103, 74],
    [1235, 143, 108, 83],
  );
  loft(
    0,
    0.001,
    [
      [0.115, 0.132, 0.144],
      [0.128, 0.131, 0.153],
      [0.186, 0.114, 0.128],
      [0.248, 0.085, 0.097],
      [0.263, 0.046, 0.056],
    ],
    [213, 91, 128, 79],
    [1706, 89, 123, 109],
    [1208, 93, 137, 93],
    12,
  );
  loft(
    0,
    0.111,
    [
      [-0.032, 0.047, 0.043],
      [0.021, 0.077, 0.068],
      [0.068, 0.067, 0.051],
      [0.091, 0.027, 0.024],
    ],
    [237, 183, 81, 61],
    black,
    [1314, 181, 48, 56],
    8,
  );
  loft(
    0.085,
    0.117,
    [
      [-0.042, 0.029, 0.032],
      [-0.029, 0.047, 0.05],
      [0.035, 0.046, 0.045],
      [0.047, 0.03, 0.028],
    ],
    [302, 205, 43, 45],
    steel,
    [1316, 193, 44, 47],
    10,
  );
  for (const s of [-1, 1]) {
    const x = s * 0.048;
    loft(
      x,
      0.112,
      [
        [0.071, 0.028, 0.018],
        [0.085, 0.045, 0.026],
        [0.121, 0.044, 0.026],
        [0.132, 0.028, 0.02],
      ],
      [s < 0 ? 234 : 282, 160, 38, 29],
      black,
      black,
      8,
    );
    out = glow;
    loft(
      x,
      0.133,
      [
        [0.083, 0.021, 0.009],
        [0.093, 0.033, 0.014],
        [0.114, 0.032, 0.012],
        [0.12, 0.021, 0.009],
      ],
      [s < 0 ? 239 : 288, 166, 28, 15],
      black,
      undefined,
      8,
    );
    out = skin;
  }
  for (const s of [-1, 1]) {
    const left = s > 0;
    joint = left ? joints.leftArm : joints.rightArm;
    loft(
      0,
      0,
      [
        [-0.334, 0.066, 0.064],
        [-0.288, 0.073, 0.075],
        [-0.15, 0.083, 0.079],
        [-0.028, 0.1, 0.101],
        [0.044, 0.066, 0.069],
      ],
      [115, 351, 28, 85],
      [1622, 363, 34, 84],
    );
    loft(
      0.042 * s,
      0,
      [
        [-0.2, 0.075, 0.096],
        [-0.17, 0.09, 0.113],
        [0.002, 0.08, 0.104],
        [0.046, 0.04, 0.074],
      ],
      [left ? 421 : 100, 298, 38, 94],
      steel,
      [1212, 279, 89, 121],
      8,
    );
    joint = left ? joints.leftFore : joints.rightFore;
    loft(
      0,
      0,
      [
        [-0.286, 0.05, 0.053],
        [-0.219, 0.065, 0.062],
        [-0.084, 0.078, 0.076],
        [0.031, 0.057, 0.059],
      ],
      cloth,
      black,
    );
    loft(
      s * 0.025,
      0.013,
      [
        [-0.224, 0.056, 0.055],
        [-0.211, 0.063, 0.073],
        [-0.058, 0.076, 0.081],
        [-0.044, 0.066, 0.071],
      ],
      [left ? 483 : 61, 481, 21, 51],
      steel,
      [1212, 464, 70, 83],
      8,
    );
    joint = left ? joints.leftHand : joints.rightHand;
    loft(
      0,
      0,
      [
        [-0.062, 0.035, 0.038],
        [-0.044, 0.053, 0.061],
        [0.044, 0.049, 0.063],
        [0.056, 0.037, 0.045],
      ],
      [247, 263, 38, 31],
      cloth,
      black,
      8,
    );
    for (let i = 0; i < 4; i++)
      panel(0.035 * s, 0.01, 0.035 - i * 0.023, 0.044, 0.071, 0.019, cloth);
    joint = left ? joints.leftThigh : joints.rightThigh;
    loft(
      0,
      0,
      [
        [-0.435, 0.08, 0.08],
        [-0.35, 0.102, 0.099],
        [-0.118, 0.106, 0.107],
        [0.015, 0.099, 0.094],
      ],
      [left ? 300 : 171, 613, 75, 166],
      [left ? 1788 : 1660, 607, 78, 161],
      [1691, 627, 38, 126],
    );
    loft(
      0.063 * s,
      0,
      [
        [-0.288, 0.045, 0.082],
        [-0.245, 0.06, 0.109],
        [-0.081, 0.058, 0.102],
        [-0.053, 0.034, 0.085],
      ],
      [left ? 348 : 163, 637, 39, 102],
      steel,
      [1231, 679, 95, 71],
      8,
    );
    joint = left ? joints.leftShin : joints.rightShin;
    loft(
      0,
      0,
      [
        [-0.407, 0.057, 0.056],
        [-0.287, 0.064, 0.061],
        [-0.255, 0.092, 0.089],
        [-0.141, 0.079, 0.082],
        [0.019, 0.085, 0.086],
      ],
      [173, 777, 76, 246],
      [1666, 773, 81, 252],
      [1241, 784, 93, 257],
    );
    loft(
      0,
      0.071,
      [
        [-0.108, 0.049, 0.028],
        [-0.084, 0.072, 0.044],
        [0.019, 0.063, 0.036],
        [0.038, 0.047, 0.029],
      ],
      [180, 791, 61, 66],
      steel,
      steel,
      8,
    );
    joint = left ? joints.leftBoot : joints.rightBoot;
    loft(
      0,
      0.052,
      [
        [-0.104, 0.074, 0.149],
        [-0.079, 0.078, 0.154],
        [-0.029, 0.075, 0.142],
        [0.021, 0.062, 0.074, -0.048],
      ],
      [169, 1026, 69, 65],
      [1664, 1017, 73, 74],
      [1235, 1020, 142, 73],
      10,
    );
  }
  return [skin, glow];
}

function rifle(buffer) {
  const data = new DataView(buffer),
    count = data.getUint32(0, true);
  const values = [];
  for (let i = 0; i < count; i++) {
    const a = 4 + i * 13;
    for (let j = 0; j < 3; j++) values.push(data.getInt16(a + 2 * j, true) / 10000);
    for (let j = 0; j < 3; j++) values.push(data.getInt8(a + 6 + j) / 127);
    values.push(
      data.getUint16(a + 9, true) / 65535,
      data.getUint16(a + 11, true) / 65535,
      joints.weapon,
    );
  }
  return [values, new Uint16Array(buffer.slice(4 + count * 13))];
}

export async function loadDelta() {
  const [sheet, wood, gun] = await Promise.all([
    resource('textures/delta.webp', 'image'),
    resource('textures/akm.jpg', 'image'),
    resource('models/akm.bin'),
  ]);
  const textures = [sheet, wood].map((image) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    image.close();
    return tex;
  });
  const bounds = [];
  function mesh(node, vertices, indices, tex, emit) {
    includeMesh(bounds,vertices);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    createBuffer(new Float32Array(vertices));
    for (const [index, size, offset] of [
      [0, 3, 0],
      [1, 3, 3],
      [2, 2, 6],
      [3, 1, 8],
    ]) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, 36, offset * 4);
    }
    const elements = createBuffer(indices, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    return { node, vao, elements, count: indices.length, tex, emit, rigid: false };
  }
  gl.vertexAttrib4f(4, 1, 0, 0, 0); // one rigid weight per articulated vertex
  const body = armour().map((v, i) =>
    mesh(
      i,
      v,
      Uint16Array.from({ length: v.length / 9 }, (_, j) => j),
      textures[0],
      i,
    ),
  );
  body.push(mesh(2, ...rifle(gun), textures[1], 0));
  return { draws: body, bounds, textures, ix: {} };
}

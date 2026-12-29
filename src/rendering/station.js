import { mul, rot, tr, trans, vadd, norm, diff, cross, dot } from '../core/math.js';
import { makeMesh } from '../physics/surfaces.js';
import { station } from '../levels/layout.js';
import { matrices, poseAt } from '../station/motion.js';
import { gl, program, unit, createBuffer } from './webgl.js';
import { inView } from './visibility.js';

const { x, y, z, yaw, radius } = station;
const base = mul(tr(x, y, z), rot(1, yaw));
const bounds = [x - radius, y, z - radius, x + radius, 2.55, z + radius];

// Interpolate metric distance to each hard edge. Weld by position to see
// across split normals, and suppress triangulation seams on the same panel.
function edgeDistances(positions, indices) {
  const result = new Float32Array(indices.length * 3);
  const edges = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const points = [0, 1, 2].map(j => {
      const start = indices[i + j] * 3;
      return Array.from(positions.subarray(start, start + 3));
    });
    const [a, b, c] = points;
    const face = cross(diff(b, a), diff(c, a));
    const normal = norm(face);
    const keys = points.map(p => p.map(x => Math.round(x * 1e5)).join(','));
    for (let j = 0; j < 3; j++) {
      const u = (j + 1) % 3, v = (j + 2) % 3;
      const key = [keys[u], keys[v]].sort().join('/');
      const offset = i * 3 + j;
      const length = Math.hypot(...diff(points[u], points[v]));
      result[offset + j * 3] = Math.hypot(...face) / Math.max(length, 1e-6);
      const other = edges.get(key);
      if (other && dot(normal, other.normal) > .94) {
        for (const k of [offset, other.offset]) result[k] = result[k + 3] = result[k + 6] = 1;
      } else edges.set(key, { normal, offset });
    }
  }
  return result;
}

// Rigid parts share one draw and a small palette of world transforms.
export function prepareStation({ model, attribute }, surfaces, timeAt) {
  let lastTime, transforms;
  function partMatrix(i) {
    const t=timeAt();
    if (t!==lastTime) {
      transforms=matrices(model,poseAt(t),base);
      lastTime=t;
    }
    return transforms[i];
  }
  const nodes = model.nodes;
  const shader = program(
    `
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec3 paint;
    layout(location=3) in float part;
    layout(location=4) in vec3 edges;
    out vec3 edgeDist;
    out vec2 uv;
    uniform mat4 pv, bone[${nodes.length}];
    uniform vec3 light[${nodes.length}];
    out vec3 pos, n, color, emission;
    void main(){
      int i=int(part);
      mat4 m=bone[i];
      pos=(m*vec4(position,1.)).xyz;
      n=mat3(m)*normal;
      // Project before articulation so the finish travels with each panel.
      vec3 an=abs(normal);
      uv=an.x>max(an.y,an.z)?position.zy:(an.y>an.z?position.xz:position.xy);
      edgeDist=edges;
      color=paint;
      emission=light[i];
      gl_Position=pv*vec4(pos,1.);
    }`,
    `
    in vec3 pos, n, color, emission;
    in vec3 edgeDist;
    in vec2 uv;
    uniform sampler2D detail;
    uniform vec3 eye, origin;
    out vec4 pixel;
    void main(){
      vec3 p=pos-origin;
      vec3 N=normalize(n),V=normalize(eye-pos);
      vec3 L=normalize(vec3(.1,3.03,-.38)-p);
      float key=max(dot(N,L),0.);
      float fill=max(dot(N,normalize(vec3(-.32,.4,-1.))),0.);
      vec3 grain=texture(detail,uv*.93).rgb;
      float mottling=texture(detail,uv*.49).r;
      float scratch=texture(detail,uv*vec2(.17,1.55)).g;
      float edge=min(edgeDist.x,min(edgeDist.y,edgeDist.z));
      float width=.001+.007*grain.r;
      float chips=smoothstep(.42,.8,.55*grain.r+.3*grain.g+.35*mottling);
      float wear=(1.-smoothstep(.0005,width,edge))*(.06+.94*chips);
      wear+=.18*smoothstep(.82,.99,scratch)*grain.r;
      vec3 coat=color*(.57+.53*grain.r+.33*mottling+.24*(grain.b-.5));
      vec3 metal=mix(coat,vec3(.53,.52,.49),wear*.36);
      float gloss=pow(max(dot(N,normalize(V+L)),0.),18.+24.*grain.r);
      float rim=pow(1.-abs(clamp(dot(N,V),-1.,1.)),4.);
      vec3 c=metal*(vec3(.38,.37,.36)+vec3(1.09,.96,.81)*key+.53*fill);
      c+=vec3(1.,.95,.86)*((.08+.12*grain.g+.14*wear)*gloss+.052*rim);
      if(p.y<.055)c*=.48+.52*smoothstep(.18,.86,length(p.xz+vec2(0.,.13)));
      pixel=vec4(pow(c+emission*2.,vec3(.4545)),1.);
    }`,
  );
  const vertices = [],
    lamps = [];
  for (const [i, node] of nodes.entries()) {
    const { attributes: a, indices } = model.meshes[node.mesh].primitives[0];
    const p = attribute(a.POSITION),
      n = attribute(a.NORMAL),
      c = attribute(a.COLOR_0);
    const ids = [], faces = [];
    const order = attribute(indices);
    const edges = edgeDistances(p, order);
    for (const [index, j] of order.entries()) {
      const k = j * 3,
        f = j * 4;
      if (faces.length%42===0) ids.push(faces.length);
      faces.push(p[k],p[k+1],p[k+2],0,0,0,0,0,3,0,0,0,0,0);
      vertices.push(
        p[k],
        p[k + 1],
        p[k + 2],
        n[k],
        n[k + 1],
        n[k + 2],
        c[f] / 255,
        c[f + 1] / 255,
        c[f + 2] / 255,
        i,
        edges[index * 3], edges[index * 3 + 1], edges[index * 3 + 2],
      );
    }
    surfaces.push({mesh:makeMesh(new Float32Array(faces),ids),matrix:()=>partMatrix(i)});
    if (node.extras?.light) lamps.push([i, node.extras.light]);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  createBuffer(new Float32Array(vertices));
  for (const [i, offset] of [0, 12, 24, 36, 40].entries()) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 3 ? 1 : 3, gl.FLOAT, false, 52, offset);
  }
  gl.bindVertexArray(null);
  const u = Object.fromEntries(
    ['pv', 'bone[0]', 'light[0]', 'eye', 'origin', 'detail'].map((k) => [k, unit(shader, k)]),
  );
  const bones = new Float32Array(16 * nodes.length),
    light = new Float32Array(3 * nodes.length);
  const count = vertices.length / 13;
  return function draw(pv, eye, time, clock, lampsOut, detail) {
    if (!inView(pv, bounds)) return;
    const frame = poseAt(time, clock),
      world = matrices(model, frame, base);
    world.forEach((matrix, i) => bones.set(matrix, 16 * i));
    for (const [i, key] of lamps) {
      light.set(frame.light[key], i * 3);
      if (lampsOut && key === 'emitter') lampsOut.push(...trans(world[i], [0, 0, 0]));
    }
    gl.useProgram(shader);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, detail);
    gl.uniform1i(u.detail, 0);
    gl.uniformMatrix4fv(u.pv, false, pv);
    gl.uniformMatrix4fv(u['bone[0]'], false, bones);
    gl.uniform3fv(u['light[0]'], light);
    gl.uniform3fv(u.eye, eye);
    gl.uniform3f(u.origin, x, y, z);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.bindVertexArray(null);
    return (billboard, right, up) => {
      for (const [i, key] of lamps) {
        const ink = frame.light[key];
        if (!ink.some(Boolean)) continue;
        const pt = trans(world[i], [0, 0, 0]),
          center = vadd(pt, norm(diff(eye, pt)), 0.026),
          s = key === 'beacon' ? 0.38 : 0.22;
        if (key === 'beacon') {
          billboard(
            pv,
            center,
            right.map((v) => v * 0.054),
            up.map((v) => v * 0.054),
            ink.map((v) => v * 4 + 1.8),
            0,
          );
        }
        billboard(
          pv,
          center,
          right.map((v) => v * s),
          up.map((v) => v * s),
          ink.map((v) => v * 3.2),
          0,
        );
      }
    };
  };
}

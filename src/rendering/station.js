import { mul, rot, tr, trans, vadd, norm, diff } from '../core/math.js';
import { makeMesh } from '../physics/surfaces.js';
import { station } from '../levels/layout.js';
import { matrices, poseAt } from '../station/motion.js';
import { gl, program, unit, createBuffer } from './webgl.js';
import { inView } from './visibility.js';

const { x, y, z, yaw, radius } = station;
const base = mul(tr(x, y, z), rot(1, yaw));
const bounds = [x - radius, y, z - radius, x + radius, 2.55, z + radius];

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
    uniform mat4 pv, bone[${nodes.length}];
    uniform vec3 light[${nodes.length}];
    out vec3 pos, n, color, emission;
    void main(){
      int i=int(part);
      mat4 m=bone[i];
      pos=(m*vec4(position,1.)).xyz;
      n=mat3(m)*normal;
      color=paint;
      emission=light[i];
      gl_Position=pv*vec4(pos,1.);
    }`,
    `
    in vec3 pos, n, color, emission;
    uniform vec3 eye, origin;
    out vec4 pixel;
    void main(){
      vec3 p=pos-origin;
      vec3 N=normalize(n),V=normalize(eye-pos);
      vec3 L=normalize(vec3(.1,3.03,-.38)-p);
      float key=max(dot(N,L),0.);
      float fill=max(dot(N,normalize(vec3(-.32,.4,-1.))),0.);
      float gloss=pow(max(dot(N,normalize(V+L)),0.),28.);
      float grain=fract(sin(dot(floor(p*500.),vec3(1.3,3.7,9.1)))*43758.54);
      vec3 c=color*(vec3(.38,.37,.36)+vec3(1.09,.96,.81)*key+.53*fill);
      c+=vec3(.11,.1,.09)*gloss;
      c*=.955+.09*grain;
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
    for (const j of attribute(indices)) {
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
      );
    }
    surfaces.push({mesh:makeMesh(new Float32Array(faces),ids),matrix:()=>partMatrix(i)});
    if (node.extras?.light) lamps.push([i, node.extras.light]);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  createBuffer(new Float32Array(vertices));
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 3 ? 1 : 3, gl.FLOAT, false, 40, i * 12);
  }
  gl.bindVertexArray(null);
  const u = Object.fromEntries(
    ['pv', 'bone[0]', 'light[0]', 'eye', 'origin'].map((k) => [k, unit(shader, k)]),
  );
  const bones = new Float32Array(16 * nodes.length),
    light = new Float32Array(3 * nodes.length);
  const count = vertices.length / 10;
  return function draw(pv, eye, time, clock, lampsOut) {
    if (!inView(pv, bounds)) return;
    const frame = poseAt(time, clock),
      world = matrices(model, frame, base);
    world.forEach((matrix, i) => bones.set(matrix, 16 * i));
    for (const [i, key] of lamps) {
      light.set(frame.light[key], i * 3);
      if (lampsOut && key === 'emitter') lampsOut.push(...trans(world[i], [0, 0, 0]));
    }
    gl.useProgram(shader);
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

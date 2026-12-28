import { project, I, norm, cross, trans, vadd, dot, rad } from '../src/core/math.js';
import { matrices } from '../src/station/motion.js';

const vs = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 paint;
uniform mat4 clip,world;
out vec3 pos,n,color,raw;
void main(){
  vec4 w=world*vec4(p,1.);
  gl_Position=clip*w;
  raw=p; pos=w.xyz; n=mat3(world)*normal; color=paint.rgb;
}`;
const fs = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 pos,n,color,raw;
uniform sampler2DShadow depth;
uniform mat4 shadow;
uniform vec3 eye,lit,key;
uniform bool floorPass,grid;
out vec4 pixel;
float occlusion(vec3 normal){
 vec3 q=(shadow*vec4(pos+.002*normal,1.)).xyz*.5+.5;
 float shade=0.;
 if(any(greaterThan(abs(q.xy-.5),vec2(.49))))return 1.;
 for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)
  shade+=texture(depth,vec3(q.xy+vec2(i,j)/1536.,q.z-.00038));
 return shade/25.;
}
float noise(vec2 p){
 vec3 a = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
 a+=dot(a,a.yzx+33.33);
 return fract((a.x+a.y)*a.z);
}
float line(float v,float width){
 return 1.-smoothstep(0.,max(.00001,fwidth(v))*width,abs(v));
}
void main(){
 vec3 N=normalize(n),V=normalize(eye-pos);
 float dist=length(pos.xz);
 float light=occlusion(N);
 if(floorPass){
  float fog=exp(-.07*dist*dist);
  vec2 uv=pos.xz*2.;
  vec2 t=abs(fract(uv+.5)-.5)/max(fwidth(uv),vec2(.00001));
  float net=1.-smoothstep(.0,1.,min(t.x,t.y));
  float r=length(pos.xz);
  float ticks=atan(pos.z,pos.x)*22.91831;
  float mark=line(r-1.48,1.18)*.34+
    (1.-smoothstep(0.,fwidth(ticks)*.92,abs(fract(ticks+.5)-.5)))*step(1.445,r)*step(r,1.512);
  float axis=max(line(pos.x,1.),line(pos.z,1.));
  vec3 base=mix(vec3(.062,.073,.085),vec3(.205,.224,.239),fog);
  if(grid)base+=fog*(vec3(.067)*net+vec3(.045)*axis+vec3(.43,.30,.11)*mark);
  base*=.67+.33*light;
  base*=.48+.52*smoothstep(1.26,1.42,r);
  pixel=vec4(base+(.008*noise(gl_FragCoord.xy)),1.);
  return;
 }
 float ndl=max(dot(N,key),0.);
 float edge=pow(1.-max(dot(N,V),0.),3.);
 float rim=max(dot(N,normalize(vec3(.65,.48,-.7))),0.);
 float shine=pow(max(dot(N,normalize(V+key)),0.),32.);
 vec3 amb=mix(vec3(.21,.207,.2),vec3(.86,.95,1.08),N.y*.5+.5);
 vec3 diffuse=amb+vec3(1.52,1.42,1.27)*ndl*light+vec3(.59,.72,.89)*rim;
 vec3 c=color*diffuse;
 c+=vec3(.8,.92,1.)*(.055*edge+.19*shine*light+.27*pow(rim,7.));
 c*=.83+.17*smoothstep(0.,.38,pos.y);
 if(pos.y<.05)c*=1.-.56*exp(-5.*max(0.,length(pos.xz-vec2(0,.14))-.25));
 c*=.964+.072*noise(floor(raw.xy*1400.+raw.z*vec2(953.,438.)));
 c+=lit*3.;
 pixel=vec4(pow(max(c,vec3(0.)),vec3(.4545)),1.);
}`;
const glowVertex = `#version 300 es
uniform vec3 center;
uniform mat4 clip;
uniform vec2 wh;
uniform float radius;
out vec2 uv;
void main(){
 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
 vec4 p=clip*vec4(center,1.);
 p.xy+=uv*radius*wh;
 p.z-=.0018;
 gl_Position=p;
}`;
const glowFragment = `#version 300 es
precision highp float;
uniform vec3 light;
in vec2 uv;
out vec4 pixel;
void main(){
 float r=length(uv);
 float glow=exp(-r*r*6.)*.34+exp(-r*r*42.)*.84+exp(-r*r*170.)*1.4;
 pixel=vec4(light*glow+vec3(.8)*exp(-r*r*420.)*max(max(light.r,light.g),light.b),0.);
}`;

export function view(canvas, asset) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!gl) throw Error('Требуется WebGL 2');
  const { model, attribute } = asset;
  function program(v, f) {
    const p = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(p, i);
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  const shade = program(vs, fs),
    depth = program(vs, '#version 300 es\nprecision highp float;void main(){}'),
    glow = program(glowVertex, glowFragment);
  function mesh(p, n, c, idx) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    function send(target, x) {
      gl.bindBuffer(target, gl.createBuffer());
      gl.bufferData(target, x, gl.STATIC_DRAW);
    }
    for (const [i, x] of [p, n, c].entries())
      if (x) {
        send(gl.ARRAY_BUFFER, x);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(
          i,
          i === 2 ? 4 : 3,
          i === 2 ? gl.UNSIGNED_BYTE : gl.FLOAT,
          i === 2,
          0,
          0,
        );
      }
    send(gl.ELEMENT_ARRAY_BUFFER, idx);
    return () => {
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    };
  }
  const draws = model.nodes.map((node) => {
    const { attributes: a, indices } = model.meshes[node.mesh].primitives[0];
    return mesh(
      attribute(a.POSITION),
      attribute(a.NORMAL),
      attribute(a.COLOR_0),
      attribute(indices),
    );
  });
  const ground = mesh(
    new Float32Array([-80, -0.0008, -80, -80, -0.0008, 80, 80, -0.0008, 80, 80, -0.0008, -80]),
    new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    null,
    new Uint16Array([0, 1, 2, 0, 2, 3]),
  );
  const size = 1536;
  const map = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, map);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
  for (const [key, val] of [
    ['TEXTURE_COMPARE_MODE', gl.COMPARE_REF_TO_TEXTURE],
    ['TEXTURE_MAG_FILTER', gl.LINEAR],
    ['TEXTURE_MIN_FILTER', gl.LINEAR],
    ['TEXTURE_WRAP_S', gl.CLAMP_TO_EDGE],
    ['TEXTURE_WRAP_T', gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, gl[key], val);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  const key = norm([-0.55, 1, 0.61]),
    right = norm(cross([0, 1, 0], key)),
    up = cross(key, right);
  const lightVP = [...I];
  for (let i = 0; i < 3; i++) {
    lightVP[i * 4] = right[i] / 2.4;
    lightVP[i * 4 + 1] = up[i] / 2.4;
    lightVP[i * 4 + 2] = -key[i] / 4;
  }
  lightVP[13] = (-up[1] * 0.83) / 2.4;
  const cam = { grid: true };
  function reset() {
    Object.assign(cam, { yaw: -0.91, pitch: 0.433, zoom: 1, focus: [0, 0.96, 0.09] });
  }
  reset();
  const mv = (u, m) => gl.uniformMatrix4fv(u, false, m);
  function render(frame) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)),
      h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
    }
    const world = matrices(model, frame);
    const dir = [
      Math.sin(cam.yaw) * Math.cos(cam.pitch),
      Math.sin(cam.pitch),
      Math.cos(cam.yaw) * Math.cos(cam.pitch),
    ];
    const rt = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)];
    const fov = 19;
    const span = Math.max(3.48, (3.55 * h) / w) / cam.zoom;
    const eye = vadd(cam.focus, dir, span / (2 * Math.tan((fov * rad) / 2)));
    const clip = project(
      eye,
      dir.map((v) => -v),
      rt,
      fov,
      w / h,
      0.05,
    );
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, size, size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depth.p);
    mv(depth.u.clip, lightVP);
    draws.forEach((draw, i) => {
      mv(depth.u.world, world[i]);
      draw();
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.062, 0.073, 0.085, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const u = shade.u;
    gl.useProgram(shade.p);
    mv(u.clip, clip);
    mv(u.shadow, lightVP);
    gl.uniform3fv(u.key, key);
    gl.uniform3fv(u.eye, eye);
    gl.uniform1i(u.grid, cam.grid);
    gl.uniform1i(u.floorPass, true);
    mv(u.world, I);
    ground();
    gl.uniform1i(u.floorPass, false);
    draws.forEach((draw, i) => {
      mv(u.world, world[i]);
      gl.uniform3fv(u.lit, frame.light[model.nodes[i].extras?.light] || [0, 0, 0]);
      draw();
    });
    gl.bindVertexArray(null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(glow.p);
    mv(glow.u.clip, clip);
    gl.uniform2f(glow.u.wh, h / w / Math.tan((fov * rad) / 2), 1 / Math.tan((fov * rad) / 2));
    model.nodes.forEach((node, i) => {
      const k = node.extras?.light;
      if (!k) return;
      const side = node.name.startsWith('LampL') ? -1 : 1;
      const pos = trans(world[i], k === 'emitter' ? [side * 0.003, 0, 0] : [0, 0, 0]);
      if (
        k !== 'beacon' &&
        dot(dir, trans(world[i], k === 'eye' ? [0, 0, 1] : [side, 0, 0], 0)) <= 0
      )
        return;
      gl.uniform3fv(glow.u.center, vadd(pos, dir, 0.014));
      gl.uniform3fv(glow.u.light, frame.light[k]);
      gl.uniform1f(glow.u.radius, k === 'beacon' ? 0.48 : k === 'eye' ? 0.23 : 0.145);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
  return { cam, reset, render };
}

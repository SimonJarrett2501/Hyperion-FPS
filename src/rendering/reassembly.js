import { gl, program, unit } from './webgl.js';

// Both shaders use the same object-space grid and the same clock. A particle
// leaves/arrives at a vertex when its cell disappears/materializes.
export const cells = `
  float randomCell(vec3 q) {
    q=fract(q*vec3(.1031,.103,.0973));
    q+=dot(q,q.yxz+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float cellTime(vec3 p, bool building) {
    float n=randomCell(floor(p*31.));
    if(building) return clamp(.071+.887*p.y/2.10+.044*(n-.5),.05,.998);
    return .025+.70*n+.21*randomCell(floor(p*6.));
  }
`;

export const skin = `
  layout(location=0) in vec3 P;
  layout(location=3) in vec4 joints;
  layout(location=4) in vec4 weights;
  uniform mat4 pose[64],object,pv;
  uniform float rigid;
  mat4 transformVertex() {
    if(rigid>.5) return object;
    return pose[int(joints.x)]*weights.x+pose[int(joints.y)]*weights.y+
           pose[int(joints.z)]*weights.z+pose[int(joints.w)]*weights.w;
  }
`;

const squares = program(
  skin + cells + `
  uniform mat4 body;
  uniform vec3 lamps[4];
  uniform float time, seed, height;
  uniform bool building;
  out vec4 tint;
  void main() {
    vec3 id=vec3(float(gl_VertexID),seed,16.9);
    float u=randomCell(id);
    float v=randomCell(id+7.3);
    float w=randomCell(id+33.);
    vec3 local=(transformVertex()*vec4(P,1.)).xyz;
    float edge=cellTime(local,building);
    float span=building ? min(edge,.075+.109*v) : .23+.49*v;
    float f=building ? 1.+(time-edge)/span : (time-edge)/span;
    if(f<0. || f>1. || u>(building ? mix(.28,.096,smoothstep(.16,.5,edge)) : .093)) {
      gl_Position=vec4(2.,2.,2.,1.);
      gl_PointSize=1.;
      return;
    }
    vec3 point=(body*vec4(local,1.)).xyz;
    vec3 scatter=vec3(randomCell(id+4.),randomCell(id-2.),randomCell(id+21.))-.5;
    if(building) {
      vec3 start=lamps[int(w*4.)];
      vec3 arc=scatter*vec3(.94,.52,.42)+vec3(0.,.12,0.);
      point=mix(start,point,f)+4.*f*(1.-f)*arc;
    } else {
      point+=vec3(scatter.x*1.7,1.34+scatter.y,scatter.z*1.7)*f*(.62+f*.54);
    }
    gl_Position=pv*vec4(point,1.);
    float size=randomCell(id+61.);
    gl_PointSize=clamp((.012+.052*size*size)*height/gl_Position.w,3.,48.);
    float bright=randomCell(id-81.);
    vec3 ink=mix(vec3(.055,.55,1.),vec3(.97,1.,1.),smoothstep(.42,.88,bright));
    float fade=building ? smoothstep(0.,.13,f) : 1.-smoothstep(.27,1.,f);
    tint=vec4(ink,fade*(.6+.4*size));
  }`,
  `in vec4 tint;
   out vec4 color;
   void main() {
     vec2 p=abs(gl_PointCoord-.5)*2.;
     float square=1.-smoothstep(.32,.46,max(p.x,p.y));
     float glow=.31*pow(max(0.,1.-length(p)),2.);
     color=vec4(tint.rgb,tint.a*(square+glow));
   }`,
);

export function drawSquares(model, av, body, pv, stage, lamps, height) {
  const building = stage.phase === 'build';
  if (!building && stage.phase !== 'disperse') return;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  gl.depthMask(false);
  gl.useProgram(squares);
  const at = key => unit(squares, key);
  gl.uniformMatrix4fv(at('pose[0]'), false, av.pose);
  gl.uniformMatrix4fv(at('pv'), false, pv);
  gl.uniformMatrix4fv(at('body'), false, body);
  if (building) gl.uniform3fv(at('lamps[0]'), lamps);
  gl.uniform1i(at('building'), +building);
  gl.uniform1f(at('time'), stage.progress);
  gl.uniform1f(at('height'), height);
  for (const d of model.draws) {
    if (d.node === model.ix.Spent) continue;
    gl.bindVertexArray(d.vao);
    gl.uniform1f(at('seed'), d.node);
    gl.uniform1f(at('rigid'), +d.rigid);
    gl.uniformMatrix4fv(at('object'), false, av.world[d.node]);
    gl.drawArrays(gl.POINTS, 0, d.vertexCount);
  }
}

import { gl, program, unit, createBuffer } from './webgl.js';

// Eight shared corners and six quad faces. WebGL draws each quad as two
// triangles. All live rounds, including their final samples, share one draw.
const corners=new Float32Array([
  -1,-1,0,  1,-1,0,  1,1,0,  -1,1,0,
  -1,-1,1,  1,-1,1,  1,1,1,  -1,1,1
]);
const faces=[
  [0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]
];
const indices=new Uint8Array(faces.flatMap(([a,b,c,d])=>[a,b,c,a,c,d]));
const tracer=program(`
layout(location=0) in vec3 corner;
layout(location=1) in vec3 head;
layout(location=2) in vec3 trail;
uniform mat4 pv;
uniform float focalPixels;
out float along, coverage;
void main() {
  along=corner.z;
  vec3 axis=normalize(trail);
  vec3 right=normalize(cross(axis,abs(axis.y)<.98 ? vec3(0,1,0) : vec3(1,0,0)));
  vec3 up=cross(axis,right);
  vec3 side=corner.x*right+corner.y*up;
  vec3 center=head-trail*(1.-along);
  vec4 clip=pv*vec4(center,1.);
  // The square is 7.62 mm across. For subpixel spans distribute its
  // brightness over a single pixel instead of losing the whole round.
  vec4 offset=pv*vec4(side*.00381,0.);
  float pixels=.00762*focalPixels/max(.001,clip.w);
  coverage=min(1.,pixels);
  offset.xy/=max(.001,coverage);
  gl_Position=clip+offset;
}`,`
in float along, coverage;
out vec4 color;
void main() {
  float tip=smoothstep(.78,1.,along);
  float alpha=smoothstep(0.,.92,along)*mix(coverage,sqrt(coverage),tip);
  vec3 orange=mix(vec3(.68,.085,.002),vec3(1.,.31,.012),along);
  color=vec4(orange+tip*vec3(1.2,.30,.045),alpha);
}`);

const vao=gl.createVertexArray();
gl.bindVertexArray(vao);
createBuffer(indices,gl.ELEMENT_ARRAY_BUFFER);
createBuffer(corners);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
const instances=gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER,instances);
for(let i=0;i<2;i++) {
  gl.enableVertexAttribArray(i+1);
  gl.vertexAttribPointer(i+1,3,gl.FLOAT,false,24,i*12);
  gl.vertexAttribDivisor(i+1,1);
}
gl.bindVertexArray(null);
let data=new Float32Array(6*16);

export function drawTracers(rounds,pv,eye,height,fov) {
  if(!rounds?.length) return;
  if(data.length<rounds.length*6) data=new Float32Array(rounds.length*6);
  let n=0;
  for(const {p,v,distance} of rounds) {
    if(!distance || Math.hypot(p[0]-eye[0],p[1]-eye[1],p[2]-eye[2])>200) continue;
    const scale=Math.min(.5,distance)/Math.hypot(...v);
    data.set(p,n);
    for(let i=0;i<3;i++) data[n+3+i]=v[i]*scale;
    n+=6;
  }
  if(!n) return;
  gl.useProgram(tracer);
  gl.uniformMatrix4fv(unit(tracer,'pv'),false,pv);
  gl.uniform1f(unit(tracer,'focalPixels'),height/(2*Math.tan(fov*Math.PI/360)));
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,instances);
  gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,n),gl.STREAM_DRAW);
  gl.depthMask(false);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.drawElementsInstanced(gl.TRIANGLES,indices.length,gl.UNSIGNED_BYTE,0,n/6);
  gl.disable(gl.BLEND);
  gl.depthMask(true);
  gl.bindVertexArray(null);
}

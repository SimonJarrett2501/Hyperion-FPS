import { gl, program, unit } from './webgl.js';

// Copy the current frame only while exposed. Both images sample the same
// simulation time, including the weapon. HTML status text stays legible.
const doubleVision = program(
  `out vec2 uv;
   void main(){
     uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
     gl_Position=vec4(uv*2.-1.,0.,1.);
   }`,
  `in vec2 uv;uniform sampler2D frame;uniform float strength,seconds;
   out vec4 color;
   void main(){
     vec2 offset=vec2(.032+.012*sin(seconds*1.49),.009*cos(seconds*1.87))*strength;
     vec3 a=texture(frame,uv-offset*.34).rgb;
     vec3 b=texture(frame,uv+offset*.66).rgb;
     vec3 c=mix(a,b,.46*sqrt(strength));
     c*=1.-strength*.53*smoothstep(.21,.73,length(uv-.5));
     color=vec4(c,1.);
   }`,
);
const source = gl.createTexture();
let width = 0,
  height = 0;
export function distort(w, h, seconds, strength) {
  if (!strength) return;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, source);
  if (width !== w || height !== h) {
    width = w;
    height = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(doubleVision);
  gl.uniform1i(unit(doubleVision, 'frame'), 0);
  gl.uniform1f(unit(doubleVision, 'strength'), strength);
  gl.uniform1f(unit(doubleVision, 'seconds'), seconds);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

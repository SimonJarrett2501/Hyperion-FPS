import { gl, program, unit } from './webgl.js';

// A perspective tunnel with a travelling bend. Longitudinal lanes live in
// polar space, so the numerals and reflected light inherit the camera motion.
const tunnel = program(
  `out vec2 uv;
   void main() {
     uv = vec2(gl_VertexID==1?2.:0., gl_VertexID==2?2.:0.);
     gl_Position = vec4(uv*2.-1.,0.,1.);
   }`,
  `in vec2 uv;
   uniform float aspect, phase;
   out vec4 color;

   float hash(float p) {
     p=fract(p*.1031);
     p*=p+33.33;
     return fract(p*(p+p));
   }
   float noise(float x) {
     float f=fract(x);
     return mix(hash(floor(x)), hash(floor(x)+1.),f*f*(3.-2.*f));
   }

   // A bright core with softer light bleeding into neighbouring lanes.
   float streak(float a, float z, float count, float width) {
     float row=floor(a*count);
     float x=abs(fract(a*count)-.5);
     float y=fract(z*(.28+.25*hash(row))+hash(row+19.));
     float mask=smoothstep(.04,.19,y)*(1.-smoothstep(.29,.78,y));
     return mask*pow(hash(row+29.),3.)*(exp(-x/width)+.17*exp(-x/(width*5.)));
   }
   float bits(float a, float r, float travel, float rows) {
     float lane=floor(a*rows);
     float signX=cos(a*6.283185)<0.?-1.:1.;
     float tick=log(r)*rows*.23-travel+hash(lane)*56.;
     vec2 p=signX*(fract(vec2(tick,a*rows))-.5);
     float zero=abs(length(p*vec2(1.37,1.))-.283)-.042;
     float one=min(max(abs(p.x)-.044,abs(p.y)-.315),
                   max(abs(p.y-p.x-.27)-.06,abs(p.x+.09)-.088));
     float d=hash(floor(tick)+lane*73.)>.5?one:zero;
     float aa=clamp(fwidth(tick)*.45,.015,.22);
     float ink=1.-smoothstep(-aa,aa,d);
     float activeLane=smoothstep(.66,.95,hash(lane+11.));
     float run=smoothstep(.25,.52,noise(tick*.094+lane*47.));
     return (ink+.49*exp(-max(0.,d)*10.))*activeLane*run;
   }
   void main() {
     if(phase>1.){
       color=vec4(.36,.78,1.,1.-smoothstep(1.,1.24,phase));
       return;
     }
     float t=phase*2.2;
     vec2 q=(uv-.5)*vec2(aspect,1.);
     q-=vec2(.121*sin(t*2.45-1.9),.064*cos(t*3.1));
     float b=length(q);
     q+=vec2(.20*sin(2.1*t+3.*b),.15*cos(1.9*t-4.*b))*b;
     float r=max(.002,length(q));
     float a=atan(q.y,q.x)/6.283185+.5+.018*sin(2.*t+2.*r)+.019*r;
     float depth=.55/r;
     float z=depth+2.9*t+1.2*t*t;
     float haze=.59*noise(a*24.+t*.52)+.27*noise(a*66.)+.14*noise(a*271.);
     float rays=pow(haze,3.)*(.68+.52*noise(a*11.+z*1.42));
     float stream=streak(a,z,158.,.061)*2.8+streak(a,z*.77,398.,.145);
     float data=bits(a,r,t*14.+t*t*3.,77.)+.45*bits(a+.032,r,t*29.,139.);
     vec3 field=mix(vec3(.012,.014,.102),vec3(.25,.195,.79),haze*haze*1.45);
     field+=rays*vec3(.92,1.24,2.21);
     field+=vec3(.116,.138,.43)*exp(-r*2.3);
     field+=vec3(.71,.93,1.)*stream+vec3(.83,1.,1.18)*data*smoothstep(.07,.22,r);
     field*=.08+.92*smoothstep(.016,.117,r);
     field+=vec3(.41,.60,1.)*pow(haze+.08,3.)*exp(-r*6.4)*1.6;
     float flash=1.-smoothstep(.014,.18,phase)+smoothstep(.858,1.,phase);
     field=mix(field,vec3(.22,.62,1.)+vec3(.83,.6,.19)*exp(-b*2.7),flash);
     color=vec4(field,1.);
   }`,
);
export function drawTunnel(width, height, progress) {
  gl.viewport(0, 0, width, height);
  gl.disable(gl.DEPTH_TEST);
  if (progress > 1) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  } else gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
  gl.useProgram(tunnel);
  gl.uniform1f(unit(tunnel, 'aspect'), width / height);
  gl.uniform1f(unit(tunnel, 'phase'), progress);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.disable(gl.BLEND);
}

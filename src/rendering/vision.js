import { gl, program, unit } from './webgl.js';

// One scene sample for both eyes and for the periphery. The HUD stays in
// retinal space, so magnification and loss of focus never blur the gauges.
const optics = program(
  `out vec2 uv;
   void main(){
     uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
     gl_Position=vec4(uv*2.-1.,0.,1.);
   }`,
  `in vec2 uv;
   uniform sampler2D frame;
   uniform float strength,seconds,lift,freeze;
   uniform bool hybrid;
   out vec4 color;

   float grain(vec2 p){
     vec3 q=fract(vec3(p.xyx)*.1031);
     q+=dot(q,q.yzx+33.33);
     return fract((q.x+q.y)*q.z)-.5;
   }
   vec3 viewAt(vec2 tc, float lod){
     vec2 offset=vec2(.032+.012*sin(seconds*1.49),.009*cos(seconds*1.87))*strength;
     vec3 a=textureLod(frame,tc-offset*.34,lod).rgb;
     if(strength<=0.) return a;
     vec3 b=textureLod(frame,tc+offset*.66,lod).rgb;
     return mix(a,b,.46*sqrt(strength))*(1.-strength*.53*smoothstep(.21,.73,length(uv-.5)));
   }
   vec3 infrared(vec3 c, float band){
     float l=dot(c,vec3(.27,.61,.12));
     vec3 heat=vec3(smoothstep(.025,.59,l),.56*smoothstep(.22,.84,l),
                    .26*smoothstep(.33,.9,l));
     heat+=vec3(.075,.019,.021)*smoothstep(0.,.23,l);
     heat=mix(heat,vec3(1.,1.,.946),smoothstep(.77,.986,l));
     float field=floor(seconds*30.);
     float noise=grain(gl_FragCoord.xy+vec2(field*1.71,field));
     float line=grain(vec2(floor(gl_FragCoord.y*.5),field));
     float raster=sin(gl_FragCoord.y*2.08+seconds*3.);
     float signal=noise*.078+line*.029+raster*.012+band*(.035+line*.11);
     return mix(heat,c,.145)+signal*vec3(1.,.72,.55);
   }
   vec3 display(vec2 p,float h){
     float r=length(p);
     vec3 outside=hybrid?vec3(.19,.002,.019):vec3(.002,.003,.006);
     if(r>.727) return outside;
     float edge=smoothstep(.586,.73,r);
     float sweep=fract(uv.y-seconds*.215);
     float band=hybrid?1.-smoothstep(.002,.012,abs(sweep-.5)):0.;
     vec2 tc=.5+(uv-.5)*(1.+.075*edge);
     if(hybrid) tc.x+=band*.0017*grain(vec2(floor(uv.y*h),floor(seconds*28.)));
     float lod=log2(1.+edge*edge*h*.046);
     vec3 c=viewAt(tc,lod);
     if(hybrid) c=infrared(c,band);
     c*=1.-.48*edge;
     c+=vec3(.12,.074,.053)*edge*(1.-edge);
     return mix(c,outside,smoothstep(.699,.726,r));
   }
   float roundedRect(vec2 p,vec2 halfSize,float radius){
     vec2 q=abs(p)-halfSize+radius;
     return min(max(q.x,q.y),0.)+length(max(q,0.))-radius;
   }
   vec3 liner(vec2 p,vec3 scene){
     // The split and the mechanical travel are phases of the actual visor track.
     float fold=smoothstep(.046,.48,lift);
     float up=smoothstep(.46,1.,lift);
     p.y-=up*1.016;
     vec2 halfSize=mix(vec2(.62,.55),vec2(.226,.14),fold);
     float gap=.002*smoothstep(0.,.07,lift)+.027*fold;
     vec2 q=vec2(abs(p.x)-halfSize.x-gap,p.y);
     float d=roundedRect(q,halfSize,.038*fold);
     float fuzz=grain(floor(p*928.))+.62*grain(floor(p*416.));
     float seam=exp(-190.*abs(d-.033));
     float foam=.046+.045*fuzz+.049*exp(-abs(d)*12.)-.039*seam;
     foam+=.02*exp(-120.*abs(d-.041));
     vec3 rubber=vec3(.82,.88,1.)*foam;
     float rim=1.-smoothstep(.009,.014,abs(d+.004));
     rubber+=vec3(.118,.125,.137)*rim*(.85+q.y*2.3)*fold;
     rubber+=vec3(.17,.19,.21)*(1.-smoothstep(.0004,.002,abs(d-.006)))*fold;
     // A trace of the scene through each heavily smoked rectangular lens.
     // The two eyepieces converge on the same forward field.
     vec2 glassUV=mix(uv,vec2(.5)+q*vec2(.83,1.43)+vec2(sign(p.x)*.012,0.),fold);
     vec3 glass=viewAt(glassUV,fold*2.)*vec3(.126,.167,.188);
     glass+=vec3(.041,.06,.079)*smoothstep(-.12,.14,q.y);
     glass+=vec3(.052,.066,.073)*(1.-smoothstep(.0,.044,abs(q.y-.103+.085*q.x)));
     vec3 plate=mix(rubber,mix(scene,glass,smoothstep(.03,.42,lift)),
                    1.-smoothstep(-.0015,.0015,d));
     float border=p.y+.567-.061*exp(-abs(p.x)*10.)+.056*p.x*p.x;
     return mix(viewAt(uv,0.),plate,smoothstep(-.006,.003,border+.1*(1.-fold)));
   }
   void main(){
     vec2 size=vec2(textureSize(frame,0));
     vec2 p=(uv-.5)*vec2(max(size.x/size.y,1.56),1.);
     vec3 c=lift>=1. ? viewAt(uv,0.) : display(p,size.y);
     if(lift>0. && lift<1.) c=mix(c,liner(p,c),smoothstep(0.,.038,lift));
     if(freeze>0.) {
       float l=dot(c,vec3(.28,.56,.16));
       vec3 blue=vec3(.09*l+.31*pow(l,4.), .34*l+.29*l*l, 1.46*l);
       c=mix(c,min(blue,vec3(1.)),freeze);
     }
     color=vec4(c,1.);
   }`,
);
const source = gl.createTexture();
let width = 0, height = 0;
const uniforms = Object.fromEntries(['frame','strength','seconds','lift','hybrid','freeze']
  .map(name => [name, unit(optics, name)]));

export function distort(w, h, seconds, strength, lift, hybrid, freeze = 0) {
  if (lift >= 1 && !strength && !freeze) return;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, source);
  if (width !== w || height !== h) {
    width = w;
    height = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(optics);
  gl.uniform1i(uniforms.frame, 0);
  gl.uniform1f(uniforms.strength, strength);
  gl.uniform1f(uniforms.seconds, seconds);
  gl.uniform1f(uniforms.lift, lift);
  gl.uniform1f(uniforms.freeze, freeze);
  gl.uniform1i(uniforms.hybrid, +hybrid);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

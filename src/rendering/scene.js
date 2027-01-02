import { combatants } from '../combat/roster.js';
import { gateTop,rampGate } from '../levels/gates.js';
import { lampReach } from './truck.js';
import { preparePlant, signAtlas } from './plant.js';
import { headWound } from '../player/wounds.js';
import { suitMarks } from './suit-marks.js';
import { footingPose } from '../player/footing.js';
import { prepareSupplies } from './supplies.js';
import { kitPosition, impairment } from '../player/treatment.js';
import { glance, injectorMatrices } from '../player/injection.js';
import { prepareControls } from './controls.js';
import { warehouseClearance } from '../physics/warehouse.js';
import { makeMesh, mapSurfaces, traceSurfaces } from '../physics/surfaces.js';
import { drawTracers } from './tracers.js';
import { drawMarks } from './decals.js';
import { stageAt } from '../core/reconstruction.js';
import { drawTunnel } from './transfer.js';
import { cells, skin, drawSquares } from './reassembly.js';
import { recoveryCamera } from './recovery-camera.js';
import { loadStation } from '../station/model.js';
import { prepareStation } from './station.js';
import { ground } from '../combat/arena.js';
import { drawTargets } from '../ui/targets.js';
import { loadDelta } from './delta.js';
import { initBattle } from '../combat/battle.js';
import { weaponView, aimBlend, sightView } from '../player/optics.js';
import { distort } from './vision.js';
import { bridgeMesh, bridgeVisibility, pitch, repeatLength, pairs, fadeEnd } from './bridge.js';
import { staticRanges, drawVisible, inView } from './visibility.js';
import {
  I,
  mul,
  local,
  sat,
  step,
  mixv,
  vadd,
  dot,
  diff,
  norm,
  cross,
  tr,
  rot,
  trans,
  project,
} from '../core/math.js';
import { $, gl, program, unit, createBuffer } from './webgl.js';
import { decode } from './model.js';
import { live, poseAt, flare } from '../player/animation.js';
import { game } from '../core/state.js';
import { map, resource } from '../levels/sg1.js';
import { EYE, hop, basisCam, actorTransform, ray } from '../physics/movement.js';

const instances = new Map(
  [
    [101, map.cargo],
    [102, map.barriers],
  ].map(([group, items]) => [
    group,
    items.map(([x, y, z, a]) => ({ center: [x, y + 1, z], matrix: mul(tr(x, y, z), rot(1, a)) })),
  ]),
);
const deckEnd = Math.min(...map.deck.map((rect) => rect[1]));
const bridgeVisible = bridgeVisibility(
  deckEnd,
  map.doors.find((d) => d.airlock === 'outer'),
);
// Cover the entire one-metre sweep and the lever on either side of the leaf.
const doorBounds = map.doors.map(({ x, y = 0, z }) => [x - 1.7, y - 0.1, z - 1.7, x + 1.7, y + 2.4, z + 1.7]);
// Shared air column for paint, emissive surfaces, signs and personnel.
// Cap the endpoint before computing the colour so distant silhouettes cannot
// reappear as changes of fog tint beyond the visibility limit.
const haze = `
uniform vec3 eye;
float runnerLight(vec3 q) {
  float x=abs(q.x);
  float trunk=abs(x-22.);
  float branch=length(vec2(max(22.-x,0.),abs(mod(q.z-344.,30.)-15.)));
  float h=max(q.y+61.05,0.);
  return exp(-.046*h-min(trunk,branch)/(4.+.36*h));
}
vec3 throughAir(vec3 surface,vec3 point) {
  vec3 ray=point-eye;
  float d=length(ray);
  vec3 endPoint=eye+ray*min(1.,200./max(d,.01));
  float mill=smoothstep(210.,240.,max(eye.z,endPoint.z));
  vec3 mist=mix(vec3(.284,.251,.225),vec3(.175,.192,.215),mill);
  if(mill>0.){
    float glow=.25*runnerLight(mix(eye,endPoint,.24))+
               .35*runnerLight(mix(eye,endPoint,.56))+.4*runnerLight(endPoint);
    mist+=mill*vec3(.94,.296,.061)*glow;
  }
  float transmission=exp(-mix(.0108,.0068,mill)*d)*(1.-smoothstep(55.,200.,d));
  return mix(mist,surface,transmission);
}`;
const scene = program(
  `
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
layout(location=3) in float mat;
layout(location=4) in vec3 paint;
layout(location=5) in vec2 lm;
uniform mat4 pv,world; uniform float slideDoor; flat out int leaf;
out vec3 p,n,base; out vec2 tc,st; flat out int kind;
void main(){
 vec4 pos=world*vec4(point,1.);
 leaf=mat>=1000.?1:0;
 if(leaf==1) pos.x-=slideDoor*1.02;
 // All regular draws have instance zero. The distant bays share a single VBO.
 pos.z-=float(gl_InstanceID)*${repeatLength};
 p=pos.xyz; n=mat3(world)*normal; base=paint; tc=uv;st=lm;kind=int(mat+.5)-1000*leaf;gl_Position=pv*pos;
 // Keep the panoramic shell behind the continuation, even beyond the sky mesh.
 // Leave at least one depth step before the clear value on 16-bit buffers.
 if(kind==12)gl_Position.z=gl_Position.w*.99998;
}`,
  `
flat in int leaf; in vec3 p,n,base;in vec2 tc,st; flat in int kind;
uniform sampler2D lightmap,detail,labels,mark,martian,doorFinish,glyphs,plantLabels,gateFinish;
${haze}
uniform mat4 truckBody;
uniform vec4 beams;
uniform vec3 flash,player;uniform float power,chamber;
out vec4 color;
float aa(float x,float w){float a=min(.3,.55*fwidth(x)+.0005);return 1.-smoothstep(w-a,w+a,abs(x));}
vec2 repeat2(vec2 p){return abs(fract(p+.5)-.5);}
// Mirror the valley across north and south to keep the east window projection.
vec3 valley(vec3 V){
 vec3 ray=normalize(-V+(eye-vec3(8.5,1.89,16.95))/3000.);
 vec2 uv=.5+vec2(atan(ray.z,abs(ray.x)),-asin(clamp(ray.y,-1.,1.))/.75)/3.14159265;
 vec3 sky=textureLod(martian,clamp(uv,.001,.999),0.).rgb;
 return mix(sky,vec3(.596,.383,.275),smoothstep(.05,.52,-ray.y));
}
// Filter the dashed lines as their projected pitch drops below one pixel.
float dash(float z,float halfLength){
 float f=fwidth(z);
 float a=clamp(f*.5,.01,1.);
 float r=abs(mod(z+2.305,4.61)-2.305);
 return mix(1.-smoothstep(halfLength-a,halfLength+a,r),halfLength/2.305,smoothstep(1.,4.61,f));
}
// Positions in the cab frame. The two lamp pairs have separate cutoffs.
float beam(vec3 q,vec3 N,vec3 mount,float slope,float spread,float range){
 q.z-=mount.z*sign(q.z);
 q.xy-=mount.xy;
 if(q.x<0. || q.x>range)return 0.;
 float spot=length(vec2(q.y+slope*q.x,q.z*.54))/(.19+spread*q.x);
 float angle=max(0.,dot(N,normalize(-q)));
 return (1.-smoothstep(.42,1.,spot))*(1.-smoothstep(.47*range,range,q.x))*
   (.16+angle)*3.1/(1.+.0026*dot(q,q));
}
void shade(){
 if(leaf==1 && p.x< -7.531)discard;
 bool shutter=st.x< -2.5;
 if(shutter && p.y>=(p.z<50.?4.:${gateTop.toFixed(7)}))discard;
 vec3 N=normalize(n),V=eye-p;
 float dist=length(V);V/=max(.001,dist);
 if(kind==12){color=vec4(valley(V),1.);return;}
 if(kind==53){
   float edge=pow(1.-min(1.,abs(dot(N,V))),3.);
   color=vec4(.24,.43,.5,.12+.22*edge);return;
 }
 if(kind==54){color=vec4(base,1.);return;}
 if(kind==51||kind==52){
   float on=step(.01,kind==51?beams.x:beams.z);
   color=vec4(mix(vec3(.33,.34,.31),vec3(1.5,1.39,1.14),on),1.);return;
 }
 if(kind==13){
   // Stainless wire between the panes. Integrate coverage at grazing angles.
   vec2 cell=p.zy/.083;
   vec2 footprint=max(fwidth(cell),vec2(.001));
   vec2 line=clamp((.010+footprint*.5-repeat2(cell))/footprint,0.,1.);
   line=min(line,.020/footprint);
   line=mix(line,vec2(.020),smoothstep(.34,.94,footprint));
   color=vec4(base,.87*(line.x+line.y-line.x*line.y));return;
 }
 if(kind==47){color=vec4(texture(plantLabels,tc).rgb,1.);return;}
 if(kind==44){
   float ink=texture(glyphs,tc,-.45).r;
   if(ink<.5)discard;
   color=vec4(.035,.023,.018,1.);return;
 }
 if(kind==45){
   float rim=pow(1.-abs(dot(N,V)),2.);
   vec3 R=reflect(-V,N);
   float strip=smoothstep(.96,.995,dot(R,normalize(vec3(.87,.43,.25))));
   strip+=.32*(1.-smoothstep(.02,.08,abs(R.y-.32))) * smoothstep(.4,.92,R.x);
   color=vec4(mix(vec3(.54,.75,.86),vec3(1.,.96,.82),strip),.068+.37*rim+.34*strip);
   return;
 }
 if(kind==46){
   float scan=.035*sin(p.y*1450.);
   float pulse=abs(chamber)>1.1 ? .5+.12*cos(chamber*10.) : 1.;
   color=vec4(base*(pulse+scan),1.);return;
 }
 if(kind==18){
   bool outer=p.z< -4.;
   bool ready=outer==(chamber>0.);
   vec3 led=ready?vec3(.36,1.,.71):vec3(1.,.193,.049);
   if(abs(chamber)>1.1) led=vec3(1.,.57,.06)*(.8+.2*cos(chamber*12.));
   color=vec4(led,1.);return;
 }
 vec3 an=abs(N);
 vec2 u=an.y>.72?p.xz:(an.x>an.z?vec2(p.z,p.y):p.xy);
 // Door leaf, glass and handle UVs are baked in their own local frames.
 bool truckUV=st.x< -1.5 && !shutter;
 if(shutter || truckUV) u=tc;
 bool moving=st.y< -1.5;
 vec4 tex=moving?vec4(.5):texture(detail,u*.427);
 vec4 slow=moving?vec4(.5):texture(detail,u*.111+vec2(.13,.29));
 vec3 d=base;
 float g=tex.r-.5,small=tex.g-.5,frost=slow.r-.5;
 vec3 lit=st.x<0.?vec3(1.):texture(lightmap,st).rgb*2.008;
 float shine=.025,alpha=1.;
 vec3 refl=reflect(-V,N);
 if(kind==15){color=vec4(base,.018+.15*pow(1.-abs(dot(N,V)),3.));return;}
 if(kind==14){
   // Laminated interior glass, warm room reflection, light dust around the seal.
   vec2 border=min(tc,1.-tc);
   float rim=1.-smoothstep(.012,.095,min(border.x,border.y)+g*.026);
   float grazing=pow(1.-abs(dot(N,V)),3.);
   vec2 hit=p.zy+refl.zy*2.49/max(.1,abs(refl.x));
   float glint=(1.-smoothstep(.028,.053,abs(hit.y-3.073)))*
               (1.-smoothstep(.8,.91,abs(mod(hit.x-1.01,4.5)-2.25)));
   vec3 sheen=mix(vec3(.53,.63,.68),vec3(.76,.602,.454),rim);
   color=vec4(mix(sheen,vec3(1.,.94,.74),glint),.043+.31*grazing+rim*.31+.044*g+.048*frost+.133*glint);return;
 }
 float height=p.y+((p.x>5.65 && p.z<=32.95)?0.:.069926812*clamp(p.z-30.5,0.,26.));
 if(moving){
   d*=texture(doorFinish,tc).r*(255./128.);
   if(kind==11){
     d=mix(d,vec3(.79,.889,.96),.11+.39*pow(1.-abs(dot(N,V)),2.));
     alpha=.195;shine=.63;
   }else shine=kind==10?.34:.095;
 }else if(kind==16){
   // Slotted open grating. Fade to the mean coverage beyond the pixel limit.
   vec2 v=(p.x< -10.185?p.xz:p.zx)*vec2(13.5,8.);
   vec2 grill=repeat2(v);
   float footprint=max(fwidth(v.x),fwidth(v.y));
   if(grill.x>.085 && grill.y>.081 && footprint<.86)discard;
   d*=.83+.35*aa(grill.x,.034)+.26*aa(grill.y,.036)+.17*small;
   d*=.83+.21*aa(fract((p.x+p.z)*39.)-.5,.24);
   shine=.47;
 }else if(kind==19){
   vec2 rock=p.xz+vec2(.43,.74)*p.y;
   float grain=texture(detail,rock*.065).r-.5;
   float band=sin(p.y*2.22+frost*4.+.63*p.x);
   d*=.81+grain*.46+.22*frost+.22*g+.097*band+.058*small;
   d*=.89+.25*dot(N,normalize(vec3(.56,.76,-.65)));
 }else if(kind==0||kind==1){
   vec2 grid=kind==0?vec2(2.5,1.):vec2(2.5,2.5);
   vec2 a=repeat2((u+vec2(.5,.492))/grid)*grid;
   float seam=min(a.x,a.y);
   vec2 holes=abs(a-vec2(.138,.135));
   float stain=texture(detail,u*vec2(.78,.072)).r-.5;
   float grit=tex.b-.5;
   float finish=.98+.40*g+.21*frost+.172*small+.09*grit+.14*stain;
   finish-=.31*aa(seam,.009)+.115*aa(seam,.024);
   finish+=.085*aa(seam-.023,.008);
   if(kind==0){
    finish-=.54*aa(length(holes),.019)+.115*aa(length(holes),.041);
    finish-=.15*max(0.,1.-abs(height)*2.3);
    if(an.y<.32&&height<1.28&&height>=-.003&&p.z> -10.699){
     d=mix(vec3(.26,.30,.30),d,smoothstep(1.195,1.214,height+g*.044));
     if(abs(height-1.258)<.026)d=vec3(.76,.52,.19);
    }
   }else{
    float trk=min(abs(abs(p.x)-1.24),abs(abs(p.x)-1.48));
    finish-=.094*(1.-smoothstep(.07,.24,trk))*(.63+texture(detail,u*vec2(.82,.12)).b);
    shine=.172;
   }
   d*=finish;
 }else if(kind==2){
   vec2 a=repeat2(u/1.1);
   vec2 b=repeat2(vec2(u.x+u.y,u.y-u.x)*8.);
   float v=min(max(b.x*.42,b.y*2.8),max((.5-b.x)*2.8,(.5-b.y)*.42));
   float tread=aa(v,.133);
   d*=.81+.29*tread+.26*g+.17*small-.29*aa(min(a.x,a.y),.005);
   shine=.3+.15*tread;
 }else if(kind==4){
   float q=fract((u.x*(an.y>.72?1.:1.1)+u.y)*2.92);
   d=mix(d,vec3(.115,.126,.128),smoothstep(.49,.51,q));d*=1.+.29*g+.13*small;
 }else if(shutter && kind==8){
   d=texture(gateFinish,tc).rgb;
   shine=.09;
 }else if(kind==8){
   vec2 gateUV=tc;
   if(an.x>.9&&tc.x>.111&&tc.x<.889){
    if(tc.y>.18&&tc.y<.84){
      gateUV.y=(tc.y-.511)*1.98+.511;
      if(gateUV.y<.18||gateUV.y>.84)gateUV.y=.165;
    }
   }
   float k=texture(mark,gateUV,-.35).r;
   d=mix(base,vec3(.115,.161,.236),k);
   d*=1.+.243*g+.076*small+.16*frost;
   float x=abs(tc.x-.5),y=abs(tc.y-.511);
   d*=1.-.55*aa(x-.255,.0015)-.39*aa(y-.128,.0016)*step(.254,x);
   d*=1.-.24*exp(-max(0.,1.-tc.y)*18.);
   shine=.09;
 }else if(kind==9){
   float q=fract((an.y>.72?p.z*15.:p.y*13.5));
   d*=.22+smoothstep(.38,.66,q)*.93+.13*small;
 }else if(kind>=20){
   float id=float(kind-20);vec2 c=vec2(mod(id,4.),floor(id/4.));
   if(texture(labels,(clamp(tc,0.,1.)+c)/vec2(4.,6.),-.25).r<.49)discard;
   if(kind==29){color=vec4(base*1.18,1.);return;}
   d*=.99+g*.2;
 }else if(kind==6||kind==11){
   d=mix(d,vec3(.79,.889,.96),.11+.39*pow(1.-abs(dot(N,V)),2.)+.09*sin(refl.y*16.)+.11*g);
   shine=.63;alpha=kind==11?.195:1.;
   if(kind==11&&p.z>84.&&height>6.8) {
     float glare=.18*aa(mod(refl.x*2.4+refl.y,1.)-.5,.052);
     d=vec3(.066,.145,.173)+.043*g+.029*sin(11.*refl.y)+glare;
     lit=vec3(1.12);shine=.27;alpha=.18+.31*pow(1.-abs(dot(N,V)),3.);
   }
 }else{
   d*=1.+.167*g+.097*small+.113*frost;
   if(kind==7){d*=.81+.33*aa(fract(((truckUV?u.y:p.y)+u.x)*28.)-.5,.123);shine=.02;}
   else shine=kind==10?.34:.095;
 }
 if(kind==5 && p.z>${deckEnd.toFixed(3)}){color=vec4(d*1.22,1.);return;}
 float hot=clamp(refl.y,0.,1.);
 float spec=(.095+.78*pow(hot,11.)+.32*pow(hot,3.)*(.52+sin(refl.x*12.)*.44))*shine;
 if(st.y< -1.1 && !moving){
   // Wall-mounted hardware has no lightmap. Give the bevels a high key light.
   lit=vec3(.86+.28*N.y+.1*abs(N.z));
   spec+=.26*pow(max(0.,dot(refl,normalize(vec3(.76,.53,.38)))),17.);
 }
 // Unbaked expansion: warm pools beneath each bay, darker beam seats,
 // cold overhead light and reflected furnace glow above the casting floor.
 if(p.z>84.5 && st.x<0.){
   float level=p.y+1.818097;
   float key=.73+.19*N.y+.115*dot(N,normalize(vec3(.35,.6,-.8)));
   float pool=.5+.5*cos((p.z-91.)*1.0472);
   float falloff=.7+.3*smoothstep(0.,.58,abs(level));
   lit=vec3((key+.18*pool)*falloff);
   if(p.z>124. && p.z<174.){
     float run=.5+.5*cos((p.z-130.)*.69813);
     float bay=.5+.5*cos(p.x*.62832);
     lit=vec3((key+.27*run*bay)*(.77+.23*smoothstep(0.,4.,min(p.z-124.,174.-p.z))));
     if(level<.3) {
       lit*=.66+.34*smoothstep(1.,3.,abs(p.x-33.));
       // Soft contact shadows below the two parked SG-1s.
       vec2 delta=vec2(abs(p.x-79.),min(abs(p.z-138.),abs(p.z-145.)));
       lit*=.42+.58*smoothstep(0.,.95,length(max(delta-vec2(3.6,1.1),0.)));
     }
   }
   if(p.z>219.){
     float orange=exp(-abs(level+59.2)*.055);
     float row=.5+.5*cos((p.z-344.)*.20944);
     lit=vec3(.84,.9,1.)*(key*.79+.19*row)+vec3(1.,.26,.044)*orange;
   }
 }
 vec3 col=d*lit+spec*lit*vec3(1.,.89,.77);
 // Dust-softened shadows cast across the roadway by the west pier line.
 if(p.z < -10.7 && abs(p.x)<5.91 && height<.14 && height>-.02){
   if(p.z<=${deckEnd.toFixed(3)} && kind==0 && N.y>.99){
     float x=abs(p.x);
     float white=aa(p.x,.074)*dash(p.z+12.623,1.05)
                +aa(x-4.98,.0335);
     col=mix(col,vec3(1.16,.976,.813),white);
     col=mix(col,vec3(1.156,.826,.332),aa(x-5.351,.076));
   }
   vec2 q=p.xz+vec2(7.396,16.87);
   float footprint=abs(mod(q.y-.32*q.x+${pitch / 2},${pitch})-${pitch / 2});
   float penumbra=smoothstep(2.05,3.96,footprint);
   col*=1.-.26*(1.-penumbra)*(1.-smoothstep(3.8,7.65,q.x));
   col*=.77+.23*smoothstep(.18,2.,5.9-abs(p.x));
   float barrierZ=-56.04;
   col*=.64+.36*smoothstep(.28,.96,abs(p.z-barrierZ-(p.x<0.?-.18*(p.x+3.335):.16*(p.x-3.335))));
 }
 if(kind==16)col*=.699+.303*smoothstep(.01,.37,min(abs(abs(p.x+11.1875)-.956),1.));
 col*=vec3(.975,.924,.872)*(.87+.116*min(lit.r,1.4));
 if(abs(p.y-player.y)<.2){
  vec2 delta=player.xz-p.xz;
  col*=1.-.61*exp(-dot(delta,delta)*6.);
 }
 vec3 offset=p-truckBody[3].xyz;
 if(dot(offset,offset)<4600.){
   mat3 inv=transpose(mat3(truckBody));
   vec3 q=inv*offset;
   if(abs(q.y)<.23 && N.y>.6)
     col*=.43+.57*smoothstep(0.,.96,length(max(abs(q.xz)-vec2(3.35,.94),0.)));
   float lamp=0.;
   vec2 reach=q.z<0.?beams.xz:beams.yw;
   if(reach.x>0. && q.x<3.83+reach.x)lamp+=beam(q,inv*N,vec3(3.83,1.32,.97),.117,.142,26.);
   if(reach.y>0. && q.x<1.7+reach.y)lamp+=beam(q,inv*N,vec3(1.7,2.665,.45),.066,.088,65.);
   col+=(d+.14)*lamp*vec3(1.,.92,.73);
 }
 if(power>0.){vec3 r=flash-p;col+=(d+.18)*vec3(1.,.63,.26)*max(.15,dot(normalize(r),N))*power*3.75/(1.+dot(r,r));}
 if(p.z< -10.69 || kind==19 || (eye.z< -10.6 && p.z> -10.69 && p.z<30.)){
   float dust=1.-exp(-.0123*dist-.011*max(0.,-p.y-4.));
   col=mix(col*vec3(1.094,1.,.93),vec3(.766,.543,.401),dust);
 }
 col=max(vec3(0.),(col-.068)*1.074+.046);
 if(p.z< -140.)col=mix(col,valley(V),smoothstep(140.,${fadeEnd.toFixed(1)},-p.z));
 color=vec4(col,alpha);
}
void main(){
 shade();
 if(kind==12) return;
 if(kind==19 || p.z< -10.69 || (eye.z< -10.6 && p.z<30.)){
   float d=distance(p,eye);
   if(d>110.) color.rgb=mix(color.rgb,valley((eye-p)/d),smoothstep(110.,200.,d));
 }else color.rgb=throughAir(color.rgb,p);
}`,
);
const soldier = program(
  `
${skin}
layout(location=1) in vec3 N;
layout(location=2) in vec2 uv;
layout(location=5) in vec3 tinta;
out vec3 restPoint; out vec3 tint,pos,nrm;out vec2 lens; out vec2 tc;
void main(){
 mat4 m=transformVertex();restPoint=P;
 lens=P.xy-vec2(-.00014,.12081);tint=tinta;pos=(m*vec4(P,1.)).xyz;gl_Position=pv*vec4(pos,1.);
 nrm=mat3(m)*N;tc=uv;
}`,
  `
in vec3 nrm;in vec2 tc;uniform sampler2D atlas;uniform float emitting,plain,pulse;uniform vec3 source,exposure;
in vec3 tint,pos;in vec2 lens; uniform float sight,heat;out vec4 color;
uniform vec2 transfer;
${haze}
${cells}
${suitMarks}
void main(){
 if(sight>.5){
 vec2 q=abs(lens);if(max(max(q.x,q.y),.7071*(q.x+q.y))<.0321)discard;
 }
 vec3 n=normalize(nrm);
 vec3 base=texture(atlas,tc,-.46).rgb;if(plain>.5)base=sqrt(tint);
 if(markCount>0)wearSuit(base,n,pos);
 float key=max(0.,dot(n,normalize(vec3(.59,.93,.33))));
 float rim=max(0.,dot(n,normalize(vec3(-.46,.56,-.81))));
 vec3 light=vec3(.51,.503,.49)+.126*n.y+key*vec3(.49,.445,.375)+rim*vec3(.292,.284,.285);
 vec3 diffuse=base*light*exposure+.055*pow(rim,5.);
 diffuse=mix(diffuse,base*1.23+vec3(.055,.012,0.),emitting);
 if(heat>.0){
   vec3 hot=vec3(1.,.984,.92) * (.916+.06*key+.024*rim) + .045*base;
   diffuse=mix(diffuse,hot,heat);
 }
 if(transfer.x!=0.){
   bool building=transfer.x>0.;
   float age=transfer.x*(transfer.y-cellTime(pos,building));
   if(age<0.) discard;
   float rim=1.-smoothstep(0.,building?.055:.18,age);
   diffuse=mix(diffuse,vec3(.06,.60,1.32)+vec3(.9,.43,.1)*pow(rim,4.),rim);
 }
 diffuse+=pulse*vec3(1.,.56,.211)*.132/(.113+dot(pos-source,pos-source));
 color=vec4(pos.z>26.5 ? throughAir(diffuse,pos) : diffuse,1.);
}`,
);
const sprite = program(
  `
layout(location=0) in vec3 markPosition;
layout(location=1) in vec3 markUV;
uniform mat4 pv;uniform vec3 center,ex,ey,viewer;uniform float style;
out vec2 uv;out float visible,clarity;out vec3 grate;
void main(){
 visible=clarity=1.;grate=vec3(0.);
 if(style==2.){
   uv=markUV.xy;
   grate=vec3(markPosition.xz,markUV.z);
   visible=markUV.z>1.5?(markPosition.z<50.?4.:${gateTop.toFixed(7)})-markPosition.y:markUV.z>0.?markPosition.x+7.531:1.;
   clarity=1.-smoothstep(55.,200.,distance(viewer,markPosition));
   gl_Position=pv*vec4(markPosition,1.);
   return;
 }
 uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=pv*vec4(center+ex*uv.x+ey*uv.y,1.);}
`,
  `
in vec2 uv;in float visible,clarity;in vec3 grate;uniform vec3 ink;uniform float style;out vec4 color;
void main(){
 float d=length(uv);if(d>1.||visible<0.)discard;
 if(style>2.5){color=vec4(ink,.57*(1.-smoothstep(.0,1.,d)));return;}
 float intensity=.33*pow(1.-d,3.)+.068*pow(1.-abs(uv.x),3.)*exp(-abs(uv.y)*34.);
 if(style>0.5){
  float angle=atan(uv.y,uv.x);
  float s=sin(angle*7.)*.135+.4+.052*cos(13.*angle);
  intensity=smoothstep(0.,.43,s-d)+exp(-d*4.);
 }
 if(style>1.5){
  if(grate.z<0.){
   vec2 v=(grate.x< -10.185?grate.xy:grate.yx)*vec2(13.5,8.);
   vec2 bars=abs(fract(v+.5)-.5);
   if(bars.x>.085 && bars.y>.081)discard;
  }
  float q=sin(21.*atan(uv.y,uv.x))*.063+.052*cos(5.*atan(uv.y,uv.x));
  if(d>.85+q)discard;
  color=vec4(ink*(.15+smoothstep(.4,.62,d+q)*.768),clarity*(1.-smoothstep(.58,.89,d)));return;
 }
 color=vec4(ink*intensity,1.);
}`,
);
let mapVAO,
  mapRanges,
  bridgeVAO,
  bridgeCount,
  texs = [],
  markTex;
const mat4 = (p, n, m) => gl.uniformMatrix4fv(unit(p, n), false, m),
  u3 = (p, n, v) => gl.uniform3fv(unit(p, n), v),
  u1 = (p, n, v) => gl.uniform1f(unit(p, n), v);
function texture(data, w, h, wrap = false, mipmaps = false) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (w)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      w > 0 ? gl.R8 : gl.RGBA,
      Math.abs(w),
      h,
      0,
      w > 0 ? gl.RED : gl.RGBA,
      gl.UNSIGNED_BYTE,
      data,
    );
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
  if (w || mipmaps) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  if (!wrap)
    for (let p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  return t;
}
function noiseTexture() {
  let seed = 8173;
  const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5;
  let w = 512,
    buf = new Uint8Array(w * w * 4),
    layer = new Float32Array(w * w);
  for (let s = 4; s <= 512; s *= 2) {
    let cells = Float32Array.from({ length: s * s }, rng);
    for (let j = 0; j < w; j++)
      for (let i = 0; i < w; i++) {
        let x = (i * s) / w,
          y = (j * s) / w,
          a = x | 0,
          b = y | 0,
          c = (a + 1) % s,
          d = (b + 1) % s;
        x = step(0, 1, x - a);
        y = step(0, 1, y - b);
        layer[i + j * w] +=
          ((cells[a + b * s] * (1 - x) + cells[c + b * s] * x) * (1 - y) +
            (cells[a + d * s] * (1 - x) + cells[c + d * s] * x) * y) *
          0.315;
      }
  }
  for (let i = 0; i < w * w; i++) {
    buf[4 * i] = Math.round(255 * sat(0.5 + layer[i]));
    buf[i * 4 + 1] = 128 + 255 * rng();
    buf[i * 4 + 2] = 128 + 255 * rng();
    buf[i * 4 + 3] = 255;
  }
  return texture(buf, -w, w, true);
}
function mapBuffer(vertices) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  createBuffer(vertices);
  let off = 0;
  [3, 3, 2, 1, 3, 2].forEach((size, id) => {
    gl.enableVertexAttribArray(id);
    gl.vertexAttribPointer(id, size, gl.FLOAT, false, 56, off);
    off += size * 4;
  });
  gl.bindVertexArray(null);
  return vao;
}
let drawStation, controls, supplies, drawPlant;
const controlWorld = m => mat4(scene, 'world', m);
async function loadLevel() {
  const [m, v, l, txt, logo, sky, finish, delta, rig, switches, kit, foundry, gateFinish] = await Promise.all([
    resource('models/Legioner-RPK29.glb.bin').then(decode),
    resource('maps/sg1.mesh.bin'),
    resource('textures/sg1-light.jpg', 'image'),
    resource('textures/labels.bin'),
    resource('textures/hyperion.bin'),
    resource('textures/mars.jpg', 'image'),
    resource('textures/door.jpg', 'image'),
    loadDelta(),
    loadStation(),
    resource('models/airlock.bin'),
    resource('textures/repair-kit.webp', 'image'),
    resource('maps/foundry.bin'),
    resource('textures/gate.webp', 'image'),
  ]);

  game.model = m;
  const world = new Float32Array(v);
  game.deltaModel = delta;
  initBattle(game,map.cargo);
  // Identify complete triangles of the control-room leaf within its frame.
  // Keep the jamb, dark recess and balcony in the static wall.
  for (let i=0;i<world.length;i+=42) {
    let leaf=true;
    for(let j=i;j<i+42;j+=14){
      const x=world[j], y=world[j+1], z=world[j+2];
      if(x< -7.531||x> -6.541||y<4.224||y>6.474||z<87.725||z>87.872) leaf=false;
    }
    if(leaf) for(let j=i;j<i+42;j+=14) world[j+8]+=1000;
  }
  const extra=[];
  drawPlant=preparePlant(world,map,foundry,mapBuffer,extra,game);
  game.warehouseClearance = warehouseClearance(world,map.batches);
  const surfaces = mapSurfaces(world,map,instances,()=>game.deployment);
  surfaces.push(...extra);
  supplies = prepareSupplies(texture(kit,0,0,false,true),kitPosition,surfaces);
  kit.close();
  controls = prepareControls(switches, mapBuffer, surfaces, game);
  drawStation = prepareStation(rig,surfaces,()=>game.stationTime);
  game.shotRay = (origin, direction, limit) => traceSurfaces(surfaces,origin,direction,limit);
  mapVAO = mapBuffer(world);
  const [, , begin, count] = map.batches.find(([g, t]) => !g && !t);
  mapRanges = staticRanges(world, begin, count);
  const span = bridgeMesh(deckEnd);
  // The distant bridge copies share the same triangle index.
  const mesh = makeMesh(span, Array.from({length:span.length/42}, (_,i)=>42*i));
  for (let i=0;i<pairs;i++) {
    const matrix = tr(0,0,-i*repeatLength);
    surfaces.push({mesh, matrix:()=>matrix});
  }
  bridgeVAO = mapBuffer(span);
  bridgeCount = span.length / 14;
  texs = [
    texture(l),
    noiseTexture(),
    texture(new Uint8Array(txt), 2048, 768),
    texture(new Uint8Array(logo), 1184, 568),
    texture(sky),
    texture(finish, 0, 0, false, true),
    texture(controls.glyphs, 1024, 64),
    texture(signAtlas(),0,0,false,true),
    texture(gateFinish,0,0,false,true),
  ];
  gateFinish.close();
  finish.close?.();
  sky.close?.();
  l.close?.();
}
function billboard(pv, c, a, b, col, s) {
  gl.useProgram(sprite);
  gl.bindVertexArray(null);
  mat4(sprite, 'pv', pv);
  u3(sprite, 'center', c);
  u3(sprite, 'ex', a);
  u3(sprite, 'ey', b);
  u3(sprite, 'ink', col);
  u1(sprite, 'style', s);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function aimFactor() {
  return aimBlend(game);
}
const drawMap = (begin, count) => gl.drawArrays(gl.TRIANGLES, begin, count);
function renderFrame(w, h) {
  const stage = game.reconstruction && stageAt(game.reconstruction.time);
  if (stage?.phase === 'tunnel') {
    drawTunnel(w, h, stage.progress);
    distort(w, h, live.life, 0, 1, false, 1 - game.speed);
    return;
  }
  const shot = stage && recoveryCamera(game, stage, w / h);
  const falling = stage?.phase === 'collapse' ? stage.progress : stage?.phase === 'disperse' ? 1 : null;
  const av = poseAt(game.model, game.mode, game.clock, falling);
  const truck=game.truck, ride=truck.ride;
  const ad = shot ? 0 : aimFactor(),
    crouch = live.crouch,
    fx = shot ? 0 : Math.max(flare(game.mode, game.clock), game.flashTimer);
  const fatigue = shot ? 0 : impairment(game);
  const motion = game.footing && !shot ? footingPose(game.footing) : null;
  const down = motion?.weight || 0;
  const body = shot?.body ?? actorTransform();
  const head = down && trans(body, av.center('Head'));
  const injecting = game.injection != null && !shot;
  const lean = injecting && !game.third ? glance(game.injection) : 0;
  const view = sightView(game,live,EYE,motion,ad);
  const { eyeY, bob } = view;
  let eye = view.eye,
    look = game.yaw + (game.third ? game.orbit : 0),
    tilt = game.pitch + game.kick * 0.016;
  // A gentle roll keeps the sight direction fixed.
  if (down && game.third) tilt = tilt*(1-.55*down) - .21*down;
  if (motion && !game.third) {
    tilt = tilt*(1-down*.85) + motion.pitch;
    look += motion.turn;
    if (down) {
      const headEye = trans(mul(body,av.world[game.model.ix.Head]),[0,.084,.09]);
      eye = mixv(eye,headEye,down);
      const start = [game.player.x,eye[1],game.player.z];
      const shift = diff(eye,start), length = Math.hypot(...shift);
      if (length > .10) {
        const toward = norm(shift);
        eye = vadd(start,toward,Math.min(length,Math.max(0,ray(start,toward).t-.09)));
      }
    }
  }
  const roll = .023 * fatigue * Math.sin(live.life*2.23) +
    (motion && !game.third ? motion.roll : 0);
  let [rt, dir] = basisCam(look - .3*lean, Math.max(-1.49,Math.min(1.49,tilt*(1-lean) - 1.23*lean)));
  if (roll) rt = norm(vadd(rt,cross(rt,dir),roll));
  if (shot) {
    eye = shot.eye;
    dir = shot.dir;
    rt = shot.right;
  } else if (ride) {
    if (ride.phase!=='drive') {
      // Follow the pivot towards the open window so the rear pillar does
      // not hide the driver's change of seats. Reverse on the way out.
      const follow=step(1.79,3.58,ride.time);
      const target=trans(truck.base,mixv([.83,1.56,ride.side*1.05],[.919,1.987,ride.local[14]],follow));
      const offset=diff(trans(truck.base,mixv([-1.28,2.48,ride.side*3.52],[.832,2.165,ride.side*2.375],follow)),target);
      const n=norm(offset);
      eye=vadd(target,n,Math.min(Math.hypot(...offset),Math.max(.4,ray(target,n).t-.1)));
      dir=norm(diff(target,eye));
      rt=norm(cross(dir,[0,1,0]));
    } else if(game.third) {
      [rt,dir]=basisCam(look,Math.max(-.94,Math.min(.05,tilt-.11)));
      const start=trans(truck.base,[0,2.91,0]), back=dir.map(v=>-v);
      eye=vadd(start,back,Math.min(game.distance+4.8,Math.max(.35,ray(start,back).t-.32)));
    } else {
      eye=trans(mul(body,av.world[game.model.ix.Head]),[0,.128,.038]);
      const direction=v=>trans(truck.body,[-v[2],v[1],v[0]],0);
      [rt,dir]=basisCam(ride.look,tilt).map(direction);
    }
  } else if (game.third) {
    let start = [game.player.x, 1.35 - 0.28*crouch + hop() - (motion?.drop || 0)*.6, game.player.z];
    if (down) start = mixv(start,mixv(trans(body,av.center('Pelvis')),head,.39),down);
    const delta = vadd(
        rt.map((x) => 0.592 * x),
        dir,
        -game.distance,
      ),
      n = norm(delta);
    eye = vadd(
      start,
      n,
      Math.max(0.055, Math.min(Math.hypot(...delta), ray(start, n, 0).t - 0.147)),
    );
  }
  const lift = game.third || shot ? 1 : live.visor;
  const hybrid = game.hybrid && lift < 1;
  const fov = shot?.fov ?? (ride && !game.third ? view.fov+9 : view.fov);
  let up = cross(rt, dir),
    pv = project(eye, dir, rt, fov, w / h);
  let muzzle = Array.from(av.center('Muzzle')),
    hot = trans(body, muzzle);
  gl.viewport(0, 0, w, h);
  gl.depthMask(true);
  gl.clearColor(0.09, 0.105, 0.12, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  const lamps = stage?.phase === 'build' ? [] : null;
  const stationGlow = drawStation(pv, eye, game.stationTime, live.life, lamps, texs[1]);
  gl.useProgram(scene);
  mat4(scene, 'pv', pv);
  u3(scene, 'eye', eye);
  u3(scene, 'flash', hot);
  u1(scene, 'power', fx);
  u1(scene,'slideDoor',game.deployment.slide);
  const shadow = down || falling != null ? trans(body,av.center("Pelvis")) : [game.player.x, 0, game.player.z];
  shadow[1] = stage?.phase === 'open' ? -100 : falling != null ? game.reconstruction.site.y : game.altitude;
  u3(scene, 'player', shadow);
  mat4(scene,'truckBody',truck.body);
  gl.uniform4fv(unit(scene,'beams'),lampReach(game));
  u1(
    scene,
    'chamber',
    (game.air.vacuum ? 1 : -1) * (game.air.cycling ? 2 + game.air.remaining : 1),
  );
  texs.forEach((t, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(unit(scene, ['lightmap', 'detail', 'labels', 'mark', 'martian', 'doorFinish', 'glyphs', 'plantLabels', 'gateFinish'][i]), i);
  });
  drawPlant(gl,pv,eye,controlWorld,drawMap);
  game.drawTruck(gl,eye,controlWorld,drawMap,false);
  controls.render(pv,controlWorld,false);
  gl.bindVertexArray(mapVAO);
  let glass = false;
  for (let [g, t, begin, count] of map.batches) {
    if (!g && !t) {
      mat4(scene, 'world', I);
      drawVisible(pv, mapRanges, drawMap);
      if (bridgeVisible(pv, eye)) {
        gl.bindVertexArray(bridgeVAO);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, bridgeCount, pairs);
        gl.bindVertexArray(mapVAO);
      }
      continue;
    }
    if (t && !glass) {
      glass = true;
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    if (g === 101 || g === 102) {
      if ((g === 101 && eye[2] < 26.4 && !rampGate.lift) || (g === 102 && eye[2] > 0)) continue;
      for (const { center, matrix } of instances.get(g)) {
        if (dot(dir, diff(center, eye)) < -4.3) continue;
        mat4(scene, 'world', matrix);
        gl.drawArrays(gl.TRIANGLES, begin, count);
      }
      continue;
    }
    if (g && !inView(pv, doorBounds[(g - 1) >> 1])) continue;
    mat4(scene, 'world', !g ? I : map.doors[(g - 1) >> 1][g % 2 ? 'transform' : 'handle']);
    drawMap(begin, count);
  }
  controls.render(pv,controlWorld,true);
  // The squad now patrols from level start. Skip the entire group behind
  // the passage gate, then cull individuals outside the camera frustum.
  const visibleDelta = Math.max(game.player.z,eye[2]) < 26.5 && !rampGate.lift ? [] : combatants(game).filter(e=>{
    if(Math.hypot(...diff(e.points.pelvis,eye))>=200) return false;
    if (e.dead) return true; // the dropped rifle can lie beyond the body
    const [x,y,z]=e.points.pelvis;
    return inView(pv,[x-2,y-2,z-2,x+2,y+2,z+2]);
  });
  const layer = $('targets');
  if (hybrid && !game.open && lift === 0) drawTargets(layer,game,visibleDelta,eye,pv);
  else if (!layer.hidden) layer.hidden = true;
  for (const e of visibleDelta) {
    const p=e.points;
    const floor=e.office && p.pelvis[1]>4.1 ? e.y : ground;
    if(p.pelvis[1]>floor+1.4 || dot(dir,diff(p.pelvis,eye))< -2) continue;
    const shade=(v,w,d)=>billboard(pv,[v[0],floor+.012,v[2]],[w,0,0],[0,0,d],[.035,.024,.017],3);
    shade(p.pelvis,.52,.48);
    if(e.dead) shade(p.neck,.4,.4);
    for (const foot of [p.leftFoot,p.rightFoot])
      if(foot[1]<floor+.26) shade(foot,.235,.24);
  }
  if (shot && stage.phase !== 'open') {
    const fade = stage.phase === 'disperse' ? 1 - stage.progress :
      stage.phase === 'build' ? step(.05, .16, stage.progress) : 1;
    const contact = (bone, size) => {
      const point = trans(body, av.center(bone));
      const radius = size * fade;
      if (point[1] - shadow[1] > .56 || radius <= 0) return;
      point[1] = shadow[1] + .011;
      billboard(pv, point, [radius,0,0], [0,0,radius], [.035,.024,.017], 3);
    };
    contact('Foot.L', .25);
    contact('Foot.R', .25);
    if (falling != null) {
      contact('Chest', .53);
      contact('Head', .34);
      contact('Forearm.L', .28);
      contact('Forearm.R', .28);
    }
  }
  if (game.marks.length) {
    gl.useProgram(sprite);
    mat4(sprite, 'pv', pv);
    u3(sprite, 'viewer',eye);
    u3(sprite, 'ink', [.37,.325,.249]);
    u1(sprite, 'style', 2);
    drawMarks(game.marks);
  }
  gl.blendFunc(gl.ONE, gl.ONE);
  stationGlow?.(billboard, rt, up);
  for (let l of map.lights) {
    const pt = l.slice(0, 3),
      diff0 = diff(pt, eye);
    if (dot(dir, diff0) < 0.15 || Math.hypot(...diff0) > 30) continue;
    billboard(
      pv,
      pt,
      rt.map((t) => t * l[6] * 2.57),
      up.map((t) => t * l[6] * 1.8),
      l.slice(3, 6),
      0,
    );
  }
  for(const enemy of visibleDelta) {
    if(enemy.flash>0)
      billboard(pv, enemy.muzzle, rt.map(x=>x*.28), up.map(x=>x*.21), [2.3,1.16,.32], 1);
  }
  if (game.sparks.length)
    for (let s of game.sparks) if(Math.hypot(...diff(s.p,eye))<200)
      billboard(
        pv,
        s.p,
        rt.map((x) => x * s.life * 0.21),
        up.map((x) => x * s.life * 0.21),
        [1.6, 0.82, 0.25],
        1,
      );
  gl.activeTexture(gl.TEXTURE0);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.useProgram(soldier);
  mat4(soldier, 'pose[0]', av.pose);
  u1(soldier, 'pulse', fx);
  u3(soldier, 'source', muzzle);
  u3(soldier, 'eye', eye);
  let lit = 0.97 + 0.074 * Math.cos(game.player.z * 1.256);
  u3(
    soldier,
    'exposure',
    game.player.x < -5.5 && game.player.z < 20.25 && game.player.z > 15.6
      ? [0.974, 1.032, 1.088]
      : [lit * 1.066, lit * 0.96, lit * 0.852],
  );
  const scars = game.vitals.marks;
  const markCount = unit(soldier,'markCount');
  if (scars?.length) gl.uniform4fv(unit(soldier,'scars[0]'), scars.flat());
  function draw(d, vp, m, part = null, actor = null) {
    let [idx, count] = part || [d.elements, d.count];
    if (!count) return;
    gl.bindVertexArray(d.vao);
    mat4(soldier, 'pv', vp);
    u1(soldier, 'sight', !actor && d.node === game.model.ix.Optic && !game.third && ad > 0.73 ? 1 : 0);
    gl.uniform1i(markCount, !actor && !d.rigid && !d.emit ? scars?.length || 0 : 0);
    u1(soldier, 'emitting', d.emit);
    u1(soldier, 'plain', d.tex ? 0 : 1);
    u1(soldier, 'rigid', d.rigid ? 1 : 0);
    gl.bindTexture(gl.TEXTURE_2D, d.tex || (actor || game.model).textures[0]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
    mat4(soldier, 'object', m);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  }
  if (Math.hypot(eye[0]-kitPosition[12],eye[2]-kitPosition[14]) < 20)
    for (const item of supplies.kit) draw(item,pv,kitPosition);
  // Use the ordinary depth-tested draw for heat returns. A wall hides the
  // same parts in both channels, and the local weapon is never a heat source.
  if (visibleDelta.length) {
    const model=game.deltaModel;
    u1(soldier, 'pulse', 0);
    for (const enemy of visibleDelta) {
      if(dot(dir,diff(enemy.points.pelvis,eye)) < -2.5) continue;
      u1(soldier,'heat', !enemy.dead && hybrid ? 1-step(0,.32,lift) : 0);
      mat4(soldier,'pose[0]',enemy.pose);
      for (const d of model.draws) draw(d,pv,I,null,model);
    }
    u1(soldier, 'heat', 0);
    u1(soldier, 'pulse', fx);
    mat4(soldier, 'pose[0]', av.pose);
  }
  const direction = stage?.phase === 'build' ? 1 : stage?.phase === 'disperse' ? -1 : 0;
  const transfer = unit(soldier, 'transfer');
  const bodyVP = mul(pv, body);
  const tools = injecting ? injectorMatrices(av, game.model.ix, game.injection) : null;
  function drawInjector(vp) {
    if (!tools?.syringe) return;
    draw(supplies.syringe,vp,tools.syringe);
    draw(supplies.plunger,vp,tools.plunger);
  }
  if (game.third && !shot) drawInjector(bodyVP);
  for (let d of game.model.draws) {
    if (d.node === game.model.ix.Spent) {
      for (const drop of game.drops) draw(d, pv, drop.matrix);
    } else if (shot) {
      if (stage.phase === 'open') continue;
      gl.uniform2f(transfer, direction, stage.progress);
      draw(d, bodyVP, av.world[d.node]);
      gl.uniform2f(transfer, 0, 0);
    } else if (game.third) draw(d, bodyVP, av.world[d.node]);
    else if (ride) {
      if(!d.rigid) {
        draw(d,bodyVP,I,d.lower);
        draw(d,bodyVP,I,d.legs);
        draw(d,bodyVP,I,d.fps);
      }
    } else if (!d.rigid && game.pitch < -0.5 && !lean && !down) {
      let chest = Array.from(av.center('Chest'));
      let chestCam = [chest[0], eyeY + bob - game.altitude, chest[2] + 0.202];
      let [rr, dd] = basisCam(Math.PI, tilt);
      draw(d, project(chestCam, dd, rr, fov, w / h), I, d.lower);
    }
  }
  // Let the interior and driver show through the tinted panes.
  gl.useProgram(scene);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  game.drawTruck(gl,eye,controlWorld,drawMap,true);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.useProgram(soldier);
  // Test against the world and bodies before the first-person depth clear.
  if(game.tracers?.length) {
    drawTracers(game.tracers,pv,eye,h,fov);
    gl.useProgram(soldier);
  }
  if (shot) {
    drawSquares(game.model, av, body, pv, stage, lamps, h);
  } else if (!game.third && !ride) {
    // The weapon layer uses the animated palms, magazine and barrel of the full body.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const {socket,aimdir,wr,wu,hstep,fov:gunFov}=weaponView(game,live,av,view,motion,ad,roll,lean,tools);
    const vp=project(socket,aimdir,wr,gunFov,w/h,.062);
    // Repose the elbows only for the narrow first-person projection. The rifle,
    // both wrists and the world skeleton keep the authored animation.
    // Restore first-person arm placement as the camera leaves the helmet.
    // Waiting for the final frame lets the left pauldron cross the lens.
    for (let side of ['L', 'R']) {
      // The wall brace twists the left shoulder across the helmet.
      const armBlend = motion?.wall && side === 'L' ? 1 : 1-step(.4,.98,down);
      if (!armBlend || (side === 'L' && lean > .42)) continue;
      const get = (n) => Array.from(av.center(n + '.' + side));
      let palm = get('Hand'),
        elbow = get('Forearm'),
        root = get('UpperArm'),
        left = side === 'L' ? 1 : -1;
      function aimSegment(bone, oldStart, oldEnd, newStart, wanted) {
        const a = norm(diff(oldEnd, oldStart)),
          b = norm(mixv(a, norm(wanted), armBlend));
        const rotation = local({ rotation: norm([...cross(a, b), 1 + dot(a, b)]) });
        const move = mul(tr(...newStart), mul(rotation, tr(...oldStart.map((x) => -x))));
        const at = 16 * game.model.g.skins[0].joints.indexOf(game.model.ix[bone + '.' + side]);
        av.pose.set(mul(move, av.pose.subarray(at, at + 16)), at);
        return trans(move, oldEnd);
      }
      const aimElbow = [left * 0.182 - palm[0] * 0.17, -0.158 - 0.048 * hstep, -0.196];
      let end = aimSegment('Forearm', palm, elbow, palm, aimElbow);
      aimSegment('UpperArm', elbow, root, end, [left * 0.123, -0.138, -0.273]);
    }
    mat4(soldier, 'pose[0]', av.pose);
    for (let d of game.model.draws) {
      if (['Spent', 'Hatch.L', 'Recess.L'].includes(game.model.g.nodes[d.node].name)) continue;
      if (!d.rigid) {
        if (lean > .54 || down > .82) draw(d, vp, I, d.lower);
        if (down > .45) draw(d,vp,I,d.legs);
        draw(d, vp, I, d.fps);
      }
      else if (game.mode !== 'Carry') draw(d, vp, av.world[d.node]);
    }
    if (lean) drawInjector(vp);
    if (fx > 0.005) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      billboard(
        vp,
        muzzle,
        wr.map((x) => x * 0.24),
        wu.map((x) => x * 0.23),
        [2.62 * fx, 1.46 * fx, 0.423 * fx],
        1,
      );
    }
  } else if (fx > 0.005) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    billboard(
      pv,
      hot,
      rt.map((x) => x * 0.363),
      up.map((x) => x * 0.334),
      [2.62 * fx, 1.49 * fx, 0.52 * fx],
      1,
    );
  }
  gl.bindVertexArray(null);
  gl.disable(gl.BLEND);
  gl.depthMask(true);
  if (stage?.phase === 'open' && stage.progress < .24)
    drawTunnel(w, h, 1 + stage.progress);
  const blur = Math.max(game.air.vision, .19 * fatigue);
  const doubleVision = blur + (1 - blur) * .48 * headWound(game);
  distort(w, h, live.life, shot ? 0 : doubleVision, lift, hybrid, 1 - game.speed);
}

export { aimFactor, renderFrame, loadLevel };

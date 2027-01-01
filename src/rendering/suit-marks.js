import { markLimit } from '../physics/suit.js';

// Evaluate in bind space on the actual triangles, avoiding a second skin,
// depth offsets, atlas seams and mirrored copies on the opposite limb.
export const suitMarks = `
in vec3 restPoint;
uniform int markCount;
uniform vec4 scars[${markLimit*2}];
void wearSuit(inout vec3 base,inout vec3 n, vec3 pos) {
  vec3 dx=dFdx(pos), dy=dFdy(pos);
  vec3 rx=dFdx(restPoint), ry=dFdy(restPoint);
  vec3 face=normalize(cross(rx,ry));
  bool nomex=base.r>base.g*1.23 && base.b>base.g*.52 && base.r<.5;
  bool glass=base.r>.65 && base.g<.15;
  for (int i=0;i<markCount;i++) {
    vec4 hit=scars[2*i], plane=scars[2*i+1];
    vec3 d=(restPoint-hit.xyz)/plane.w;
    if(dot(d,d)>1. || abs(dot(d,plane.xyz))>.28 || abs(dot(face,plane.xyz))<.52) continue;
    // Nomex is the warm brown portion of the suit atlas. Ignore hard
    // chest plates, the visor lens and the exposed face under the visor.
    bool cloth=hit.w>2.5 || (hit.w<1.5 && nomex);
    if(!cloth && (hit.w<.5 || glass)) continue;
    vec3 tangent=normalize(cross(plane.xyz,abs(plane.y)>.91?vec3(1,0,0):vec3(0,1,0)));
    vec2 q=vec2(dot(d,tangent),dot(d,cross(plane.xyz,tangent)));
    float angle=atan(q.y,q.x);
    float r=length(q);
    float grit=randomCell(floor(restPoint*890.));
    float cut=sin(angle*7.+hit.x*37.)*.06+sin(angle*13.)*.045+(grit-.5)*.11;
    float aa=clamp((length(rx)+length(ry))*.27/plane.w,.025,.28);
    if(cloth){
      float tear=r+cut-.18*pow(abs(sin(5.*angle+hit.y*20.)),12.);
      float threads=smoothstep(.32,.52,tear)*(.6+.4*cos(angle*28.+grit));
      vec3 hole=mix(vec3(.033,.021,.017),vec3(.79,.58,.34),threads);
      base*=.38+.62*smoothstep(.32,.94,r);
      base=mix(base,hole,1.-smoothstep(.51-aa,.51+aa,tear));
    }else{
      // Perturb the lighting normal along the concave bowl. The worn
      // steel lip catches light on the opposite side from the depression.
      float depth=dot(dx,cross(dy,n));
      if(abs(depth)>1e-12) {
        vec3 slope=(dot(rx,d)*cross(dy,n)+dot(ry,d)*cross(n,dx))/depth;
        float bowl=1.-smoothstep(.32,.68,r);
        float lip=1.-smoothstep(.0,.18,abs(r-.73));
        n=normalize(n-slope*(2.45*bowl-.83*lip));
      }
      float worn=r+.6*cut;
      vec3 steel=mix(vec3(.065,.054,.046),vec3(.6,.59,.55),smoothstep(.18,.7,worn));
      steel*=.78+.35*grit;
      base=mix(base,steel,1.-smoothstep(.66-aa,.66+aa,worn+cut));
    }
  }
}
`;

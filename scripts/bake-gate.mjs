// Offline, from the repository root with Node and ImageMagick 7.
// One 250 px/m paint and contact-shadow bake shared by both sides of all eight gates.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';

const mask=gunzipSync(readFileSync('assets/textures/hyperion.bin'));
const width=1900,height=1000,rgb=Buffer.alloc(width*height*3);
let seed=2179;
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const lerp=(a,b,t)=>a+(b-a)*t;
function sample(data,w,x,y) {
  const i=Math.floor(x)+w*Math.floor(y);
  return lerp(lerp(data[i],data[i+1],x%1),lerp(data[i+w],data[i+w+1],x%1),y%1);
}
function grain(sx,sy=sx) {
  const w=Math.ceil(width/sx)+1,h=Math.ceil(height/sy)+1;
  const grid=Float32Array.from({length:w*h},()=>random()-.5);
  return (x,y)=>sample(grid,w,x/sx,y/sy);
}
const fine=grain(3),mottle=grain(12),dust=grain(39),streak=grain(6,112);
const yellow=[226,184,59],navy=[30,42,63],steel=[134,131,123];
const fade=(d,s)=>Math.exp(-Math.abs(d)/s);
function joint(d) {
  return 1-.75*fade(d,1.8)-.15*fade(d,9)+.28*fade(d-3,1.4);
}
for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
  const u=(x+.5)/width,v=(y+.5)/height;
  const ink=sample(mask,1184,u*1183,v*567)/255;
  const dx=Math.abs(x-width/2),dy=Math.abs(y-511);
  const seam=dx-width*.255,edge=Math.min(width/2-dx,y,height-y-30);
  const dirt=.12*dust(x,y)+.11*mottle(x,y)+.08*fine(x,y)+.05*(random()-.5);
  let light=(1+dirt+(.04+.13*v*v)*streak(x,y))*joint(seam);
  if(seam>0) light*=joint(dy-128);
  light*=1-.36*fade(edge,24)-.12*Math.pow(v,5);
  // Occlusion under the guides, their two end clamps and the rubber sweep.
  const rail=dx-3.21*250;
  light*=1-.64*fade(Math.hypot(rail,Math.max(0,22-y,y-523)),17);
  for(const cy of [42,497]) {
    light*=1-.44*fade(Math.hypot(Math.max(0,Math.abs(rail)-26),Math.max(0,Math.abs(y-cy-4)-13)),9);
  }
  const dist=Math.min(Math.abs(seam),Math.abs(edge),seam>0?Math.abs(dy-128):999);
  let chip=dirt+.083*streak(x,y)+.16*fade(dist,4)>.146 ? .89 : 0;
  // Recessed fasteners along both panel joints.
  const radius=Math.hypot(Math.abs(seam)-15,Math.min(Math.abs(y-22),Math.abs(y-948),Math.abs(dy-151)));
  if(radius<10) {
    light*=1-.29*fade(radius,7)-.51*fade(radius-5,1.5);
    if(radius<5) { chip=1; light+=.16*Math.sin(y); }
  }
  for(let c=0;c<3;c++) rgb[(y*width+x)*3+c]=Math.min(255,Math.round(light*lerp(lerp(yellow[c],navy[c],ink),steel[c],chip)));
}
execFileSync('magick',['-size',width+'x'+height,'-depth','8','rgb:-','-quality','94','assets/textures/gate.webp'],{input:rgb});

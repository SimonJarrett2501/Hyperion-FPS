import { profileHeight } from './profiles.js';
import { datum } from '../levels/gates.js';
import { bay, inLookout, flights, solids } from '../levels/plant.js';

const cells = new Map();
const cell = x=>Math.floor(x/5);
for(const b of solids) {
  for(let x=cell(b[0]-.32);x<=cell(b[3]+.32);x++)
    for(let z=cell(b[2]-.32);z<=cell(b[5]+.32);z++) {
      const key=x+256*z;
      if(!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(b);
    }
}
const empty=[];
export const nearbyPlant = (x,z)=>cells.get(cell(x)+256*cell(z)) ?? empty;
export function plantFloor(x,z,feet,step=.09) {
  let floor=profileHeight(x,z,feet,step);
  if(inLookout(x,z) && bay.floor<=feet+step) floor=Math.max(floor,bay.floor);
  for(const [a,,c,d,y,f] of nearbyPlant(x,z)) {
    if(x>=a && x<=d && z>=c && z<=f && y<=feet+step && y>floor) floor=y;
  }
  for(const s of flights) {
    const t=(s.across ? x-s.x : z-s.z)*s.dir;
    if(Math.abs(s.across ? z-s.z : x-s.x)>s.width/2 || t<0 || t>s.length+.001) continue;
    const h=datum+s.base+s.height*t/s.length;
    if(h<=feet+Math.max(.145,step)) floor=Math.max(floor,h);
  }
  return floor;
}
export function plantRoof(x,z,feet) {
  let roof=profileHeight(x,z,feet,0,true);
  if(inLookout(x,z)) roof=Math.min(roof,feet>=4.1 ? bay.roof : 4.207);
  for(const [a,b,c,d,,f] of nearbyPlant(x,z))
    if(x>=a && x<=d && z>=c && z<=f && b>feet+.28) roof=Math.min(roof,b);
  for(const s of flights) {
    const t=(s.across ? x-s.x : z-s.z)*s.dir;
    if(Math.abs(s.across ? z-s.z : x-s.x)>s.width/2 || t<0 || t>s.length) continue;
    const y=datum+s.base+s.height*t/s.length-.1;
    if(y>feet+.28) roof=Math.min(roof,y);
  }
  return roof;
}

import { rampHeight,station } from '../levels/layout.js';
import { blocks,solids } from '../levels/plant.js';
import { map } from '../levels/sg1.js';
import { halfLength,halfWidth,localXZ } from './drive.js';
import { trans } from '../core/math.js';

// SAT on the truck's two axes and the two obstacle axes. Cargo angles use
// the map's clockwise XZ convention. Vertical gate bounds remain live.
export function overlaps(x,z,yaw,length,width,b,a=0) {
  const dx=(b[0]+b[3])/2-x,dz=(b[2]+b[5])/2-z;
  const l=(b[3]-b[0])/2,w=(b[5]-b[2])/2;
  const s=Math.sin(yaw), c=Math.cos(yaw), u=Math.sin(a),v=Math.cos(a);
  const f=Math.abs(s*v+c*u), r=Math.abs(c*v-s*u);
  return Math.abs(dx*s-dz*c)<length+f*l+r*w &&
    Math.abs(dx*c+dz*s)<width+r*l+f*w &&
    Math.abs(dx*v-dz*u)<l+f*length+r*width &&
    Math.abs(dx*u+dz*v)<w+r*length+f*width;
}
const lanes=new Map(), bin=z=>Math.floor(z/8);
function add(b,metal,a=0) {
  if(b[4]<rampHeight(88)+.04 || b[1]>2.84 || b[5]<-60) return;
  const item={b,metal,a};
  for(let k=bin(b[2]-9);k<=bin(b[5]+9);k++) {
    if(!lanes.has(k)) lanes.set(k,[]);
    lanes.get(k).push(item);
  }
}
const finishes=new Map(blocks.map(q=>[q.b,q.finish]));
for(const b of solids) {
  const finish=finishes.get(b);
  add(b,!['wall','floor','foundryWall'].includes(finish));
}
const metal=new Set(map.metalSolids);
map.solids.forEach((b,i)=>{
  if(Math.abs(b[2]-88.007)>.0001 && b[2]<88.5) add(b,metal.has(i));
});
for(const [x,y,z,a] of map.cargo) add([x-1.45,y,z-3.51,x+1.45,y+2.604,z+3.51],true,a);
add([station.x-.3,0,station.z-.7,station.x+.3,1.65,station.z+.2],true);
for(const [x,y,z,a] of map.barriers) add([x-3.3,y,z-.401,x+3.3,y+1.2,z+.401],false,a);
// Side openings on the bridges only carry pedestrians.
const rail={metal:true};
export function obstacle(x,z,yaw,length=halfLength,width=halfWidth,height=2.83) {
  const extent=Math.abs(Math.sin(yaw))*length+Math.abs(Math.cos(yaw))*width;
  if(z<map.barriers[0][2]+length)return rail;
  if(z>221 && Math.abs(Math.abs(x)-16.8)+extent>3.64) return rail;
  for(const item of lanes.get(bin(z)) || []) {
    const {b,a}=item;
    const floor=rampHeight(Math.max(b[2],Math.min(b[5],z)));
    if(b[1]>=floor+height || b[4]<=floor+.04) continue;
    if(overlaps(x,z,yaw,length,width,b,a))return item;
  }
  return null;
}
export function gateOccupied(t,g) {
  return !!t && overlaps(t.x,t.z,t.yaw,halfLength+.12,halfWidth+.1,g.bounds);
}
export function doorClear(t,side) {
  const [x,,z]=trans(t.base,[1,0,2.12*side]);
  return !obstacle(x,z,t.yaw,.95,.75,2.16);
}

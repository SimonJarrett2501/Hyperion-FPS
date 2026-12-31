// The GLB's girders and concrete haunches are convex XY sections extruded
// along Z. Use their quantized corners directly so the gaps stay passable.
import { datum } from '../levels/gates.js';
import { foundryZ } from '../levels/plant.js';

const runs=new Map(), empty=[];
const bin=z=>Math.floor(z/5);
const near=z=>runs.get(bin(z)) ?? empty;
export function indexProfiles(buffer) {
  runs.clear();
  const q=new Int16Array(buffer);
  for(let i=0;i<q.length;) {
    const material=q[i++], count=q[i++];
    const stop=i+9*count;
    if(![0,1,8].includes(material)) { i=stop; continue; }
    let z0=Infinity,z1=-Infinity;
    const points=[];
    for(;i<stop;i+=3) {
      const x=q[i]/256,y=datum+q[i+1]/256,z=foundryZ+q[i+2]/256;
      z0=Math.min(z0,z); z1=Math.max(z1,z);
      if(!points.some(p=>p[0]===x && p[1]===y)) points.push([x,y]);
    }
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const left=Math.min(...xs),right=Math.max(...xs);
    if(right-left>90) continue; // outer shell already has continuous bounds
    const profile={points,left,right,low:Math.min(...ys),high:Math.max(...ys),z0,z1};
    for(let b=bin(z0-.25);b<=bin(z1+.25);b++) {
      if(!runs.has(b)) runs.set(b,[]);
      runs.get(b).push(profile);
    }
  }
}

// A convex section reaches its extremes either at a vertex in the selected
// band or where an edge meets a band boundary. Interior chords are harmless.
function range(points,axis,lo,hi) {
  let min=Infinity,max=-Infinity;
  const add=t=>{min=Math.min(min,t);max=Math.max(max,t)};
  for(let i=0;i<points.length;i++) {
    const p=points[i],a=p[axis],b=p[1-axis];
    if(a>=lo && a<=hi) add(b);
    for(let j=0;j<i;j++) {
      const q=points[j],c=q[axis];
      if(a===c) continue;
      const slope=(q[1-axis]-b)/(c-a);
      if((a-lo)*(c-lo)<=0) add(b+(lo-a)*slope);
      if(hi!==lo && (a-hi)*(c-hi)<=0) add(b+(hi-a)*slope);
    }
  }
  return [min,max];
}
export function profileHeight(x,z,feet,step,roof=false) {
  let result=roof ? Infinity : -Infinity;
  for(const p of near(z)) {
    if(z<p.z0 || z>p.z1 || x<p.left || x>p.right) continue;
    const [bottom,top]=range(p.points,0,x,x);
    if(roof) {
      if(bottom>feet+.28) result=Math.min(result,bottom);
    } else if(top<=feet+step) result=Math.max(result,top);
  }
  return result;
}
export function profileWalls(x,z,bottom,top,push) {
  const r=.214;
  for(const p of near(z)) {
    if(p.high<=bottom || p.low>=top || z<p.z0-r || z>p.z1+r || x<p.left-r || x>p.right+r) continue;
    // Do not catch the boot radius on the uphill side of its own support.
    if(x>=p.left && x<=p.right && range(p.points,0,x,x)[1]<=bottom) continue;
    const [a,b]=range(p.points,1,bottom,top);
    push(Math.max(a,Math.min(x,b)),Math.max(p.z0,Math.min(z,p.z1)),r,p.high>top-.12);
  }
}

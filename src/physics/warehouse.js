import { bodyRadius } from './cargo.js';
import { clip, triangle } from './surfaces.js';
import { rampHeight } from '../levels/layout.js';

// Bin the actual undersides, including the sloped corbels and the suspended
// lamps. Do not turn the lowest lamp into a ceiling across the entire hall.
export function warehouseClearance(data, batches) {
  const cells = new Map();
  const key = (x,z) => Math.floor(x) + 128*Math.floor(z);
  for (const [id,glass,start,count] of batches) {
    if (id || glass) continue;
    for (let i=start*14; i<(start+count)*14; i+=42) {
      if (data[i+2]<57.9 || data[i+1]<rampHeight(58)+3.7) continue;
      if (![0,3,5,6].includes(data[i+8])) continue;
      const poly=triangle(data,i);
      const [a,b,c]=poly;
      if (Math.abs((a[0]-b[0])*(a[2]-c[2])-(a[2]-b[2])*(a[0]-c[0])) < 1e-7) continue;
      const y=Math.min(a[1],b[1],c[1]);
      if (y<rampHeight(58)+3.7) continue;
      const left=Math.min(a[0],b[0],c[0])-bodyRadius, right=Math.max(a[0],b[0],c[0])+bodyRadius;
      const front=Math.min(a[2],b[2],c[2])-bodyRadius, back=Math.max(a[2],b[2],c[2])+bodyRadius;
      const face={poly,y,left,right,front,back};
      for(let x=Math.floor(left);x<=right;x++) for(let z=Math.floor(front);z<=back;z++) {
        const k=key(x,z);
        if (!cells.has(k)) cells.set(k,[]);
        cells.get(k).push(face);
      }
    }
  }
  for(const list of cells.values()) list.sort((a,b)=>a.y-b.y);
  return (x,z) => {
    let height=Infinity;
    const list=cells.get(key(x,z));
    if (!list) return height;
    for(const face of list) {
      if (face.y>=height) break;
      if (x<face.left || x>face.right || z<face.front || z>face.back) continue;
      let p=clip(face.poly,0,1,x+bodyRadius);
      p=clip(p,0,-1,x-bodyRadius);
      p=clip(p,2,1,z+bodyRadius);
      p=clip(p,2,-1,z-bodyRadius);
      for(const v of p) height=Math.min(height,v[1]);
    }
    return height;
  };
}

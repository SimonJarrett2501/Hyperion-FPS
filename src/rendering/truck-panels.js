// The exported SG-1 contains stacked brick faces, including the lights and
// paint. Cut the covered portion out of the supporting triangle once, before
// building either the render buffer or the shot BVH. Preserve all attributes.
import { cross,diff,dot,norm } from '../core/math.js';

const tolerance=.005; // metres between almost coplanar skins
const pos=(data,i)=>[data[i],data[i+1],data[i+2]];

function face(data,i) {
  const p=[pos(data,i),pos(data,i+14),pos(data,i+28)];
  const normal=cross(diff(p[1],p[0]),diff(p[2],p[0]));
  const area=Math.hypot(...normal);
  const n=norm(normal);
  const range=f=>[0,1,2].map(k=>f(p[0][k],p[1][k],p[2][k]));
  // The red and amber lenses are slightly recessed into yellow bricks.
  // Check all corners since baked vertex lighting varies across a face.
  const paint=[i,i+14,i+28].some(j=>{
    const r=data[j+9],g=data[j+10],b=data[j+11];
    return (r>.15 && g<.54*r && b<.05) || (b>.36 && b>.76*r && r>.38);
  });
  return {i,p,n,area,paint,min:range(Math.min),max:range(Math.max)};
}

function cut(poly,edges) {
  const outside=[];
  let inner=poly;
  for(const {n,d} of edges) {
    const left=[],right=[];
    let a=inner.at(-1), da=dot(n,a)-d;
    for(const b of inner) {
      const db=dot(n,b)-d;
      if((da<0)!==(db<0)) {
        const t=da/(da-db);
        const v=a.map((x,k)=>x+(b[k]-x)*t);
        left.push(v);
        right.push(v);
      }
      (db<0?right:left).push(b);
      a=b; da=db;
    }
    if(left.length<3)return [poly];
    if(right.length>=3)outside.push(right);
    inner=left;
  }
  return outside;
}

function subtract(data,back,front) {
  front.edges??=front.p.map((a,k)=>{
    const n=norm(cross(front.n,diff(front.p[(k+1)%3],a)));
    return {n,d:dot(n,a)};
  });
  // Touching along a shared edge does not constitute overlap.
  if(front.edges.some(({n,d})=>back.p.every(p=>dot(n,p)<=d+1e-6)))return;
  back.fragments??=[[0,14,28].map(j=>Array.from(data.subarray(back.i+j,back.i+j+14)))];
  back.fragments=back.fragments.flatMap(poly=>cut(poly,front.edges));
}

export function fitPanels(data) {
  const faces=[];
  for(let i=0;i<data.length;i+=42) {
    const f=face(data,i);
    if(f.area>1e-9)faces.push(f);
  }
  // Sweep the long axis. Never cut across two independently moving parts.
  const sorted=faces.slice().sort((a,b)=>a.min[0]-b.min[0]);
  for(let i=0;i<sorted.length;i++) {
    const a=sorted[i];
    for(let j=i+1;j<sorted.length;j++) {
      const b=sorted[j];
      if(b.min[0]>a.max[0]+tolerance)break;
      if(b.max[1]<a.min[1]-tolerance || b.min[1]>a.max[1]+tolerance ||
         b.max[2]<a.min[2]-tolerance || b.min[2]>a.max[2]+tolerance)continue;
      const parallel=dot(a.n,b.n);
      if(Math.abs(parallel)<.9998)continue;
      const limit=parallel<0 ? .0001 : tolerance;
      const plane=dot(a.n,a.p[0]);
      if(b.p.some(p=>Math.abs(dot(a.n,p)-plane)>limit))continue;
      const offset=dot(a.n,b.p[0])-plane;
      const onTop=a.paint!==b.paint ? b.paint :
        Math.abs(offset)>.00005 ? offset>0 : b.area<a.area;
      if(onTop)subtract(data,a,b);
      else subtract(data,b,a);
    }
  }
  const out=[];
  for(const f of faces) {
    if(!f.fragments)out.push(...data.subarray(f.i,f.i+42));
    else for(const poly of f.fragments)for(let k=2;k<poly.length;k++) {
      const a=poly[0],b=poly[k-1],c=poly[k];
      if(Math.hypot(...cross(diff(b,a),diff(c,a)))>1e-9)out.push(...a,...b,...c);
    }
  }
  return new Float32Array(out);
}

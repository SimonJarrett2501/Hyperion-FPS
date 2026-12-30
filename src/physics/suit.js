import { diff, cross, norm } from '../core/math.js';
import { inverseDir, triangleDistance } from './surfaces.js';

// Record the intersection in the unposed mesh. The same barycentric point
// then follows skin weights, the visor hinge and first-person arm adjustments.
export const markLimit = 48;
export function suitSurface(positions, indices, joints, weights, names) {
  return { positions, indices, joints, weights, names, posed:new Float32Array(positions.length) };
}

function skinVertices(mesh, pose) {
  const {positions, posed, joints, weights} = mesh;
  for (let i=0, j=0; i<positions.length; i+=3, j+=4) {
    const x=positions[i], y=positions[i+1], z=positions[i+2];
    let a=0,b=0,c=0;
    for (let k=j;k<j+4;k++) {
      const w=weights[k];
      if (!w) continue;
      const m=16*joints[k];
      a+=w*(x*pose[m]   + y*pose[m+4] + z*pose[m+8]  + pose[m+12]);
      b+=w*(x*pose[m+1] + y*pose[m+5] + z*pose[m+9]  + pose[m+13]);
      c+=w*(x*pose[m+2] + y*pose[m+6] + z*pose[m+10] + pose[m+14]);
    }
    posed[i]=a;
    posed[i+1]=b;
    posed[i+2]=c;
  }
}

// A capsule has already been hit. Resolve the visible skin for cosmetics
// only, up to the first obstruction in the world. Never mark a near miss.
export function stampSuit(vitals, mesh, pose, body, origin, dir, limit) {
  const {positions, indices, posed, names, joints} = mesh;
  const o=inverseDir(body,diff(origin,body.slice(12,15))), d=inverseDir(body,dir);
  skinVertices(mesh,pose);
  let face=-1, u, v;
  const uv=[0,0];
  for (let i=0;i<indices.length;i+=3) {
    const t=triangleDistance(posed,3*indices[i],o,d,3*indices[i+1],3*indices[i+2],uv);
    if (t>0 && t<limit) {
      limit=t;
      face=i;
      [u,v]=uv;
    }
  }
  if (face<0) return;
  const joint=names[joints[4*indices[face]]];
  const helmet=/^(Head|Sensor|Respirator)$/.test(joint);
  const limb=/^(Pauldron|UpperArm|Forearm|Hand|Thigh|Tasset|Shin|Foot|Toe)\./.test(joint);
  if (!helmet && !limb && !/^(Chest|Pelvis|Spine|Neck)$/.test(joint)) return;
  const point = k => positions.subarray(indices[face+k]*3,indices[face+k]*3+3);
  const a=point(0), ab=diff(point(1),a), ac=diff(point(2),a);
  const center=Array.from(a,(x,i)=>x+u*ab[i]+v*ac[i]);
  const normal=norm(cross(ab,ac));
  // 0 = fabric only, 1 = mixed limb, 2 = hard shell.
  const marks=vitals.marks ??= [];
  if (marks.length >= markLimit) marks.shift();
  marks.push([...center, helmet ? 2 : limb ? 1 : 0, ...normal, .037]);
}

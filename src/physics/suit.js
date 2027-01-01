import { diff, cross, norm, clamp } from '../core/math.js';
import { inverseDir, triangleDistance } from './surfaces.js';

// The diffuse atlas contains both yellow painted plates and yellow suit
// inserts. Retain only the colour class, then check the actual joint below.
const brown = 1, yellow = 2;
export function suitMask({data,width,height}) {
  const pixels = new Uint8Array(width*height);
  for (let i=0;i<pixels.length;i++) {
    const r=data[i*4], g=data[i*4+1], b=data[i*4+2];
    if (r>g*1.23 && b>g*.52 && r<128) pixels[i]=brown;
    else if (g>b*1.8 && r>b*2) pixels[i]=yellow;
  }
  return {pixels,width,height};
}

function surfaceMaterial(mesh,joint,face,u,v) {
  if (/^(Head|Sensor|Respirator|Pack|Pauldron|Tasset)\b/.test(joint)) return 'metal';
  const {indices,uv,mask}=mesh;
  let colour;
  if (mask && uv) {
    const {pixels,width,height}=mask;
    const coord = (k,size) => {
      const a=uv[2*indices[face]+k], b=uv[2*indices[face+1]+k], c=uv[2*indices[face+2]+k];
      return clamp(Math.floor((a+u*(b-a)+v*(c-a))*size),0,size-1);
    };
    colour=pixels[coord(1,height)*width+coord(0,width)];
  }
  if (joint==='Chest' && colour!==brown) return 'plate';
  if (colour===brown || colour===yellow || /^(Spine|Neck)$/.test(joint)) return 'suit';
  return 'metal';
}

// Record the intersection in the unposed mesh. The same barycentric point
// then follows skin weights, the visor hinge and first-person arm adjustments.
export const markLimit = 48;
export function suitSurface(positions, indices, joints, weights, names, uv, mask) {
  return { positions, indices, joints, weights, names, uv, mask, posed:new Float32Array(positions.length) };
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

// Capsules identify the anatomical region. The nearest visible triangle
// supplies both its protective layer and the permanent mark.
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
  const material=surfaceMaterial(mesh,joint,face,u,v);
  if (joint==='Pack') return material;
  const helmet=/^(Head|Sensor|Respirator)$/.test(joint);
  const limb=/^(Pauldron|UpperArm|Forearm|Hand|(?:Tip_)?(?:Index|Middle|Ring|Little|Thumb)|Thigh|Tasset|Shin|Foot|Toe)\./.test(joint);
  if (!helmet && !limb && !/^(Chest|Pelvis|Spine|Neck)$/.test(joint)) return;
  const point = k => positions.subarray(indices[face+k]*3,indices[face+k]*3+3);
  const a=point(0), ab=diff(point(1),a), ac=diff(point(2),a);
  const center=Array.from(a,(x,i)=>x+u*ab[i]+v*ac[i]);
  const normal=norm(cross(ab,ac));
  // 3 identifies suit inserts, including yellow fabric on a mixed limb.
  const marks=vitals.marks ??= [];
  if (marks.length >= markLimit) marks.shift();
  const kind = mesh.mask && material==='suit' ? 3 : helmet ? 2 : limb ? 1 : 0;
  marks.push([...center, kind, ...normal, .037]);
  return material;
}

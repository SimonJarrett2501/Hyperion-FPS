import { I, cross, diff, dot, norm, trans, tr, vadd } from '../core/math.js';
import { metalFloor } from '../levels/layout.js';

// The map is already in spatial runs. Keep references to the decoded vertices
// and share a tree across every instance of the same mesh.
const stride = 14;
const vertex = (data, i) => [data[i], data[i+1], data[i+2]];
export function triangle(data, i) {
  return [vertex(data, i), vertex(data, i+stride), vertex(data, i+2*stride)];
}

function tree(data, ids, lo = 0, hi = ids.length) {
  if (hi - lo > 24) {
    const mid = (lo + hi) >> 1;
    const a = tree(data, ids, lo, mid), b = tree(data, ids, mid, hi);
    return { min: a.min.map((v,k) => Math.min(v,b.min[k])),
      max: a.max.map((v,k) => Math.max(v,b.max[k])), a, b };
  }
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (let j = lo; j < hi; j++) {
    for (let i = ids[j]; i < ids[j] + 3*stride; i += stride) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k],data[i+k]);
        max[k] = Math.max(max[k],data[i+k]);
      }
    }
  }
  return { min, max, lo, hi };
}

export function nearby(mesh, center, radius, visit) {
  function query(node) {
    for (let k=0;k<3;k++)
      if (node.min[k]>center[k]+radius || node.max[k]<center[k]-radius) return;
    if (node.a) {
      query(node.a);
      query(node.b);
    } else for (let j=node.lo;j<node.hi;j++) visit(mesh.ids[j]);
  }
  query(mesh.root);
}

function intersects(node, o, d, far) {
  let near = 0;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k] < node.min[k] || o[k] > node.max[k]) return false;
      continue;
    }
    const a = (node.min[k] - o[k])/d[k], b = (node.max[k] - o[k])/d[k];
    near = Math.max(near, Math.min(a,b));
    far = Math.min(far, Math.max(a,b));
    if (far < near) return false;
  }
  return true;
}

// Two-sided Möller–Trumbore intersection. Avoid allocating vectors in
// the inner loop, especially for shots along an entire warehouse aisle.
export function triangleDistance(v,i,o,d,j=i+14,k=i+28,uv=null) {
  const ax=v[i], ay=v[i+1], az=v[i+2];
  const bx=v[j]-ax, by=v[j+1]-ay, bz=v[j+2]-az;
  const cx=v[k]-ax, cy=v[k+1]-ay, cz=v[k+2]-az;
  const px=d[1]*cz-d[2]*cy, py=d[2]*cx-d[0]*cz, pz=d[0]*cy-d[1]*cx;
  const det=bx*px+by*py+bz*pz;
  if (Math.abs(det)<1e-10) return Infinity;
  const x=o[0]-ax, y=o[1]-ay, z=o[2]-az;
  const u=(x*px+y*py+z*pz)/det;
  if (u< -1e-7 || u>1.0000001) return Infinity;
  const qx=y*bz-z*by, qy=z*bx-x*bz, qz=x*by-y*bx;
  const w=(d[0]*qx+d[1]*qy+d[2]*qz)/det;
  if (w< -1e-7 || u+w>1.0000001) return Infinity;
  if (uv) { uv[0]=u; uv[1]=w; }
  return (cx*qx+cy*qy+cz*qz)/det;
}

// Same openings as material 16 in the bridge shader.
function gratingHole([x,,z]) {
  const [a,b] = x < -10.185 ? [x,z] : [z,x];
  return Math.abs(a*13.5-Math.round(a*13.5))>.085 && Math.abs(b*8-Math.round(b*8))>.081;
}

export function inverseDir(m,v) {
  return [0,4,8].map(i => m[i]*v[0]+m[i+1]*v[1]+m[i+2]*v[2]);
}

export function makeMesh(data, ids) {
  return { data, ids, root: tree(data,ids) };
}

export function traceSurfaces(objects, origin, direction, limit = 60) {
  let hit = { t: limit };
  for (const object of objects) {
    const { mesh } = object;
    const { data, ids } = mesh;
    const m = object.matrix();
    const o = m===I ? origin : inverseDir(m, diff(origin,[m[12],m[13],m[14]]));
    const d = m===I ? direction : inverseDir(m,direction);
    function visit(node) {
      if (!intersects(node,o,d,hit.t)) return;
      if (node.a) {
        visit(node.a);
        visit(node.b);
        return;
      }
      for (let j=node.lo;j<node.hi;j++) {
        const i=ids[j], t=triangleDistance(data,i,o,d);
        if (t<=.0001 || t>=hit.t) continue;
        const point=vadd(origin,direction,t);
        if (object.clipTop!=null && point[1]>=object.clipTop) continue;
        if (object.sliding && point[0]< -7.531) continue;
        const kind=data[i+8]%1000;
        if (kind===16 && gratingHole(point)) continue;
        const [a,b,c]=triangle(data,i);
        let normal=norm(cross(diff(b,a),diff(c,a)));
        if (dot(normal,d)>0) normal=normal.map(v=>-v);
        const metal=kind===1 ? metalFloor(point[0],point[2]) : kind!==0 && kind!==19;
        hit={t, point, n:trans(m,normal,0), metal, kind, object, normal, local:vadd(o,d,t)};
      }
    }
    visit(mesh.root);
  }
  return hit;
}

export function mapSurfaces(data, map, instances, deployment) {
  const groups = new Map();
  for (const [group,,first,count] of map.batches) {
    for (let i=first*stride;i<(first+count)*stride;i+=3*stride) {
      const material=data[i+8];
      // Exclude sky, wire overlays and cutout lettering. Shoot the backing.
      if (material===12 || material===13 || material%1000>=20) continue;
      const id=material>=1000 ? -1 : group;
      if (!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(i);
    }
  }
  const objects=[];
  for (const [id,ids] of groups) {
    const mesh=makeMesh(data,ids);
    if (id===0) objects.push({mesh,matrix:()=>I});
    else if (id===-1) objects.push({mesh,sliding:true,matrix:()=>tr(-deployment().slide*1.02,0,0)});
    else if (instances.has(id)) {
      for (const {matrix} of instances.get(id)) objects.push({mesh,matrix:()=>matrix});
    } else {
      const door=map.doors[(id-1)>>1];
      objects.push({mesh,matrix:()=>id%2 ? door.transform : door.handle});
    }
  }
  return objects;
}

// Clip against a rectangle in any two axes, retaining interpolated height
// on roof faces and UV coordinates on impact patches.
export function clip(poly, axis, sign, bound) {
  if (!poly.length) return poly;
  const out=[];
  let a=poly.at(-1), da=sign*(a[axis]-bound);
  for (const b of poly) {
    const db=sign*(b[axis]-bound);
    if ((da>0)!==(db>0)) out.push(vadd(a,diff(b,a),da/(da-db)));
    if (db<=0) out.push(b);
    a=b;
    da=db;
  }
  return out;
}

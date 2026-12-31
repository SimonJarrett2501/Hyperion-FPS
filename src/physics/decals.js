import { diff, dot, cross, norm, vadd, trans } from '../core/math.js';
import { nearby, triangle, clip } from './surfaces.js';

const radius = .052;
const offset = .0015;

// Keep the clipped patch in mesh space. A door, handle or station part
// can move after a hit without leaving a floating mark behind.
export function stamp(marks, hit) {
  const {object, local, normal} = hit;
  if (!object) return;
  const u = norm(cross(normal, Math.abs(normal[1])>.8 ? [1,0,0] : [0,1,0]));
  const v = cross(normal,u);
  const uv = [];
  nearby(object.mesh, local, radius*Math.SQRT2, i => {
    const points = triangle(object.mesh.data,i).map(p => diff(p,local));
    if (points.some(p => Math.abs(dot(p,normal))>.00025)) return;
    let polygon = points.map(p => [dot(p,u)/radius, dot(p,v)/radius]);
    for (const axis of [0,1]) {
      polygon=clip(polygon,axis,1,1);
      polygon=clip(polygon,axis,-1,-1);
    }
    for (let j=2; j<polygon.length; j++)
      uv.push(...polygon[0], ...polygon[j-1], ...polygon[j]);
  });
  if (!uv.length) return;
  marks.push({object, grating:hit.kind===16, center:vadd(local,normal,offset), u, v, uv:new Float32Array(uv)});
  if (marks.length>80) marks.shift();
}

export function writeMarks(marks, buffer) {
  let count=0;
  for (const {object,grating,center,u,v,uv} of marks) {
    const matrix=object.matrix();
    const p=trans(matrix,center), a=trans(matrix,u,0), b=trans(matrix,v,0);
    for (let i=0; i<uv.length; i+=2) {
      const x=uv[i], y=uv[i+1];
      for (let k=0;k<3;k++) buffer[count++]=p[k]+radius*(a[k]*x+b[k]*y);
      buffer[count++]=x;
      buffer[count++]=y;
      buffer[count++]=object.clipTop!=null ? 2 : object.sliding ? 1 : grating ? -1 : 0;
    }
  }
  return count;
}

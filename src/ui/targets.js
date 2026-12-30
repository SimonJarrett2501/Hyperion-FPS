import { diff, mul, norm } from '../core/math.js';

// The Delta meshes use a single rigid joint per vertex. Capture each
// joint's local limits once, including the helmet, boots and rifle.
export function includeMesh(bounds, vertices) {
  for (let i=0; i<vertices.length; i+=9) {
    const box = bounds[vertices[i+8]] ??= [Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for (let j=0; j<3; ++j) {
      box[j] = Math.min(box[j],vertices[i+j]);
      box[j+3] = Math.max(box[j+3],vertices[i+j]);
    }
  }
}

export function targetSquare(bounds, pose, pv, width, height) {
  let l=Infinity, r=-Infinity, t=Infinity, b=-Infinity;
  for (let i=0; i<bounds.length; ++i) {
    const box = bounds[i];
    if (!box) continue;
    const m = mul(pv,pose.subarray(i*16,i*16+16));
    for (let k=0; k<8; ++k) {
      const x=box[k&1 ? 3:0], y=box[k&2 ? 4:1], z=box[k&4 ? 5:2];
      const w=m[3]*x+m[7]*y+m[11]*z+m[15];
      if (w<=.025) continue;
      const u=(m[0]*x+m[4]*y+m[8]*z+m[12])/w;
      const v=(m[1]*x+m[5]*y+m[9]*z+m[13])/w;
      l=Math.min(l,u); r=Math.max(r,u);
      t=Math.min(t,v); b=Math.max(b,v);
    }
  }
  if (l>1 || r< -1 || t>1 || b< -1) return;
  // Clip extreme close-ups to the viewport before measuring the visible hull.
  l=Math.max(-1,l); r=Math.min(1,r); t=Math.max(-1,t); b=Math.min(1,b);
  const size=Math.ceil(Math.max((r-l)*width,(b-t)*height)/2)+8;
  return { x:Math.round((2+l+r)*width/4-size/2), y:Math.round((2-t-b)*height/4-size/2), size };
}

// A peeking shoulder can show a return even if the head is still behind cover.
export function heatVisible(eye, p, ray) {
  for (const point of [p.skull,p.neck,p.pelvis,p.leftShoulder,p.rightShoulder,
    p.leftKnee,p.rightKnee,p.leftFoot,p.rightFoot]) {
    const offset = diff(point,eye), distance = Math.hypot(...offset);
    if (ray(eye,norm(offset),distance).t >= distance) return true;
  }
  return false;
}

export function drawTargets(layer, g, enemies, eye, pv) {
  let count=0;
  for (const enemy of enemies) {
    if (enemy.dead) continue;
    const rect = targetSquare(g.deltaModel.bounds,enemy.pose,pv,innerWidth,innerHeight);
    const locked = g.targetLock?.target === enemy;
    if (!rect || (!locked && !heatVisible(eye,enemy.points,g.shotRay))) continue;
    const box = layer.children[count++] ?? layer.appendChild(document.createElement('div'));
    box.hidden=false;
    box.classList.toggle('locked',locked);
    box.style.transform='translate('+rect.x+'px,'+rect.y+'px)';
    box.style.width=box.style.height=rect.size+'px';
    box.style.opacity=(locked ? .86 : .66)+.14*Math.sin(g.time*5*Math.PI+enemy.id);
  }
  for (let i=count; i<layer.children.length; ++i) layer.children[i].hidden=true;
  layer.hidden = !count;
}

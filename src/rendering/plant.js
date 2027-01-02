import { indexProfiles } from '../physics/profiles.js';
import { I, tr, diff, norm, cross, vadd } from '../core/math.js';
import { clip, makeMesh, traceSurfaces } from '../physics/surfaces.js';
import { staticRanges, drawVisible } from './visibility.js';
import { balconyDoor, bay, blocks, fixtures, flights, gallery, signs, trucks, foundryZ, endShutters } from '../levels/plant.js';
import { fitPanels } from './truck-panels.js';
import { prepareTruck } from './truck.js';
import { gates, rampGate, datum, gateTop } from '../levels/gates.js';
import { roofHeight } from '../levels/layout.js';

const frameFront=87.851, sillHalf=.135;
const finishes = {
  foundryWall:[0,.44,.41,.39],
  wall:[0,.59,.55,.49],floor:[1,.57,.53,.47],deck:[2,.39,.395,.39],
  iron:[3,.22,.23,.24],dark:[3,.1,.115,.124],steel:[10,.45,.46,.46],
  yellow:[3,.9,.59,.115],rust:[3,.55,.21,.085],hazard:[4,.97,.66,.13],
  white:[3,.92,.85,.67],lamp:[5,1,.93,.75],screen:[6,.12,.33,.37],
  gate:[8,.85,.7,.22],label:[47,1,.93,.71],
};
function face(out,corners,n,finish,row=0,rows=1) {
  const uv=[[0,1],[1,1],[1,0],[0,0]];
  for(const i of [0,1,2,0,2,3])
    out.push(...corners[i],...n,uv[i][0],(row+uv[i][1])/rows,...finishes[finish],-1,-1);
}
function cuboid(out,[x,y,z,X,Y,Z],finish,openFront=false) {
  for(const sign of [-1,1]) {
    const a=sign>0?X:x, b=sign>0?Y:y, c=sign>0?Z:z;
    const l=sign>0?x:X, r=sign>0?X:x;
    const j=sign>0?Z:z, k=sign>0?z:Z;
    if(!openFront || sign>0) face(out,[[l,y,c],[r,y,c],[r,Y,c],[l,Y,c]],[0,0,sign],finish);
    face(out,[[a,y,j],[a,y,k],[a,Y,k],[a,Y,j]],[sign,0,0],finish);
    face(out,[[x,b,j],[X,b,j],[X,b,k],[x,b,k]],[0,sign,0],finish);
  }
}
export function plantMesh(out=[]) {
  for(const {b,finish,openFront} of [...blocks].sort((a,b)=>a.b[2]-b.b[2]))
    cuboid(out,b,finish,openFront);
  // The shell supplies the underside. Add the two interior faces.
  for(const [y,n,finish] of [[bay.floor,1,'deck'],[bay.roof,-1,'wall']]) {
    const corners=[[-bay.half,y,bay.back],[bay.half,y,bay.back],
      [bay.nose,y,bay.front],[-bay.nose,y,bay.front]];
    face(out,n>0 ? corners : corners.reverse(),[0,n,0],finish);
  }
  const floor=datum+gallery, {left,right,height}=balconyDoor;
  face(out,[[-bay.half,floor,bay.back],[bay.half,floor,bay.back],
    [bay.half,bay.floor,bay.back],[-bay.half,bay.floor,bay.back]],[0,0,1],'iron');
  // Steel returns from the outer frame to the concrete reveal.
  const front=frameFront, head=floor+height;
  for(const x of [left,right])
    face(out,[[x,floor,front],[x,floor,bay.back],[x,head,bay.back],[x,head,front]],
      [x===left?1:-1,0,0],'iron');
  face(out,[[left,head,front],[right,head,front],[right,head,bay.back],[left,head,bay.back]],
    [0,-1,0],'iron');
  // Straight sloping stringers and continuous handrails along the open flights.
  for(const {x,z,dir,height,length,width,base,across} of flights) {
    const slope=dir*height/length, axis=across?0:2, origin=across?x:z;
    const end=origin+dir*length;
    const beams=[[-.12,.2,'iron'],[1.09,.075,'yellow']];
    if(across) beams.push([.56,.06,'iron']);
    for(const side of [-1,1]) for(const [dy,h,finish] of beams) {
      const a=(across?z:x)+side*width/2,y=datum+base+dy,start=out.length;
      const lo=Math.min(origin,end),hi=Math.max(origin,end);
      cuboid(out,across ? [lo,y,a-.04,hi,y+h,a+.04] : [a-.04,y,lo,a+.04,y+h,hi],finish);
      for(let j=start;j<out.length;j+=14) {
        out[j+1]+=slope*(out[j+axis]-origin);
        out[j+3+axis]-=slope*out[j+4];
        const n=norm(out.slice(j+3,j+6));
        for(let k=0;k<3;k++) out[j+3+k]=n[k];
      }
    }
  }
  const panel=shutter();
  for(const [x,z] of endShutters) {
    for(let i=0;i<panel.length;i+=14)
      out.push(x+panel[i],datum+panel[i+1],z+panel[i+2],...panel.subarray(i+3,i+14));
  }
  for(const [i,{x,y,z,w,dir}] of signs.entries()) {
    const a=x-dir*w*.49,b=x+dir*w*.49;
    face(out,[[a,y-.21,z],[b,y-.21,z],[b,y+.21,z],[a,y+.21,z]],[0,0,dir],'label',i,signs.length);
  }
  return new Float32Array(out);
}
export function signAtlas() {
  const c=document.createElement('canvas');
  c.width=512; c.height=80*signs.length;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#14191c'; ctx.fillRect(0,0,c.width,c.height);
  ctx.font='bold 53px sans-serif';ctx.textAlign='center';
  ctx.fillStyle='#ffdfa0';
  signs.forEach(({text},i)=>ctx.fillText(text,256,58+80*i,472));
  return c;
}
function shutter() {
  const v=[];
  // The two logo faces replace the steel faces, rather than covering them.
  cuboid(v,[-3.8,0,-.11,3.8,4,.11],'iron');
  for(let i=0;i<v.length;i+=14) if(Math.abs(v[i+5])>.9)
    v.splice(i+8,4,...finishes.gate);
  for(const k of [-1,1]) {
    cuboid(v,[-3.79,.01,.111*k-.016,3.79,.12,.111*k+.016],'iron');
    for(const x of [-3.21,3.21]) {
      cuboid(v,[x-.036,1.91,.123*k-.016,x+.036,3.91,.123*k+.016],'steel');
      for(const y of [1.96,3.78]) cuboid(v,[x-.105,y,.13*k-.025,x+.105,y+.105,.13*k+.025],'iron');
    }
  }
  // Reserve lm.x = -3 for metal travelling inside a vertical pocket.
  for(let i=0;i<v.length;i+=14) {
    v[i+12]=-3;
    if(v[i+8]===8) continue; // authored logo UV on both faces
    v[i+6]=v[i+3] ? v[i+2] : v[i];
    v[i+7]=v[i+4] ? v[i+2] : v[i+1];
  }
  return new Float32Array(v);
}

// Cut only the aperture. Clipping all 14 components preserves the original
// vault edge, material and baked lighting on both sides of each opening.
function cutOpening(out,world,i,left,right,head) {
  const tri=[i,i+14,i+28].map(j=>Array.from(world.subarray(j,j+14)));
  const middle=clip(clip(tri,0,-1,left),0,1,right);
  for(const part of [clip(tri,0,1,left),clip(tri,0,-1,right),
                     clip(middle,1,1,datum+gallery),clip(middle,1,-1,head)])
    for(let k=2;k<part.length;k++) out.push(...part[0],...part[k-1],...part[k]);
}

// Join the three rectangular sill beams along the angle bisectors. The
// front and the inclined sides now have identical inner and outer corners.
function mitreSill(world,i) {
  const slope=(bay.half-bay.nose)/(bay.back-bay.front), half=sillHalf;
  const inset=half*(Math.hypot(1,slope)-slope);
  for(let j=i;j<i+42;j+=14) {
    const x=world[j], z=world[j+2];
    if(z>bay.front+half+.001) continue;
    const side=z<bay.front ? 1 : -1;
    world[j]=Math.sign(x)*(bay.nose+side*inset);
    world[j+2]=bay.front-side*half;
  }
}

// Identify the imported roof and trim by their elevations in the SG-1 mesh.
// Return true for faces buried by the new joints.
function fitLookout(world,i,material,width,top,back,crown) {
  const bottom=Math.min(world[i+1],world[i+15],world[i+29]);
  if(top>7.86 && top<7.88) {
    if(material===3 && bottom===top) return true; // old flat roof cap
    // Only the vertical exterior faces extend into the vault. Keep both
    // the interior ceiling and the lighting at the original height.
    if(material===0 && bottom>7.5 && bottom<7.52) {
      for(let j=i;j<i+42;j+=14) if(world[j+1]===top) world[j+1]=crown;
    }
  }
  if(material===3 && bottom>=4.298 && top<=4.488) {
    if(back<bay.front+sillHalf+.001 && width<.25) return true; // square end caps
    mitreSill(world,i);
  }
  return false;
}

// A single 25.64 m edge under the segmented wall leaves subpixel cracks at
// grazing angles. Split it at the exact X coordinates of the upper panels.
function stitchWall(out,[bottom,left,right],seams) {
  const edge=diff(right,left);
  let prev=left;
  for(const x of [...seams].sort((a,b)=>a-b)) {
    if(x<=left[0] || x>=right[0]) continue;
    const next=vadd(left,edge,(x-left[0])/edge[0]);
    out.push(...bottom,...prev,...next);
    prev=next;
  }
  out.push(...bottom,...prev,...right);
}

// SG-1 has a single baked static batch. Retire only the old moving panels,
// remove distant landscape behind this wing and instance the original truck.
export function clearPortals(world,count) {
  const truck=[], parked=[], facade=[], crown=roofHeight(0,bay.front);
  const joint=Math.fround(datum+6);
  const seams=new Set([balconyDoor.left,balconyDoor.right,-bay.half,bay.half]);
  let lower;
  for(let i=0;i<count*14;i+=42) {
    const a=i+14,b=i+28,m=world[i+8];
    const z0=Math.min(world[i+2],world[a+2],world[b+2]);
    const z1=Math.max(world[i+2],world[a+2],world[b+2]);
    const x0=Math.min(world[i],world[a],world[b]),x1=Math.max(world[i],world[a],world[b]);
    const y1=Math.max(world[i+1],world[a+1],world[b+1]);
    if(((z0>11.55 && z1<14.79) || (z0>16.49 && z1<19.73)) &&
       x0>=-15.12 && x1<=-6.9 && y1<=2.84 && [3,6,7,10].includes(m)) {
      // Keep the baked lightmap in each bay. Only the first provides the
      // ordered rigid parts for the driveable model and repair hall.
      // Each flank has a 5 cm white brick buried in the 22 cm stripe.
      // Its end caps pierce the stripe at grazing angles. Retain the slot
      // in the ordered export so indices for the axles and doors stay valid.
      const centre=z1<14.79?13.162:18.1;
      if(x1< -11.085 && Math.min(world[i+1],world[a+1],world[b+1])>2.052 && y1<2.103 &&
         Math.min(Math.abs(z0-centre),Math.abs(z1-centre))>1.16 &&
         Math.max(Math.abs(z0-centre),Math.abs(z1-centre))<1.21)
        world.copyWithin(a,i,i+14);
      parked.push(...world.subarray(i,i+42));
      if(z1<14.79) {
        for(let j=i;j<i+42;j+=14)
          truck.push(world[j]+11.01,world[j+1],world[j+2]-13.162,...world.subarray(j+3,j+12),-1,-1);
      }
      world.copyWithin(a,i,i+14);
      world[i+8]=world[a+8]=world[b+8]=12;
      continue;
    }
    const inside=Math.min(Math.abs(x0),Math.abs(x1))>12.81 && Math.max(Math.abs(x0),Math.abs(x1))<20.43;
    const flush=z0===bay.back && z1===bay.back;
    const wall=m===0 && flush && y1>joint;
    if(wall) {
      seams.add(x0);
      seams.add(x1);
    }
    const base=m===0 && flush && y1===joint && x0<0 && x1>0 &&
      world[a+1]===joint && world[b+1]===joint;
    if(base) lower=[i,a,b].map(j=>Array.from(world.subarray(j,j+14)));
    // End faces buried in the wall (balcony slab and longitudinal beams).
    const cap=m===3 && flush && (y1>7.78 || (x0< -8 && x1> -3.1 && y1<4.23));
    const frame=m===3 && z0>=Math.fround(frameFront) && z1<88.03 && z1===z0 &&
      x0< -7.63 && x1> -6.44 && y1>6.6 && y1<6.64;
    const door=wall && x0<balconyDoor.right && x1>balconyDoor.left;
    const opening=wall && x0<bay.half && x1> -bay.half;
    if(door || (frame && z0<bay.back))
      cutOpening(facade,world,i,balconyDoor.left,balconyDoor.right,datum+gallery+balconyDoor.height);
    if(opening) cutOpening(facade,world,i,-bay.half,bay.half,bay.roof);

    // The passage had two painted gate faces, a slab, handles and a solid
    // backing across the opening. Keep the concrete and both sets of jambs.
    const panel=z0>26.39 && z1<26.73 && x0>=-3.801 && x1<=3.801 && y1<=4.02 && [3,8,10].includes(m);
    const backPlate=z0>=26.909 && z1<=26.931 && (x1-x0>9 || y1>5.99) && m===3;
    const rearPaint=m===8 && z0>26.95 && z1<26.96;
    const discard=z0>=bay.front-sillHalf-.001 && z1<=bay.back+.07 &&
      x0>=-4.38 && x1<=4.38 && fitLookout(world,i,m,x1-x0,y1,z1,crown);
    if(panel || backPlate || rearPaint || discard || base || cap || opening || door || frame || (m===19 && z1>88 && x0<100 && x1> -55) ||
       (inside && z0>87.8 && z1<88.23 && y1<2.2 && [3,8,10].includes(m))) {
      world.copyWithin(a,i,i+14);
      world[i+8]=world[a+8]=world[b+8]=12;
    }
  }
  if(lower) stitchWall(facade,lower,seams);
  return {truck:new Float32Array(truck),parked:new Float32Array(parked),facade};
}

const palette = [
  finishes.foundryWall,[2,.28,.29,.29],[10,.56,.55,.52],[3,.87,.59,.15],
  [10,.72,.71,.66],[3,.32,.33,.34],[10,.61,.46,.21],[3,.17,.15,.13],
  [3,.225,.24,.25],[3,.27,.25,.24],[10,.53,.27,.155],[5,1,.32,.035],
  [10,.27,.265,.26],[10,.15,.14,.14],[5,1,.81,.27]
];
// Decode the supplied full-scale geometry once. The same flat triangles
// feed the material shader, surface raycasts and clipped impact marks.
export function foundryMesh(buffer) {
  const q=new Int16Array(buffer);
  let triangles=0;
  for(let i=0;i<q.length;i+=2+q[i+1]*9) triangles+=q[i+1];
  const v=new Float32Array(triangles*42);
  let i=0,j=0;
  while(i<q.length) {
    const mat=palette[q[i++]], count=q[i++];
    for(let t=0;t<count;t++) {
      const start=j;
      for(let k=0;k<3;k++,j+=14) {
        v[j]=q[i++]/256;
        v[j+1]=datum+q[i++]/256;
        v[j+2]=foundryZ+q[i++]/256;
        v.set(mat,j+8);
        v[j+12]=v[j+13]=-1;
      }
      const a=v.subarray(start,start+3), b=v.subarray(start+14,start+17), c=v.subarray(start+28,start+31);
      const n=norm(cross(diff(b,a),diff(c,a)));
      for(let k=start;k<j;k+=14) v.set(n,k+3);
    }
  }
  return v;
}

// Move the three panes out of the opaque run without duplicating surfaces.
function glazeBay(world,batches) {
  const main=batches[0], end=main[3]*14, glass=[];
  let write=0;
  for(let i=0;i<end;i+=42) {
    if(world[i+8]===6 && world[i+2]>=bay.front-.001 && world[i+2]<=bay.back && Math.abs(world[i])<=bay.half+.001) {
      for(let j=i;j<i+42;j+=14) world[j+8]=11;
      glass.push(...world.subarray(i,i+42));
    } else {
      if(write!==i) world.copyWithin(write,i,i+42);
      write+=42;
    }
  }
  if(!glass.length) return;
  world.set(glass,write);
  main[3]=write/14;
  batches.push([0,true,write/14,glass.length/14]);
}

export function preparePlant(world,map,bytes,buffer,objects,game) {
  indexProfiles(bytes);
  const {truck,parked,facade}=clearPortals(world,map.batches[0][3]);
  glazeBay(world,map.batches);
  map.lights.push(...fixtures);
  const parts=[], extra=[];
  function batch(data,instances,nearZ,farZ,{foundry=false,clipTop}={}) {
    const vao=buffer(data);
    const ids=[];
    for(let i=0;i<data.length;i+=42) if(data[i+8]!==47) ids.push(i);
    const mesh=makeMesh(data,ids);
    for(const matrix of instances) extra.push({mesh,matrix,clipTop});
    parts.push({vao,instances,nearZ,farZ,foundry,count:data.length/14,
      ranges:instances[0]()===I ? staticRanges(data,0,data.length/14) : null});
  }
  batch(plantMesh(facade),[()=>I],25,Infinity);
  batch(foundryMesh(bytes),[()=>I],85,Infinity,{foundry:true});
  batch(shutter(),[()=>rampGate.matrix],-Infinity,227,{clipTop:4});
  batch(shutter(),gates.map(g=>()=>g.matrix),20,Infinity,{clipTop:gateTop});
  batch(fitPanels(parked),[()=>I],-Infinity,220);
  batch(fitPanels(truck),trucks.map(([x,z])=>{
    const m=tr(x,datum,z);
    m[0]=m[10]=-1; // face the open work area
    return ()=>m;
  }),65,224);
  objects.push(...extra);
  if(game.truck) game.drawTruck=prepareTruck(truck,buffer,objects,game);
  game.plantRay=(o,d,t)=>traceSurfaces(extra,o,d,t);
  return (gl,pv,eye,setWorld,draw)=>{
    for(const part of parts) {
      if(eye[2]<part.nearZ||eye[2]>part.farZ) continue;
      // The two high service passages give a sightline from the repair hall.
      // Before it, both lanes at each intervening gate pair can seal the view.
      if(part.foundry && eye[2]<123 && !gates[2].lift && !gates[3].lift) continue;
      gl.bindVertexArray(part.vao);
      for(const matrix of part.instances) {
        setWorld(matrix());
        if(part.ranges) drawVisible(pv,part.ranges,draw);
        else draw(0,part.count);
      }
    }
  };
}

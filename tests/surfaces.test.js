import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { I, tr, rot, mul, trans, diff, dot } from '../src/core/math.js';
import { warehouseClearance } from '../src/physics/warehouse.js';
import { makeMesh, mapSurfaces, traceSurfaces } from '../src/physics/surfaces.js';
import { stamp, writeMarks } from '../src/physics/decals.js';

const map = JSON.parse(readFileSync(new URL('../assets/maps/sg1.json', import.meta.url)));
const bytes = gunzipSync(readFileSync(new URL('../assets/maps/sg1.mesh.bin', import.meta.url)));
const world = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length/4);
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-5, a+' != '+b);

test('head clearance follows trusses, slanted brackets and lamps, leaving the five upper lids accessible', () => {
  const height = warehouseClearance(world,map.batches);
  assert.ok(height(0,67)>7.5 && Number.isFinite(height(0,67)));
  close(height(0,64.85),4.049403);
  close(height(11,64.85),3.536903);
  assert.ok(height(22,64.85)>height(24,64.85)+1);
  const upper=map.cargo.filter(([,y])=>y>0);
  assert.equal(upper.length,5);
  for (const [x,y,z] of upper) assert.ok(height(x,z)>y+2.604+2.004);
});

function vertices(hit) {
  const marks=[];
  stamp(marks,hit);
  assert.equal(marks.length,1);
  const data=new Float32Array(marks[0].uv.length*3);
  return () => {
    assert.equal(writeMarks(marks,data),data.length);
    return Array.from({length:data.length/6},(_,i)=>Array.from(data.slice(i*6,i*6+3)));
  };
}

test('SG-1 and rotated cargo use the visible sloping face with a 1.5 mm normal offset', () => {
  const instances=new Map([[101,map.cargo],[102,map.barriers]].map(([id,items])=>[
    id,items.map(([x,y,z,a])=>({matrix:mul(tr(x,y,z),rot(1,a))})),
  ]));
  for (const d of map.doors) d.transform=d.handle=mul(tr(d.x,0,d.z),rot(1,d.a));
  const objects=mapSurfaces(world,map,instances,()=>({slide:0}));
  const car=traceSurfaces(objects,[-6,1.4,13.162],[-1,0,0]);
  const crate=traceSurfaces(objects,[8.2,0,58.25],[0,0,1]);
  close(car.t,1.221534);
  close(crate.t,.800396);
  assert.ok(car.n[1]>.4 && crate.n[0]>.14);
  for (const hit of [car,crate]) {
    assert.ok(hit.metal);
    for (const p of vertices(hit)()) close(dot(diff(p,hit.point),hit.n),.0015);
  }
  const door=traceSurfaces(objects,[7.1,1,25],[0,0,1]);
  close(door.point[2],26.649);
  const draw=vertices(door), before=draw();
  const d=map.doors.find(d=>d.transform===door.object.matrix());
  const turn=mul(tr(d.x,0,d.z),mul(rot(1,Math.PI/2),tr(-d.x,0,-d.z)));
  d.transform=mul(turn,d.transform);
  draw().forEach((p,i)=>trans(turn,before[i]).forEach((v,k)=>close(v,p[k])));
});

function panel(kind) {
  const data=new Float32Array(42);
  for (const [i,p] of [[0,[0,0,0]],[14,[1,0,0]],[28,[0,0,1]]]) {
    data.set(p,i);
    data[i+8]=kind;
  }
  return {mesh:makeMesh(data,[0]),matrix:()=>I};
}

test('a mark near a thin edge is clipped to the triangle, including on the reverse side', () => {
  const objects=[panel(3)];
  for (const y of [-1,1]) {
    const hit=traceSurfaces(objects,[.004,y,.5],[0,-y,0]);
    const points=vertices(hit)();
    close(Math.min(...points.map(p=>p[0])),0);
    for (const p of points) close(p[1],y*.0015);
  }
  assert.equal(traceSurfaces(objects,[-.004,1,.5],[0,-1,0]).object,undefined);
});

test('shots pass through open spaces in the bridge grating', () => {
  const objects=[panel(16)];
  assert.equal(traceSurfaces(objects,[.06,1,.04],[0,-1,0]).t,60);
  close(traceSurfaces(objects,[.125,1,.04],[0,-1,0]).t,1);
});

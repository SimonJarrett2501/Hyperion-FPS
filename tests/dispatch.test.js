import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { initBattle, battleTick } from '../src/combat/battle.js';
import { tr, mul, rot } from '../src/core/math.js';
import { datum } from '../src/levels/gates.js';
import { addQuartersDoors, bay, blocks, gallery } from '../src/levels/plant.js';
import { plantFloor, plantRoof } from '../src/physics/plant.js';
import { mapSurfaces, traceSurfaces } from '../src/physics/surfaces.js';
import { preparePlant } from '../src/rendering/plant.js';
import { advanceDrop, discard } from '../src/weapons/magazines.js';

const read = name => readFileSync(new URL('../assets/maps/'+name,import.meta.url));
const map = JSON.parse(read('sg1.json'));
const unpack = name => gunzipSync(read(name+'.bin')).buffer;
const near = (a,b) => assert.ok(Math.abs(a-b)<.0001, a+' vs '+b);

test('guards change aisles, visit the lookout and remain supported on their floor', t => {
  let seed=21;
  t.mock.method(Math,'random',()=> (seed=Math.imul(seed,16807)>>>0)/2**32);
  const g={player:{x:0,z:99},altitude:datum,sparks:[]};
  initBattle(g,map.cargo);
  const start=g.guards.map(e=>[e.x,e.z]);
  const moves=g.guards.map(()=>[0,0]);
  const io={eyeY:datum+1.89,ray:()=>({t:0}),sound(){}};
  let visited=false;
  for(let i=0;i<360;i++) {
    battleTick(g,1/30,io);
    for(const [j,e] of g.guards.entries()) {
      near(e.y,plantFloor(e.x,e.z,e.y));
      near(e.y,!e.upper ? datum : e.z<=bay.back ? bay.floor : datum+gallery);
      if(e.z<bay.back) visited=true;
      moves[j][0]=Math.max(moves[j][0],Math.abs(e.x-start[j][0]));
      moves[j][1]=Math.max(moves[j][1],Math.abs(e.z-start[j][1]));
    }
  }
  assert.ok(visited);
  assert.ok(moves.every(([dx,dz])=>dx>1 && dz>.5));
});

test('quarter doors share the original mesh and block shots at the lower elevation',()=>{
  const m=structuredClone(map);
  addQuartersDoors(m);
  assert.equal(m.doors.length,map.doors.length+4);
  assert.ok(m.batches.every((b,i)=>!i || b[1] || !m.batches[i-1][1]));
  m.batches=m.batches.filter(([id])=>id>=25 && id<=32);
  const objects=mapSurfaces(new Float32Array(unpack('sg1.mesh')),m,new Map());
  for(const d of m.doors.slice(-4)) d.transform=d.handle=mul(tr(d.x,d.y,d.z),rot(1,d.a));
  for(const d of m.doors.slice(-4)) {
    const cast=()=>traceSurfaces(objects,[0,datum+.7,d.z],[Math.sign(d.x),0,0],2);
    assert.ok(cast().t<1.3);
    d.transform=d.handle=tr(0,10,0);
    assert.equal(cast().t,2);
  }
});

let warehouse;
function warehouseSurfaces() {
  if(warehouse) return warehouse;
  const m=structuredClone(map), world=new Float32Array(unpack('sg1.mesh'));
  const objects=[];
  preparePlant(world,m,unpack('foundry'),()=>{},objects,{});
  m.batches=m.batches.filter(([group])=>group===0);
  objects.push(...mapSurfaces(world,m,new Map()));
  assert.equal(m.batches.at(-1)[1],true);
  warehouse=objects;
  return objects;
}

test('three glazed faces with no wall between the upper room and the warehouse view',()=>{
  const objects=warehouseSurfaces();
  const front=traceSurfaces(objects,[.6,6.1,91],[0,0,-1]);
  near(front.point[2],bay.front);
  assert.equal(front.kind,11);
  for(const side of [-1,1])
    assert.equal(traceSurfaces(objects,[0,6.1,86.6],[side,0,0]).kind,11);
  let y=datum+gallery;
  for(let z=91;z>=85;z-=.04) {
    y=plantFloor(.6,z,y);
    near(y,traceSurfaces(objects,[.6,6.1,z],[0,-1,0]).point[1]);
    assert.ok(plantRoof(.6,z,y)>y+2);
  }
});

test('the warehouse end wall follows the vault with no gallery edge showing through',()=>{
  const objects=warehouseSurfaces();
  for(const x of [-9.65,-9.4,-8.5,-7.8,-6.2,-4.55,4.55,5.2]) {
    const ceiling=traceSurfaces(objects,[x,7.65,87.6],[0,1,0],1).point[1];
    for(const y of [ceiling-.015,7.6,4.22,4.12,3.8]) {
      const hit=traceSurfaces(objects,[x,y,87.98],[0,0,1],1);
      assert.equal(hit.kind,0,`concrete at ${x}, ${y}`);
      near(hit.point[2],88);
    }
  }
  // Look under the projecting floor, including the old strip of z-fighting.
  for(const x of [-3,-1,0,1,3]) {
    const hit=traceSurfaces(objects,[x,4.15,87.98],[0,0,1],.5);
    assert.equal(hit.kind,0);
    near(hit.point[2],88);
  }
  assert.equal(traceSurfaces(objects,[-7.03,5.9,87.9],[0,0,1],1).object,undefined);
});

test('the three lookout walls reach the warehouse vault',()=>{
  const objects=warehouseSurfaces();
  for(const x of [-2.3,0,2.3]) {
    const hit=traceSurfaces(objects,[x,8.12,84.3],[0,0,1],.8);
    near(hit.point?.[2],bay.front);
  }
  for(const side of [-1,1]) {
    for(const z of [85,86,87.8])
      assert.equal(traceSurfaces(objects,[side*4.5,8.1,z],[-side,0,0],2.3).kind,0);
  }
});

test('both corners of the lower steel band have a continuous mitre',()=>{
  const objects=warehouseSurfaces();
  for(const side of [-1,1]) {
    for(const x of [2.32,2.36,2.40,2.415]) {
      const hit=traceSurfaces(objects,[side*x,4.39,84.3],[0,0,1],.5);
      assert.equal(hit.kind,3);
      near(hit.point[2],bay.front-.135);
    }
  }
});

test('only metal decking is exposed along the wall under the gallery',()=>{
  const top=datum+gallery;
  for(const x of [-7,-4,-1,0,3,6,9]) {
    const finishes=blocks.filter(({b})=>b[0]<x && x<b[3] && b[2]<88.66 && 88.66<b[5]
      && Math.abs(b[4]-top)<.0001).map(o=>o.finish);
    assert.deepEqual(finishes,['deck']);
  }
});

test('neither upper corner opens to the sky above or beside the window wall',()=>{
  const room=blocks.filter(({b})=>b[1]<=7.7 && b[4]>7.7 && b[2]<89 && b[5]>88);
  for(const side of [-1,1]) {
    const front=room.find(({b})=>b[0]<8*side && b[3]>8*side && b[5]>88.2);
    const flank=room.find(({b})=>b[0]<9.9*side && b[3]>9.9*side);
    const ceiling=blocks.find(({b})=>b[1]>7.7 && b[0]<0 && b[3]>0 && b[2]<89 && b[5]>91);
    assert.ok(front.b[5]>=flank.b[2] && front.b[5]>=ceiling.b[2]);
    assert.ok(front.b[4]>=ceiling.b[1] && flank.b[4]>=ceiling.b[1]);
    assert.ok(front.b[side<0 ? 0 : 3]*side>=flank.b[side<0 ? 3 : 0]*side);
  }
});

test('the switchback landing supports a turn tight against the back wall',()=>{
  const y=datum+gallery/2;
  for(const z of [94.82,96.1,96.166,96.37]) {
    for(let x=-9.54;x< -6.25;x+=.05) {
      near(plantFloor(x,z,y),y);
      assert.ok(plantRoof(x,z,y)>y+2);
      near(plantRoof(x,z,datum),y-.2);
    }
  }
});

test('a discarded magazine outlives reload and plays one impact only at actual contact',()=>{
  const sample=t=>({translation:[0,t<1 ? 1.3 : .022,0]});
  const sounds=[];
  const ray=([x,y,z],[,dy],limit)=>dy<0 && y<limit ? {point:[x,0,z]} : {};
  const d=discard(tr(0,35,0),[0,1.3,0],sample,0,ray);
  const tick=()=>advanceDrop(d,1/60,ray,(...args)=>sounds.push(args));
  for(let i=0;i<180;i++) tick();
  assert.ok(d.time>3.2 && d.matrix[13]>0 && d.vertical<0);
  assert.equal(sounds.length,0);
  for(let i=0;i<180;i++) tick();
  near(d.matrix[13],.022);
  assert.deepEqual(sounds,[['magazine-drop',1,[0,0,0]]]);
});

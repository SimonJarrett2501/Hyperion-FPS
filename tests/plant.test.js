import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { diff,norm,vadd } from '../src/core/math.js';
import { preparePlant } from '../src/rendering/plant.js';
import { mapSurfaces,traceSurfaces } from '../src/physics/surfaces.js';
import { stamp,writeMarks } from '../src/physics/decals.js';
import { indexProfiles,profileWalls } from '../src/physics/profiles.js';
import { plantFloor,plantRoof } from '../src/physics/plant.js';
import { integrateHeight,LIFT } from '../src/physics/kinematics.js';
import { fallDamage,land } from '../src/physics/landing.js';
import { buttons,controlAt } from '../src/levels/controls.js';
import { gates,rampGate,datum,gateTop,endStop,resetGates,switchGate,advanceGates } from '../src/levels/gates.js';
import { flights,gallery } from '../src/levels/plant.js';
import { initialAtmosphere,survivalTick } from '../src/levels/atmosphere.js';

const read=name=>readFileSync(new URL('../assets/maps/'+name,import.meta.url));
const unpack=name=>gunzipSync(read(name+'.bin')).buffer;
const near=(a,b)=>assert.ok(Math.abs(a-b)<.0001,`${a} vs ${b}`);

test('both sides target the same shutter, geometry and shots move with the recorded stop',()=>{
  resetGates();
  const map=JSON.parse(read('sg1.json')),world=new Float32Array(unpack('sg1.mesh'));
  const surfaces=[],game={};
  preparePlant(world,map,unpack('foundry'),()=>{},surfaces,game);
  surfaces.push(...mapSurfaces(world,{batches:[map.batches[0]]},new Map(),()=>({slide:1})));
  const ray=(o,d,t)=>traceSurfaces(surfaces,o,d,t);
  // The original ramp slab and both painted faces must be gone. Only
  // the moving gate should intercept a shot from either approach.
  for(const sign of [-1,1]){
    const hit=ray([0,2,rampGate.z-20*sign],[0,0,sign],21);
    assert.equal(hit.object?.clipTop,4);
    near(hit.t,19.89);
  }
  switchGate(rampGate,{},()=>{});
  const sounds=[];
  for(const gate of gates) {
    const caps=buttons.filter(b=>b.gate===gate);
    assert.equal(caps.length,2);
    for(const cap of caps) {
      const eye=vadd(cap.center,cap.front,1.25);
      eye[1]=datum+1.89;
      assert.equal(controlAt(eye,norm(diff(cap.center,eye)),ray),cap);
    }
    assert.equal(ray([gate.x,datum+1.8,gate.z-2],[0,0,1]).kind,8);
    assert.ok(switchGate(gate,{},k=>sounds.push(k)));
    assert.ok(!switchGate(gate,{},()=>assert.fail()));
  }
  const marks=[],buff=new Float32Array(1024);
  stamp(marks,ray([gates[0].x,datum+2.4,86],[0,0,1]));
  assert.ok(writeMarks(marks,buff)>0);
  const y=buff[1];
  advanceGates(2.8,{});
  writeMarks(marks,buff);
  near(buff[1],y+gates[0].lift);
  assert.equal(buff[5],2);
  assert.ok(buff[1]>gateTop);
  const leaves=surfaces.filter(o=>o.clipTop===gateTop);
  assert.equal(leaves.length,8);
  for(const g of gates) for(const sign of [-1,1]) {
    const cast=(h,list=surfaces)=>traceSurfaces(list,[g.x,datum+h,g.z-2*sign],[0,0,sign],3);
    near(g.bounds[4],gateTop);
    assert.equal(cast(1).object,undefined);
    assert.equal(cast(3.5).kind,8);
    assert.equal(cast(4.05).kind,3);
    assert.equal(cast(4.5,leaves).object,undefined);
  }
  advanceGates(endStop-2.8-.1,{});
  assert.ok(gates.every(g=>g.moving&&g.lift<4.04));
  advanceGates(.11,{});
  assert.ok(gates.every(g=>g.open&&!g.moving&&g.lift===4.04));
  for(const sign of [-1,1])
    assert.equal(ray([0,2,rampGate.z-2*sign],[0,0,sign],4).object,undefined);
  for(const g of gates) {
    near(g.bounds[1],gateTop);
    assert.equal(traceSurfaces(leaves,[g.x,datum+6,g.z-2],[0,0,1],3).object,undefined);
  }
  for(const s of [-1,1]) {
    const far=ray([s*16.62,datum+1.8,86],[0,0,1],400);
    assert.equal(far.kind,8);
    near(far.point[2],467.52);
    assert.ok(ray([s*24,datum+3.75,174],[0,0,1],320).t>290);
  }
  for(const g of gates) assert.ok(switchGate(g,{},k=>sounds.push(k)));
  advanceGates(endStop,gates[0]);
  assert.equal(sounds.filter(k=>k==='gate').length,16);
  assert.ok(gates.slice(1).every(g=>!g.open&&g.lift===0));
  advanceGates(endStop,{});
  assert.ok(gates[0].open);
  resetGates();
});

test('walkable flights meet both landings and the balcony, with standing clearance',()=>{
  assert.equal(flights.length,14);
  for(const f of flights) {
    let y=datum+f.base;
    for(let i=0;i<=120;i++) {
      const d=i*f.length/120*f.dir;
      const x=f.x+(f.across?d:0),z=f.z+(f.across?0:d);
      y=plantFloor(x,z,y,.21);
      near(y,datum+f.base+i*f.height/120);
      assert.ok(plantRoof(x,z,y)>y+2);
    }
  }
  for(let z=87;z<90.25;z+=.03) near(plantFloor(-7.036,z,datum+gallery),4.225);
});

test('feet peak includes the jump, no harm at six, exponential increase to a fatal 25 m',()=>{
  assert.equal(fallDamage(6),0);
  assert.ok(fallDamage(6.01)>0);
  assert.ok(fallDamage(22)-fallDamage(21)>fallDamage(11)-fallDamage(10));
  assert.ok(fallDamage(24.99)<100);
  assert.equal(fallDamage(25),100);
  assert.equal(fallDamage(60),100);
  const state={airborne:true,altitude:5,vertical:LIFT,recovery:0,vitals:{health:100,flash:0}};
  for(let i=0;i<240 && state.airborne;i++) integrateHeight(state,1/47,0,Infinity);
  assert.ok(!state.airborne);
  near(state.apex,6.99);
  near(land(state,0),fallDamage(6.99));
  near(state.vitals.health,100-fallDamage(6.99));
  assert.equal(land(state,0),0);
  assert.equal(survivalTick(initialAtmosphere(),0,270,-21,false,.1),undefined);
  assert.equal(survivalTick(initialAtmosphere(),0,-41,-21,false,.1),'fall');
});

test('foundry truss chords, diagonal bracing and haunches follow both sides of the GLB',()=>{
  indexProfiles(unpack('foundry'));
  for(const side of [-1,1]) {
    const roof=x=>plantRoof(side*x,344,datum)-datum;
    const floor=(x,z,y)=>plantFloor(side*x,z,datum+y)-datum;
    near(roof(33),6.265625);
    near(roof(35),4.265625);
    near(floor(31,344,0),-.5078125);
    near(floor(38,343,0),-22.734375);
    near(floor(40,343,0),-16.734375);
    const diagonal=floor(26,344,2);
    assert.ok(diagonal>1.1 && diagonal<1.2);
    assert.ok(floor(26,345,2)<-50);
    let contact=false;
    profileWalls(26*side,343.4,datum-.4,datum+1.5,(x,z)=>{
      if(x===26*side && z===343.5) contact=true;
    });
    assert.ok(contact);
  }
});
test('railings flank the landings and leave all six stair entrances clear',()=>{
  for(const s of [-1,1]) for(const z of [274,344,414]) {
    near(plantFloor(20.67*s,z,datum+1),datum);
    near(plantFloor(20.67*s,z+2,datum+1),datum+.88);
    near(plantFloor(23.06*s,z,datum+3),datum+2);
    assert.ok(plantFloor(23.06*s,z+2,datum+3.2)>datum+3);
    assert.ok(plantFloor(0,z+.95,datum+1.2)>datum+1);
  }
});

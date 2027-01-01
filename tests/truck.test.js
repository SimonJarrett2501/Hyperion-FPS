import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from '../src/levels/layout.js';
import { advanceGates, gates, rampGate, resetGates, switchGate } from '../src/levels/gates.js';
import { createTruck, drive, setMotor, steerLimit, updateFrames } from '../src/vehicles/drive.js';
import { initBattle, truckContact } from '../src/combat/battle.js';

// Load the real level bounds once, without a browser.
const fetch=globalThis.fetch;
globalThis.fetch=async url=>new Response(readFileSync(url));
const { board, doorSide, operate, vehicleTick }=await import('../src/vehicles/ride.js');
const { obstacle, gateOccupied }=await import('../src/vehicles/road.js');
const { map }=await import('../src/levels/sg1.js');
globalThis.fetch=fetch;
const silent=()=>{};
function start() {
  resetGates();
  return {...spawn(),keys:{},truck:createTruck(),mode:'Hip',time:0,air:{exposure:0},vitals:{health:100}};
}
function advance(g,seconds,sound=silent) {
  for(let i=0;i<Math.round(60*seconds);i++) {
    g.time+=1/60;
    vehicleTick(g,1/60,sound);
  }
}
test('boarding from either side stows the rifle and ends in the same left seat',()=>{
  const g=start(), t=g.truck;
  assert.equal(doorSide(g),1);
  board(g,1);
  advance(g,2);
  assert.equal(g.mode,'Carry');
  assert.equal(t.doors[1],1);
  advance(g,2);
  assert.equal(t.ride.phase,'enter');
  advance(g,1.55);
  const x=g.player.x;
  assert.ok(x<t.x);
  assert.equal(t.doors[1],0);
  operate(g,'KeyL',silent);
  operate(g,'KeyK',silent);
  assert.ok(t.low && t.high);
  operate(g,'KeyE',silent);
  advance(g,4.05);
  assert.equal(doorSide(g),-1);
  board(g,-1);
  advance(g,4.05);
  assert.equal(t.ride.phase,'drive');
  assert.equal(g.player.x,x);
});
test('coasting, four-wheel steering, braking, reverse and restart retain the speed limits',()=>{
  const t=createTruck();
  t.ride={phase:'drive'};
  const step=keys=>drive(t,keys,1/60,()=>null,silent);
  for(let i=0;i<540;i++)step({KeyW:true});
  assert.equal(t.speed*3.6,40);
  step({KeyD:true});
  assert.ok(t.speed>11 && t.speed<40/3.6 && t.yaw>0);
  assert.ok(steerLimit(t.speed)<steerLimit(0));
  assert.ok((t.wheels[0].matrix[10]-t.base[10])*(t.wheels[6].matrix[10]-t.base[10])<0);
  setMotor(t,silent);
  for(let i=0;i<200;i++)step({KeyS:true});
  assert.equal(t.speed,0);
  setMotor(t,silent);
  for(let i=0;i<320;i++)step({KeyS:true});
  assert.equal(t.speed*3.6,-12);
});
test('impact at 20 km/h uses the live fall cue once and cuts power until release',()=>{
  for(const speed of [19,20]) {
    const g=start(), t=g.truck;
    board(g,1);
    advance(g,5.55);
    t.z=219.5+4.23;
    t.speed=speed/3.6;
    g.keys.KeyW=true;
    const sounds=[];
    advance(g,.2,k=>sounds.push(k));
    assert.equal(t.speed,0);
    assert.equal(t.gasCut,true);
    assert.equal(sounds.filter(k=>k==='collides-metal').length,1);
    assert.equal(g.dialogue?.current?.key,speed<20?undefined:'fall');
    g.keys={};
    advance(g,.1);
    assert.equal(t.gasCut,false);
  }
});
test('closed gates stop the chassis, open gates clear it and an occupied opening cannot close',()=>{
  const g=start(),t=g.truck;
  for(const gate of [...gates,rampGate]){
    t.x=gate.x;t.z=gate.z;
    assert.ok(obstacle(t.x,t.z,0));
    switchGate(gate,g.player,silent);
    advanceGates(6,g.player);
    assert.equal(obstacle(t.x,t.z,0),null);
    assert.ok(!switchGate(gate,g.player,silent,gateOccupied(t,gate)));
  }
  for(let z=457;z>=84;z--)assert.equal(obstacle(16.8,z,0),null,'blocked at '+z);
});
test('a warehouse Delta is pushed at 15 km/h and ragdolls above it',()=>{
  const g=start(),t=g.truck;
  initBattle(g,map.cargo);
  t.x=0;t.z=75;
  updateFrames(t);
  const e=g.enemies[0];
  for(const speed of [15,16]){
    Object.assign(e,{x:0,z:70.7});
    t.speed=speed/3.6;
    assert.equal(truckContact(g,e),speed>15);
    assert.ok(e.z<70.7);
    assert.equal(!!e.dead,speed>15);
  }
  assert.equal(e.hp,0);
  assert.ok(e.physics.velocity.pelvis[2]<0);
});

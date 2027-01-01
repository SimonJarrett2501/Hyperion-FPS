import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {I,tr} from '../src/core/math.js';
import {initBattle, battleTick, restartBattle} from '../src/combat/battle.js';
import {launch, advanceRounds} from '../src/combat/ballistics.js';
import {makeMesh, traceSurfaces} from '../src/physics/surfaces.js';
import {writeMarks} from '../src/physics/decals.js';
import {stampSuit, suitSurface} from '../src/physics/suit.js';
import {GRAVITY} from '../src/physics/kinematics.js';

const {cargo}=JSON.parse(readFileSync(new URL('../assets/maps/sg1.json',import.meta.url)));
const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
const forward=[0,0,1], air=(_o,_d,t=60)=>({t});
function world() {
  const g={player:{x:0,z:25},altitude:0,marks:[],sparks:[],shotRay:air};
  initBattle(g,cargo);
  g.guards=[];
  return g;
}

function panel(z) {
  const data=new Float32Array(42);
  for(const [i,[x,y]] of [[-4,-4],[4,-4],[0,4]].entries()) data.set([x,y,0],14*i);
  const door={mesh:makeMesh(data,[0]),x:0,matrix:()=>tr(door.x,0,z)};
  return door;
}

test('both rifles launch at the muzzle with real travel time and Martian drop',()=>{
  for(const [owner,speed] of [[null,745],[{},715]]) for(const steps of [1,12,50]) {
    const g=world(), tip=[1,2,0];
    const round=launch(g,tip,forward,owner);
    tip[1]=14;
    near(round.v[2],speed);
    for(let i=0;i<steps;i++) advanceRounds(g,.2/steps,{},()=>null);
    near(round.p[0],1);
    near(round.p[1],2-GRAVITY*.2**2/2);
    near(round.p[2],.2*speed);
    near(round.v[1],-GRAVITY*.2);
    assert.equal(g.bullets.length,1);
  }
});

test('a moving door struck past 60 m receives one mark at the true impact point',()=>{
  const g=world(), door=panel(100), calls=[];
  const io={sound:(...args)=>calls.push(args)};
  door.x=9;
  g.shotRay=(...args)=>traceSurfaces([door],...args);
  const b=launch(g,[0,1.8,0],forward,null,.004);
  advanceRounds(g,.104,io,()=>null);
  near(b.p[2],74.5);
  assert.equal(g.marks.length+g.sparks.length+calls.length,0);
  door.x=.5;
  advanceRounds(g,.06,io,()=>null);
  advanceRounds(g,.06,io,()=>null);
  near(b.p[2],100);
  near(b.p[1],1.8-GRAVITY*(100/745)**2/2,.000033);
  assert.equal(g.bullets.length,0);
  assert.equal(g.tracers[0],b);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0][2],b.p);
  assert.equal(g.marks.length,1);
  near(g.marks[0].center[0],-.5);
  const points=new Float32Array(256);
  writeMarks(g.marks,points);
  const first=points[0];
  door.x=2;
  writeMarks(g.marks,points);
  near(points[0]-first,1.5,1e-6);
});

test('an open path is tested in flight, including a thin wall on a tick boundary',()=>{
  const g=world(), front=panel(8), rear=panel(22);
  g.shotRay=(...args)=>traceSurfaces([front,rear],...args);
  const b=launch(g,[0,0,0],forward);
  advanceRounds(g,.004,{},()=>null);
  front.x=8;
  advanceRounds(g,22/745-.004,{sound(){}},()=>null);
  assert.equal(g.bullets.length,0);
  near(b.p[2],22);
  assert.equal(g.marks[0].object,rear);
});

test('a Delta round hits only the suit pose present on arrival, not the launch pose',()=>{
  for(const dodge of [true,false]) {
    const g=world();
    g.enemies=[];
    let x=dodge?0:.65, marks=0;
    const calls=[];
    const io={eyeY:1.7,ray:air,sound:k=>calls.push(k),suitHit:()=>{ marks++; return 'plate'; },
      player:()=>[['left-chest','chest',[x,1.35,25],[x,1.65,25],.14]]};
    const b=launch(g,[0,1.5,0],forward,{});
    battleTick(g,.015,io);
    assert.equal(g.vitals.armour,100);
    assert.equal(marks,0);
    x=g.player.x=dodge ? .65 : 0;
    for(let i=0;i<4;i++) battleTick(g,.01,io);
    assert.equal(g.vitals.armour,dodge?100:98);
    assert.equal(marks,dodge?0:1);
    assert.equal(calls.filter(k=>k==='bullet-flyby').length,dodge?1:0);
    if(!dodge) near(b.p[2],24.86);
  }
});

test('a short flight stopped by metal cannot wound a player behind the panel',()=>{
  const g=world(), wall=panel(3);
  g.enemies=[];
  g.shotRay=(...args)=>traceSurfaces([wall],...args);
  wall.mesh.data[8]=3;
  const calls=[];
  const io={eyeY:1.5,ray:air,sound:k=>calls.push(k),
    player:()=>[['face','head',[0,1.5,4],[0,1.5,4],.12]],visorOpen:true};
  const b=launch(g,[0,1.5,0],forward,{});
  battleTick(g,1/60,io);
  near(b.p[2],3);
  assert.equal(g.vitals.health,100);
  assert.match(calls[0],/^bullet-metal-/);
  assert.equal(calls.length,1);
  assert.equal(g.tracers.length,1);
  assert.equal(g.bullets.length,0);
});

test('RPK damage and hit marker wait for arrival, and a new run clears all rounds',()=>{
  const g=world(), enemy=g.enemies[0];
  g.enemies=[enemy];
  const [x,y,z]=enemy.points.pelvis;
  const io={eyeY:1.7,ray:()=>({t:0}),sound(){}};
  launch(g,[x,y,z-16],forward);
  const hp=enemy.hp;
  battleTick(g,.01,io);
  assert.equal(enemy.hp,hp);
  assert.equal(g.vitals.hit,0);
  battleTick(g,.015,io);
  assert.ok(enemy.hp<hp && g.vitals.hit>0);
  assert.equal(g.bullets.length,0);
  launch(g,[x,y,z-16],forward);
  restartBattle(g);
  assert.equal(g.bullets.length+g.tracers.length,0);
});

test('an actual Delta burst leaves the animated muzzle when the cooldown expires',()=>{
  const g=world(), e=g.enemies[0];
  g.enemies=[e];
  g.deployment.phase='attack';
  Object.assign(e,{x:0,z:70,yaw:Math.PI,visible:true,scan:1,mode:'aim',
    path:[],wait:1,burst:2,reload:.006,crouchAim:false});
  const eye=[0,1.7,g.player.z], zone=['left-chest','chest',eye,eye,.12], sounds=[];
  const io={eyeY:1.7,ray:()=>({t:60}),player:()=>[zone,zone,zone],
    sound:key=>sounds.push(key)};
  battleTick(g,.01,io);
  assert.deepEqual(sounds,['delta-shot']);
  const [round]=g.bullets;
  assert.equal(round.shooter,e);
  assert.equal(g.tracers[0],round);
  // Only the last four milliseconds of this tick belong to the bullet.
  const t=.004;
  const start=round.p.map((x,i)=>x-round.v[i]*t-(i===1 ? GRAVITY*t*t/2 : 0));
  start.forEach((x,i)=>near(x,e.muzzle[i]));
  near(Math.hypot(round.v[0],round.v[1]+GRAVITY*t,round.v[2]),715);
  assert.equal(g.vitals.armour,100);
});

test('a Delta bullet keeps the outer layer when it crosses the skin one tick before the capsule',()=>{
  const g=world();
  g.enemies=[];
  const mesh=suitSurface(new Float32Array([-1,1,5.9, 1,1,5.9, 0,2,5.9]),
    [0,1,2],Array(12).fill(0),[1,0,0,0,1,0,0,0,1,0,0,0],['Spine']);
  const io={eyeY:1.7,ray:air,sound(){},hurt(){},
    player:()=>[['left-chest','chest',[0,1.35,6.15],[0,1.65,6.15],.14]],
    suitHit:(o,d,t)=>stampSuit(g.vitals,mesh,I,I,o,d,t)};
  launch(g,[0,1.5,0],forward,{});
  battleTick(g,1/120,io);
  assert.equal(g.vitals.health,100);
  battleTick(g,1/120,io);
  assert.equal(g.vitals.marks.length,1);
  assert.ok(g.vitals.loss['left-chest']>0);
  assert.equal(g.vitals.armour,98);
});

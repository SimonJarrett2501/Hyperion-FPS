import test from 'node:test';
import assert from 'node:assert/strict';
import { beginFall, advanceFall, sampleJoints } from '../src/player/ragdoll.js';
import { advanceFooting, footingPose, fallSeconds } from '../src/player/footing.js';
import { impulse, sampleBody, startDeath } from '../src/player/death.js';
import { simulatePhysics } from '../src/combat/ragdoll.js';
import { limitJoints } from '../src/physics/joints.js';
import { cross, diff, dot, norm } from '../src/core/math.js';

const pose = {Pelvis:[0,1,0], Neck:[0,1.61,0], Head:[0,1.68,0]};
for (const side of ['.L','.R']) {
  const s = side === '.L' ? 1 : -1;
  pose['Thigh'+side] = [.11*s,1,0];
  pose['Shin'+side] = [.11*s,.56,.19];
  pose['Foot'+side] = [.11*s,.12,0];
  pose['UpperArm'+side] = [.22*s,1.55,0];
  pose['Forearm'+side] = [.23*s,1.29,.09];
  pose['Hand'+side] = [.24*s,1.15,.34];
}
const av = {center:name=>pose[name]};
const fall = (speed,options={}) => beginFall(av,{
  player:{vx:0,vz:-speed},yaw:0,front:true,impact:6.2,clearance:10,...options,
});

test('boots take load before torso, limbs retain their individual velocities',()=>{
  const previous = {pose:sampleJoints(av),dt:.01};
  previous.pose['Hand.L'][2] -= .01;
  const r = fall(3,{previous});
  assert.ok(r.joints['Hand.L'].v[2] > .99);
  assert.equal(r.joints['Hand.R'].v[2],0);
  advanceFall(r,1/120,av);
  assert.equal(r.joints['Foot.L'].p[1],.12);
  assert.ok(r.joints.Pelvis.v[1]<-4);
  assert.ok(r.joints.Head.v[1]<-4);
  for (let i=2;i<=15;i++) advanceFall(r,i/120,av);
  assert.ok(r.joints['Shin.L'].p[2] > pose['Shin.L'][2]);
  assert.ok(r.joints['Hand.L'].p[2] > pose['Hand.L'][2]);
  for (const j of r.points) assert.ok(j.p[1]>=j.floor);
  for (const [a,b,d] of r.links) assert.ok(Math.abs(Math.hypot(...diff(a.p,b.p))-d)<.015);
});

test('slide follows incoming speed, stops at obstacles and cannot drift through the rise',()=>{
  function slide(speed,options,hz=60) {
    const r = fall(speed,options);
    let distance = 0;
    for(let i=1;i<=hz;i++) {
      const [dx,dz] = advanceFall(r,i/hz,av);
      assert.ok(dx===0 && dz<=0);
      distance -= dz;
    }
    assert.equal(r.speed,0);
    assert.deepEqual(advanceFall(r,5,av),[0,0]);
    return distance;
  }
  const walk = slide(2.94);
  assert.ok(walk>0 && slide(6.25)>walk);
  assert.ok(Math.abs(slide(2.94,{},120)-walk)<1e-7);
  assert.ok(Math.abs(slide(6.25,{clearance:.26})-.26)<1e-7);
  assert.equal(slide(6.25,{wall:true,front:false}),0);
  assert.equal(slide(0),0);
});

test('a paused fall is stable and hands off at the exact lying pose for five seconds',()=>{
  for (const front of [true,false]) {
    const rag = fall(3,{front}), sounds = [];
    const g = {footing:{kind:'fall',front,side:1,time:0,turn:0,rag}};
    const tick = dt => advanceFooting(g,dt,key=>sounds.push(key));
    tick(.22);
    advanceFall(rag,.22,av);
    const frozen = structuredClone(rag);
    advanceFall(rag,.22,av);
    assert.deepEqual(rag,frozen);
    tick(fallSeconds-.22);
    const lying = footingPose(g.footing);
    g.footing.rag = null;
    assert.deepEqual(footingPose(g.footing),lying);
    tick(4.99);
    assert.ok(g.footing);
    tick(.01);
    assert.equal(g.footing,null);
    assert.deepEqual(sounds,['fall','gets-up']);
  }
});

function struck(zone, bone, x, direction = -1) {
  const p = sampleBody(av);
  const v = Object.fromEntries(Object.keys(p).map(k=>[k,[0,0,0]]));
  impulse(p,v,{zone,bone,point:[x,1.42,-.16*direction],dir:[0,0,direction]});
  return v;
}

test('Front and rear shots impart opposite momentum in the suit frame',()=>{
  for(const part of ['chest','abdomen','head']) {
    const zone=part==='head'?part:'left-'+part;
    assert.ok(struck(zone,part,.12,1).neck[2]>0);
    assert.ok(struck(zone,part,.12).neck[2]<0);
  }
  const belly=struck('left-abdomen','abdomen',.1);
  assert.ok(belly.pelvis[2]<belly.skull[2]);
});

test('Arm strikes impart opposite torques and leg hits buckle the struck side',()=>{
  const left=struck('left-upper-arm','upper-arm',.28);
  const right=struck('right-hand','hand',-.28);
  assert.ok(left.leftShoulder[2]<left.rightShoulder[2]);
  assert.ok(right.leftShoulder[2]>right.rightShoulder[2]);
  const leg=struck('right-shin','shin',-.14);
  assert.ok(leg.rightKnee[1]<0 && leg.leftKnee[1]===0 && leg.neck[2]>0);
});

test('Passive solver inherits stride immediately and falls without motor targets',()=>{
  const actor={...av,world:[],pose:[],center:k=>k==='Muzzle'?[-.25,.6,-.37]:av.center(k)};
  const game={player:{x:0,z:0,vx:2,vz:0},altitude:0,model:{},mode:'Carry'};
  const previous={pose:sampleBody(av),dt:1/60};
  previous.pose.leftFoot[2]-=.02;
  const r=startDeath(game,actor,{zone:'left-chest',bone:'chest',point:[-.1,1.4,.12],dir:[0,0,-1]},0,previous);
  const arena={surface:()=>0,contact:()=>{}};
  assert.ok(r.physics.velocity.leftFoot[2]>1 && r.physics.velocity.pelvis[0]<0);
  const before=structuredClone(r.points);
  simulatePhysics(r,arena,0);
  assert.deepEqual(r.points,before);
  simulatePhysics(r,arena,1/60);
  assert.ok(r.points.neck[2]>before.neck[2]);
  simulatePhysics(r,arena,2.4);
  assert.ok(r.points.skull[1]<.6 && r.points.skull[2]>r.points.pelvis[2]);
  assert.ok(Object.values(r.points).every(v=>v.every(Number.isFinite)&&v[1]>=0));
});

function checkJoints(p) {
  const up = norm(diff(p.neck,p.pelvis));
  const across = norm(diff(p.leftHip,p.rightHip));
  assert.ok(dot(up,norm(diff(p.skull,p.neck))) > Math.cos(20*Math.PI/180), 'neck swing');
  for (const s of ['left','right']) {
    const axis = norm(diff(p[s+'Foot'],p[s+'Hip']));
    const pole = norm(cross(axis,across));
    const thigh = diff(p[s+'Knee'],p[s+'Hip']);
    const bend = dot(thigh,pole);
    assert.ok(bend >= -.002, 'knee hyperextension');
    assert.ok(Math.abs(dot(thigh,cross(axis,pole))) <= .15*bend+.004, 'knee twist');
  }
}

test('joint limits follow a rotated body and reject reversed knees and elbows',()=>{
  const p = sampleBody(av);
  p.leftKnee[2] = -.15;
  p.rightKnee[0] -= .18;
  p.leftElbow[2] = .33;
  p.skull = [.07,1.61,0];
  for (const [k,[x,y,z]] of Object.entries(p)) p[k] = [z,x,y];
  for (let i=0;i<48;i++) limitJoints(p,.07);
  checkJoints(p);
  const arm = diff(p.leftElbow,p.leftShoulder);
  const axis = norm(diff(p.leftHand,p.leftShoulder));
  assert.ok(arm[0] - dot(axis,arm)*axis[0] < 0);
});

test('suit hinges stay aligned through boot impact and a lethal hit to the helmet',()=>{
  const live = fall(4);
  const game = {player:{x:0,z:0,vx:0,vz:0},altitude:0,model:{},mode:'Carry'};
  const actor = {...av,world:[],pose:[],center:k=>k==='Muzzle'?[-.25,.6,-.37]:av.center(k)};
  const dead = startDeath(game,actor,{zone:'head',point:[0,1.7,0],dir:[.6,0,.8]},0);
  for (let i=1;i<=144;i++) {
    if (i/60 < fallSeconds) {
      advanceFall(live,i/60,av);
      checkJoints(live.body);
      for (const [a,b,min] of live.spans) assert.ok(Math.hypot(...diff(a.p,b.p))>=min-.005);
    }
    simulatePhysics(dead,{surface:()=>0},1/60);
    checkJoints(dead.points);
  }
});

test('fatal landing carries pre-contact velocity into the free joints and stops the boots',()=>{
  const actor={...av,world:[],pose:[],center:k=>k==='Muzzle'?[-.25,.6,-.37]:av.center(k)};
  const game={player:{x:0,z:0,vx:3,vz:0},altitude:-59,vertical:0,model:{},mode:'Carry'};
  const r=startDeath(game,actor,null,0,{pose:sampleJoints(av),dt:1/60},20.6);
  const arena={surface:()=>0,contact:()=>{}};
  assert.equal(r.physics.velocity.pelvis[1],-20.6);
  assert.ok(r.physics.velocity.pelvis[0]<-2.99);
  simulatePhysics(r,arena,1/60);
  assert.ok(r.points.leftFoot[1]>.09 && r.points.pelvis[1]<.85);
  assert.ok(r.physics.velocity.skull[1]<-5);
  simulatePhysics(r,arena,2.35);
  for(const point of Object.values(r.points)) assert.ok(point.every(Number.isFinite) && point[1]>=0);
  assert.ok(r.points.pelvis[1]<.6);
});

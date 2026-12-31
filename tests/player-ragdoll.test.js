import test from 'node:test';
import assert from 'node:assert/strict';
import { beginFall, advanceFall, fatalFall, sampleJoints } from '../src/player/ragdoll.js';
import { advanceFooting, footingPose, fallSeconds } from '../src/player/footing.js';
import { diff } from '../src/core/math.js';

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

const still = {x:0,z:0,vx:0,vz:0};
const struck = (zone,x=0,y=1,dir=[0,0,1]) =>
  fatalFall(av,still,0,{zone,point:[x,y,0],dir});

test('Lethal shots buckle the struck leg and twist opposite arms in opposite directions',()=>{
  for (const part of ['thigh','shin','foot']) {
    const r = struck('left-'+part,-.11,.5);
    assert.ok(r.front && r.joints['Shin.L'].v[1]<0 && r.joints.Neck.v[2]>0);
    assert.equal(r.joints['Shin.R'].v[1],0);
  }
  for (const part of ['upper-arm','hand']) {
    const left = struck('left-'+part,-.25), right = struck('right-'+part,.25);
    assert.ok(left.front && right.front && left.fatal.turn<0);
    assert.equal(left.fatal.turn,-right.fatal.turn);
    assert.equal(struck('left-'+part,-.25,1,[0,0,-1]).fatal.turn,right.fatal.turn);
  }
});

test('Head impacts throw the neck back, abdominal hits fold the torso, hypoxia has no shot',()=>{
  for (const zone of ['face','head']) {
    const r = struck(zone);
    assert.ok(!r.front && r.joints.Head.v[2]<0 && r.joints.Neck.v[2]<0);
  }
  const belly = struck('right-abdomen',.1,1.05);
  assert.ok(!belly.front && belly.joints.Pelvis.v[2]<0 && belly.joints.Neck.v[2]>0);
  const air = fatalFall(av,still,0);
  assert.ok(air.points.every(j=>Math.hypot(...j.v)===0));
  assert.equal(fatalFall(av,still,0,{zone:'head',point:[0,.3,0],dir:[0,0,1]},{front:true}).front,true);
});

test('Impact tracks the shot in suit space and the dying rig keeps simulating past the normal handoff',()=>{
  const local = struck('left-upper-arm',-.22,1.55);
  const rotated = fatalFall(av,{...still,x:5,z:2},Math.PI/2,{
    zone:'left-upper-arm',point:[5,3.55,1.78],dir:[-1,0,0],
  },null,2);
  for (const j of local.points)
    assert.ok(Math.hypot(...diff(j.v,rotated.joints[j.name].v))<1e-7);
  for (let i=1;i<=66;i++) advanceFall(local,i/60,av);
  assert.ok(Math.abs(local.elapsed-1.1)<1e-7);
  assert.ok(local.points.every(j=>j.p.every(Number.isFinite) && j.p[1]>=j.floor));
  const snapshot = structuredClone(local);
  advanceFall(local,1.1,av);
  assert.deepEqual(local,snapshot);
});

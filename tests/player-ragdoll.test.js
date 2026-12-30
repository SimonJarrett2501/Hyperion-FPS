import test from 'node:test';
import assert from 'node:assert/strict';
import { beginFall, advanceFall, sampleJoints } from '../src/player/ragdoll.js';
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

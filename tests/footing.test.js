import { stamina } from '../src/player/treatment.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { speeds } from '../src/physics/kinematics.js';
import {
  forwardFall, spendStamina, advanceFooting, fallSeconds, footingPose, landingReaction, tiredStep, wallReaction,
} from '../src/player/footing.js';

test('wall impacts use available standing speed, incidence and the inclusive quarter-stamina threshold', () => {
  const g = { air: { exposure: 0 } };
  const hit = (v, approach = v) => wallReaction(g,approach,false,false,v);
  assert.equal(hit(speeds.walk),undefined);
  assert.equal(hit(speeds.run,1),undefined);
  assert.equal(hit(speeds.run),'stumble');
  g.air.exposure = 15;
  assert.equal(hit(speeds.run),'stumble');
  g.air.exposure = 22.49;
  assert.equal(hit(speeds.run),'stumble');
  g.air.exposure = 22.5;
  assert.equal(hit(speeds.run),'fall');
  g.air.exposure = 30;
  assert.equal(hit(speeds.walk),'fall');
  g.air.exposure = 0;
  g.treatment = { time: 20 };
  assert.equal(hit(speeds.walk),'fall');
  assert.equal(hit(speeds.walk-.1),undefined);
  assert.equal(wallReaction(g,speeds.walk,true,false,speeds.walk),undefined);
  assert.equal(wallReaction(g,speeds.walk,false,true,speeds.walk),undefined);
  g.treatment.time = 15;
  assert.equal(hit(speeds.walk),'fall');
  g.treatment.time = 14.99;
  assert.equal(hit(speeds.walk),'stumble');
  g.treatment.time = 35;
  assert.equal(hit(speeds.walk),'stumble');
  g.treatment = null;
  g.vitals = {health: 19};
  g.impactFatigue = .74;
  assert.equal(hit(speeds.run),'stumble');
  g.impactFatigue = .75;
  assert.equal(hit(speeds.run),'fall');
  g.vitals.health = 10;
  assert.equal(hit(speeds.walk),'fall');
});

test('cargo drops compare takeoff and landing supports, independent of stamina and jump arc', () => {
  const ground = -1.818, h = 2.604;
  const single = ground + h, pair = single + .002 + h;
  assert.equal(landingReaction(null,ground,h),undefined);
  assert.equal(landingReaction(single,pair,h),undefined);
  assert.equal(landingReaction(pair,pair,h),undefined);
  assert.equal(landingReaction(single,ground,h),'stumble');
  assert.equal(landingReaction(pair,single,h),'stumble');
  assert.equal(landingReaction(pair,ground,h),'fall');
});

test('only planted steps count towards a fatigue stumble', () => {
  const g = { air:{exposure:20}, mode:'Hip', tiredSteps:0 };
  for (let i=0;i<60;i++) assert.equal(tiredStep(g,false),undefined);
  for (let i=0;i<7;i++) assert.equal(tiredStep(g,true),undefined);
  assert.equal(tiredStep(g,true),'stumble');
  assert.equal(g.tiredSteps,0);
  g.tiredSteps = 7;
  g.air.exposure = 0;
  assert.equal(tiredStep(g,true),undefined);
  assert.equal(g.tiredSteps,0);
});

test('fall reaches the floor before five seconds of recovery, pausing preserves the pose', () => {
  const g = { footing: {kind:'fall',time:0,side:-1,turn:.65} };
  advanceFooting(g,fallSeconds);
  const prone = footingPose(g.footing);
  assert.ok(prone.drop > 1.3 && prone.pitch > .7);
  advanceFooting(g,0);
  assert.deepEqual(footingPose(g.footing),prone);
  advanceFooting(g,2.5);
  const seated = footingPose(g.footing);
  assert.ok(seated.tuck > .9 && seated.drop < prone.drop);
  advanceFooting(g,2.49);
  assert.ok(g.footing && footingPose(g.footing).weight < .01);
  advanceFooting(g,.01);
  assert.equal(g.footing,null);
});

test('forward cargo falls follow incoming velocity relative to the suit, walls always throw it back', () => {
  for (const yaw of [0, Math.PI/2, -Math.PI, .65]) {
    const vx = Math.sin(yaw), vz = -Math.cos(yaw);
    const g = { player:{vx,vz}, yaw, orbit:Math.PI };
    assert.equal(forwardFall(g,false),true);
    assert.equal(forwardFall(g,true),false);
    g.player = {vx:-vx, vz:-vz};
    assert.equal(forwardFall(g,false),false);
    g.player = {vx:-vz, vz:vx};
    assert.equal(forwardFall(g,false),false);
  }
});

test('the prone pose looks down, presses up, plants a boot and clears after five seconds', () => {
  const g = { footing: {kind:'fall',front:true,time:0,side:1,turn:0} };
  const sounds = [];
  const tick = dt => advanceFooting(g,dt,key=>sounds.push(key));
  tick(.5);
  assert.deepEqual(sounds,[]);
  tick(.12);
  tick(0);
  assert.deepEqual(sounds,['fall']);
  tick(fallSeconds-.62);
  const floor = footingPose(g.footing);
  assert.ok(floor.pitch < -1 && floor.drop > 1.4);
  tick(2);
  const press = footingPose(g.footing);
  assert.ok(press.press > .9 && press.drop < floor.drop);
  tick(1.4);
  assert.equal(footingPose(g.footing).plant,1);
  tick(1.59);
  assert.ok(footingPose(g.footing).weight < .01);
  tick(.01);
  assert.equal(g.footing,null);
  assert.deepEqual(sounds,['fall','gets-up']);
});

test('impact costs are percentage points capped at available stamina, with no negative debt', () => {
  const g = {air:{exposure:0}};
  spendStamina(g,'stumble');
  assert.equal(stamina(g),.9);
  spendStamina(g,'fall');
  assert.equal(stamina(g),.4);
  spendStamina(g,'fall');
  assert.equal(stamina(g),0);
  spendStamina(g,'stumble');
  assert.equal(g.impactFatigue,1);
  const dose = {air:{exposure:0},treatment:{time:14}};
  spendStamina(dose,'fall');
  assert.equal(stamina(dose),0);
  assert.ok(Math.abs(dose.impactFatigue-.3)<1e-8);
  const mars = {air:{exposure:18}};
  spendStamina(mars,'stumble');
  assert.ok(Math.abs(stamina(mars)-.3)<1e-8);
});

test('impact fatigue recovers only after the animation, including any remaining frame time', () => {
  const g = {air:{exposure:0},footing:{kind:'fall',time:0}};
  spendStamina(g,'fall');
  advanceFooting(g,fallSeconds+4);
  assert.equal(stamina(g),.5);
  advanceFooting(g,1.5);
  assert.ok(Math.abs(stamina(g)-.55)<1e-8);
  advanceFooting(g,0);
  assert.ok(Math.abs(stamina(g)-.55)<1e-8);
  advanceFooting(g,4.5);
  assert.equal(stamina(g),1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { speeds } from '../src/physics/kinematics.js';
import {
  advanceFooting, fallSeconds, footingPose, landingReaction, tiredStep, wallReaction,
} from '../src/player/footing.js';

test('wall impacts use available standing speed, incidence and the strict half-stamina threshold', () => {
  const g = { air: { exposure: 0 } };
  const hit = (v, approach = v) => wallReaction(g,approach,false,false,v);
  assert.equal(hit(speeds.walk),undefined);
  assert.equal(hit(speeds.run,1),undefined);
  assert.equal(hit(speeds.run),'stumble');
  g.air.exposure = 15;
  assert.equal(hit(speeds.run),'stumble');
  g.air.exposure = 16;
  assert.equal(hit(speeds.run),'fall');
  g.air.exposure = 30;
  assert.equal(hit(speeds.walk),'fall');
  g.air.exposure = 0;
  g.treatment = { time: 20 };
  assert.equal(hit(speeds.walk),'fall');
  assert.equal(hit(speeds.walk-.1),undefined);
  assert.equal(wallReaction(g,speeds.walk,true,false,speeds.walk),undefined);
  assert.equal(wallReaction(g,speeds.walk,false,true,speeds.walk),undefined);
  g.treatment.time = 35;
  assert.equal(hit(speeds.walk),'stumble');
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

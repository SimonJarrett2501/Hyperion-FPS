import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cross, diff, dot, norm, vadd } from '../src/core/math.js';
import { initBattle, rpkHit } from '../src/combat/battle.js';
import { hitMotion, advanceReaction } from '../src/combat/hitReaction.js';
import { simulate } from '../src/combat/ragdoll.js';
import { animate, radius } from '../src/combat/rig.js';

const {cargo} = JSON.parse(readFileSync(new URL('../assets/maps/sg1.json',import.meta.url)));
const distance = (a,b) => Math.hypot(...diff(a,b));

function soldier(yaw = 0) {
  const g = {player:{x:0,z:25}};
  initBattle(g,cargo);
  const e = g.enemies[0];
  g.enemies = [e];
  g.guards = [];
  Object.assign(e,{x:0,z:70,yaw});
  animate(e);
  return {g,e};
}

function strike(g,point,dir) {
  assert.ok(rpkHit(g,vadd(point,dir,-2),dir,4));
}

test('a back hit drives the upper body forward in world space at any facing', () => {
  for (const yaw of [0, Math.PI/2, Math.PI, -.7]) {
    const {g,e} = soldier(yaw), rest = e.points;
    const forward = [Math.sin(yaw),0,Math.cos(yaw)];
    strike(g,vadd(rest.pelvis,[0,.43,0]),forward);
    assert.equal(e.reaction.bone,'neck');
    advanceReaction(e,.09);
    animate(e);
    const motion = key => dot(diff(e.points[key],rest[key]),forward);
    assert.ok(motion('neck') > motion('pelvis') && motion('pelvis') > 0);
    assert.ok(motion('gun') > 0);
    assert.deepEqual(e.points.leftFoot,rest.leftFoot);
    assert.deepEqual(e.points.rightFoot,rest.rightFoot);
    assert.equal(e.yaw,yaw);
    advanceReaction(e,.12);
    animate(e);
    assert.equal(e.reaction,null);
    assert.deepEqual(e.points,rest);
  }
});

test('opposite offsets on the same chest capsule produce opposite twists', () => {
  for (const x of [-.12,0,.12]) {
    const {g,e} = soldier();
    strike(g,vadd(e.points.pelvis,[x,.43,0]),[0,0,1]);
    assert.equal(e.reaction.bone,'neck');
    advanceReaction(e,.09);
    animate(e);
    const twist = e.points.leftShoulder[2] - e.points.rightShoulder[2];
    assert.equal(Math.sign(twist),Math.sign(x));
    assert.ok(distance(e.points.gun,e.points.rightHand)<1e-6);
  }
});

test('a fatal helmet hit carries the head farther than the pelvis along the shot', () => {
  for (const sign of [-1,1]) {
    const {g,e} = soldier(), rest = structuredClone(e.points);
    strike(g,rest.skull,[0,0,sign]);
    assert.ok(e.dead);
    simulate(e,g.arena,.1);
    const travel = key => (e.points[key][2] - rest[key][2]) * sign;
    assert.ok(travel('skull') > travel('pelvis') && travel('skull') > 0);
  }
});

test('a follow-up hit releases the current pose and carries the first turn into the fall', () => {
  const {g,e} = soldier();
  strike(g,vadd(e.points.pelvis,[.12,.43,0]),[0,0,1]);
  advanceReaction(e,.03);
  animate(e);
  const rest = structuredClone(e.points);
  const through = [0,1,0];
  strike(g,e.points.pelvis,through);
  assert.ok(e.dead);
  assert.deepEqual(e.points,rest);
  assert.equal(e.reaction,null);
  const v = e.physics.velocity;
  assert.ok(v.leftShoulder[2] > v.rightShoulder[2]);
});

test('a leg hit keeps the knees bending forward and the rolling body above the floor', () => {
  const {e} = soldier();
  for (const rollProgress of [0,.16,.55,.875]) {
    Object.assign(e,{duck:rollProgress ? 1 : 0,rollProgress,reaction:null});
    animate(e);
    const rest = e.points;
    e.reaction = hitMotion(rest,rest.leftKnee,[0,0,-1],'leftKnee');
    for (let frame=0;frame<12;frame++) {
      advanceReaction(e,1/60);
      animate(e);
      const p = e.points;
      for (const k of Object.keys(p)) {
        if (!['gun','sight','tip','stock'].includes(k)) assert.ok(p[k][1]>=e.y+radius(k)-1e-6);
      }
      const hips = norm(diff(p.leftHip,p.rightHip));
      for (const s of ['left','right']) {
        const a = s+'Hip', b = s+'Knee', c = s+'Foot';
        const bend = norm(cross(diff(p[c],p[a]),hips));
        assert.ok(dot(diff(p[b],p[a]),bend)>=-1e-6);
        for (const [i,j] of [[a,b],[b,c]]) {
          assert.ok(Math.abs(distance(p[i],p[j])-distance(rest[i],rest[j]))<1e-6);
        }
      }
    }
  }
});

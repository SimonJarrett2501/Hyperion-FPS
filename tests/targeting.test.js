import test from 'node:test';
import assert from 'node:assert/strict';
import { diff, norm, project, I } from '../src/core/math.js';
import { animate } from '../src/combat/rig.js';
import { firstDeltaHit } from '../src/combat/damage.js';
import { lensFov } from '../src/player/optics.js';
import { canTrack, clearHead, headDistance, slewSeconds, trackHead } from '../src/player/targeting.js';
import { includeMesh, targetSquare, heatVisible } from '../src/ui/targets.js';

const eye = [0,1.8,0];
const view = {eye, fov:90, pitchOffset:0};
const open = (o,d,t) => ({t});
function soldier(x,z) {
  const e = {x,y:0,z,phase:0,stride:0,duck:0,rollProgress:0,yaw:0,hurt:0,pitch:0,
    forward:1,lateral:0,recoil:0,pose:new Float32Array(16*15)};
  animate(e);
  return e;
}
function state(...enemies) {
  return {enemies,shotRay:open,yaw:0,pitch:0,mode:'Hip',hybrid:true};
}

test('50 px is a circle in the current lens projection, including diagonal offsets', () => {
  assert.equal(headDistance([.6,.8,-10],0,0,500),50);
  assert.ok(headDistance([.601,.8,-10],0,0,500)>50);
  assert.equal(headDistance([0,0,10],0,0,500),Infinity);
  const g = state(soldier(.6,-10));
  trackHead(g,{...view,fov:lensFov(90,4)},1000,.01,assert.fail);
  assert.ok(!g.targetLock);
  trackHead(g,view,1000,.01,()=>{});
  assert.ok(g.targetLock);
});

test('nearest head on screen wins, following smoothly across yaw wrap without repeating the cue', () => {
  const far = soldier(.32,12), near = soldier(-.46,6);
  const g = state(near,far);
  g.yaw=-Math.PI+.01;
  const sounds=[];
  const tick = dt => trackHead(g,view,1000,dt,key=>sounds.push(key));
  const error = ()=>headDistance(diff(far.points.skull,eye),g.yaw,g.pitch,500);
  const start=error();
  tick(slewSeconds/2);
  assert.equal(g.targetLock.target,far);
  assert.ok(error()>0 && error()<start);
  tick(slewSeconds/2);
  assert.ok(error()<1e-6);
  far.duck=1; far.x=2; animate(far);
  tick(.016);
  assert.ok(error()<1e-6);
  assert.deepEqual(sounds,['target-locked']);
  const hit=firstDeltaHit(g.enemies,eye,norm(diff(far.points.skull,eye)),60);
  assert.equal(hit.target,far);
  assert.equal(hit.hit.zone,'head');
  g.yaw-=.3;
  tick(.016);
  assert.equal(g.targetLock,null);
});

test('cover, other soldiers and death block assisted shots and break tracking', () => {
  const enemy=soldier(0,-9);
  const g=state(enemy);
  trackHead(g,view,1000,.25,()=>{});
  assert.ok(g.targetLock);
  g.shotRay=()=>({t:2});
  assert.equal(clearHead(g,eye,enemy),false);
  assert.equal(heatVisible(eye,enemy.points,g.shotRay),false);
  trackHead(g,view,1000,.016,assert.fail);
  assert.equal(g.targetLock,null);
  g.shotRay=open;
  const other=soldier(0,-5);
  g.enemies.push(other);
  assert.equal(clearHead(g,eye,enemy),false);
  other.dead=true;
  assert.equal(clearHead(g,eye,enemy),true);
  enemy.dead=true;
  trackHead(g,view,1000,.016,assert.fail);
  assert.ok(!g.targetLock);
});

test('tracking requires first person, active IR and a usable crosshair', () => {
  const g=state();
  assert.ok(canTrack(g,0));
  assert.ok(!canTrack(g,.3));
  for(const change of [{third:true},{open:true},{hybrid:false},{footing:{kind:'fall'}},
    {reconstruction:{}},{injection:0},{mode:'Carry'},{mode:'Reload'}])
    assert.ok(!canTrack({...g,...change},0));
});

test('square encloses the projected extremes of independently animated joints', () => {
  const bounds=[], pose=new Float32Array(32);
  pose.set(I);pose.set(I,16);pose[29]=1;
  includeMesh(bounds,[-.5,-1,-10,0,0,0,0,0,0, .5,1,-10,0,0,0,0,0,1]);
  const pv=project([0,0,0],[0,0,-1],[1,0,0],90,2);
  const rect=targetSquare(bounds,pose,pv,2000,1000);
  assert.ok(Math.abs(rect.size-158)<=1);
  assert.ok(rect.y<400 && rect.y+rect.size>550);
  assert.ok(rect.x<975 && rect.x+rect.size>1025);
});

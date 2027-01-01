import test from 'node:test';
import assert from 'node:assert/strict';
import { freshVitals, setWound, takeHit } from '../src/combat/damage.js';
import { arrival } from '../src/core/reconstruction.js';
import { survivalTick, initialAtmosphere, survivalLimit } from '../src/levels/atmosphere.js';
import { contactTime } from '../src/player/injection.js';
import {
  beginInjection, healSeconds, impairment, lifeSupportTick, stamina, treatmentTick,
} from '../src/player/treatment.js';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-7, a+' != '+b);
function patient() {
  const vitals = { ...freshVitals(), health:90, armour:42, marks:[[1,2,3]] };
  setWound(vitals,'left-hand',4);
  setWound(vitals,'right-thigh',6);
  return {vitals, air:initialAtmosphere(), impactFatigue:.2};
}

test('one HP per 20 simulation seconds is shared by all wounds at every frame rate',()=>{
  for (const steps of [1,600,1200,2880]) {
    const g=patient(), v=g.vitals;
    const reserve=stamina(g);
    for (let i=0;i<steps;i++) lifeSupportTick(g,20/steps);
    close(v.health,91);
    close(v.loss['left-hand'],3.6);
    close(v.loss['right-thigh'],5.4);
    assert.equal(stamina(g),reserve);
    assert.equal(impairment(g),0);
    assert.ok(g.treatment==null && g.injection==null);
    assert.equal(v.armour,42);
    assert.deepEqual(v.marks,[[1,2,3]]);
  }
});

test('gradual healing changes Helios and persists through transfer without banking surplus HP',()=>{
  const g=patient();
  assert.equal(g.vitals.zones['right-thigh'],3);
  lifeSupportTick(g,30);
  assert.equal(g.vitals.zones['right-thigh'],2);
  g.vitals=arrival(g.vitals).vitals;
  close(g.vitals.health,91.5);
  lifeSupportTick(g,1000);
  assert.equal(g.vitals.health,100);
  assert.deepEqual(g.vitals.loss,{});
  assert.deepEqual(g.vitals.zones,{});
  takeHit(g.vitals,'left-abdomen',false,'suit');
  const before=g.vitals.health;
  lifeSupportTick(g,1);
  close(g.vitals.health,before+.05);
});

test('no progress at zero simulation speed, during reconstruction or after death',()=>{
  const g=patient(), before=structuredClone(g.vitals);
  lifeSupportTick(g,0);
  g.reconstruction={};
  lifeSupportTick(g,20);
  assert.deepEqual(g.vitals,before);
  g.reconstruction=null;
  g.vitals.health=0;
  lifeSupportTick(g,20);
  assert.equal(g.vitals.health,0);
});

test('the injector heals its snapshot while the pack treats a later hit on the same hand',()=>{
  const g=patient();
  const tick=dt=>{
    lifeSupportTick(g,dt);
    treatmentTick(g,dt,()=>{});
  };
  assert.ok(beginInjection(g));
  tick(contactTime);
  tick(5);
  const before=g.vitals.health;
  takeHit(g.vitals,'left-hand',false,'suit');
  const freshLoss=before-g.vitals.health;
  for (let i=0;i<(healSeconds-5)*60;i++) tick(1/60);
  const expected=freshLoss-(healSeconds-5)/20;
  close(g.vitals.health,100-expected);
  close(g.vitals.loss['left-hand'],expected);
  assert.equal(g.vitals.loss['right-thigh'],undefined);
  tick(5);
  close(g.vitals.health,100-expected+.25);
  assert.ok(g.treatment);
});

test('non-local damage heals too, but an open visor still causes fatal hypoxia',()=>{
  const g=patient();
  g.vitals.health-=10;
  lifeSupportTick(g,20);
  close(g.vitals.health,81);
  close(g.vitals.loss['left-hand'],3.8);
  let cause;
  for(let i=0;i<survivalLimit;i++) {
    lifeSupportTick(g,1);
    cause=survivalTick(g.air,-11,-33,0,true,1,g.vitals);
  }
  assert.equal(cause,'hypoxia');
  assert.equal(g.vitals.health,0);
});

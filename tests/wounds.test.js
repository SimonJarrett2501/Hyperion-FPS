import test from 'node:test';
import assert from 'node:assert/strict';
import { freshVitals, takeHit } from '../src/combat/damage.js';
import { environment } from '../src/core/acoustics.js';
import { LIFT, canSprint, launch, speeds, steer } from '../src/physics/kinematics.js';
import { wallReaction } from '../src/player/footing.js';
import { aimDurationScale, automaticRecoil, headWound } from '../src/player/wounds.js';
import { beginInjection, treatmentTick, repair, injuryStamina, stamina, updateReserve } from '../src/player/treatment.js';
import { contactTime } from '../src/player/injection.js';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-7, a+' != '+b);
const soldier = (zones={}) => ({
  vitals: {...freshVitals(), zones}, keys: {KeyW:true,ShiftLeft:true}, yaw:0,
  player:{vx:0,vz:0}, recovery:0, air:{exposure:0},
});
function jump(g) {
  const state = {...g};
  launch(state);
  return (state.vertical/LIFT)**2;
}

test('Arm and hand use the same penalty, only the trigger arm slows aiming', () => {
  for (const segment of ['upper-arm','hand']) {
    const right = soldier({['right-'+segment]:4});
    const left = soldier({['left-'+segment]:4});
    close(automaticRecoil(right),4);
    close(automaticRecoil(left),1.25);
    close(aimDurationScale(right),2);
    close(aimDurationScale(left),1);
  }
  const g=soldier();
  let prior=automaticRecoil(g);
  for(let level=1;level<=4;level++) {
    g.vitals.zones['right-hand']=level;
    assert.ok(automaticRecoil(g)>prior);
    prior=automaticRecoil(g);
  }
  g.vitals.zones['right-hand']=6;
  close(automaticRecoil(g),prior);
});

test('An absorbed head hit is silent. A real wound rings indoors until treated, even after suit repair', () => {
  const g=soldier();
  const ring=()=>environment(g.air,0,5,false,0,headWound(g)).ringing;
  takeHit(g.vitals,'head',false);
  assert.equal(ring(),0);
  takeHit(g.vitals,'face',false);
  assert.ok(ring()>0);
  repair(g.vitals,()=>{});
  assert.ok(ring()>0);
  assert.ok(beginInjection(g));
  treatmentTick(g,contactTime+20,()=>{});
  assert.equal(ring(),0);
});

test('Abdominal wounds affect sprint reserve and jump height without forbidding sprint outright', () => {
  for(const side of ['left','right']) {
    const g=soldier({[side+'-abdomen']:4});
    assert.ok(injuryStamina(g) && canSprint(g));
    close(jump(g),.7);
    g.locomotion='walk';
    updateReserve(g,1);
    close(stamina(g),1);
    g.locomotion='run';
    updateReserve(g,1);
    assert.ok(stamina(g)<1);
    updateReserve(g,30);
    assert.equal(canSprint(g),false);
  }
});

test('Every leg segment blocks sprint on the first wound and slows all grounded gaits', () => {
  for(const side of ['left','right']) for(const part of ['thigh','shin','foot']) {
    const key=side+'-'+part;
    const g=soldier({[key]:1});
    assert.ok(injuryStamina(g) && !canSprint(g));
    assert.ok(jump(g)<1);
    g.vitals.zones[key]=4;
    for(const [mode,top] of [['walk', speeds.walk],['aim', speeds.aim],['duck',speeds.duck]]) {
      steer(g,1,mode==='aim',mode==='duck');
      close(-g.player.vz,top*.65);
      if(mode==='walk') assert.equal(wallReaction(g,-g.player.vz,false,false,-g.player.vz),'stumble');
    }
  }
});

test('A leg and abdomen combine, including while receiving a dose. Standing restores stamina', () => {
  const leg=soldier({'left-shin':4}), both=soldier({'right-abdomen':4,'left-shin':4});
  close(jump(leg),.6);
  close(jump(both),.42);
  close(jump({...both,treatment:{time:3}}),.21);
  for (const g of [leg,both]) {
    g.moving=true;
    g.locomotion='walk';
    updateReserve(g,1);
  }
  assert.ok(stamina(both)<stamina(leg) && stamina(leg)<1);
  both.moving=false;
  updateReserve(both,1);
  close(stamina(both),1);
});

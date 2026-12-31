import test from 'node:test';
import assert from 'node:assert/strict';
import { freshVitals, takeHit } from '../src/combat/damage.js';
import { environment } from '../src/core/acoustics.js';
import { LIFT, canSprint, launch, speeds, steer } from '../src/physics/kinematics.js';
import { wallReaction } from '../src/player/footing.js';
import { aimDurationScale, automaticRecoil, headWound } from '../src/player/wounds.js';
import { beginInjection, treatmentTick, repair, injuryStamina, stamina, updateReserve, symptomTick, impairment, jumpCost } from '../src/player/treatment.js';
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

test('Only orange or worse on a single leg segment blocks sprint and lowers jumps', () => {
  for(const side of ['left','right']) for(const part of ['thigh','shin','foot']) {
    const key=side+'-'+part;
    const g=soldier({[key]:1});
    for (const level of [1,2,3,4,5]) {
      g.vitals.zones[key]=level;
      assert.ok(injuryStamina(g));
      assert.equal(canSprint(g),level<3);
      close(jump(g),level<3 ? 1 : 1-.1*Math.min(level,4));
    }
    g.vitals.zones[key]=4;
    for(const [mode,top] of [['walk', speeds.walk],['aim', speeds.aim],['duck',speeds.duck]]) {
      steer(g,1,mode==='aim',mode==='duck');
      close(-g.player.vz,top*.65);
      if(mode==='walk') assert.equal(wallReaction(g,-g.player.vz,false,false,-g.player.vz),'stumble');
    }
  }
});

test('Two yellow leg segments on either side count until one heals', () => {
  for (const other of ['left-foot','right-thigh']) {
    const g=soldier({'left-thigh':2,[other]:2});
    symptomTick(g,3);
    assert.equal(canSprint(g),false);
    close(jump(g),.8);
    g.vitals.zones[other]=1;
    assert.ok(canSprint(g));
    close(jump(g),1);
    steer(g,1,false,false);
    close(-g.player.vz,speeds.run*.825);
    assert.equal(wallReaction(g,-g.player.vz,false,false,-g.player.vz),'stumble');
  }
});

test('A yellow leg and yellow abdomen permit sprint with the abdominal costs', () => {
  const g=soldier({'right-foot':2,'left-abdomen':2,'right-hand':2});
  assert.ok(canSprint(g));
  close(jump(g),.85);
  g.locomotion='run';
  updateReserve(g,1);
  close(stamina(g),1-1/60);
});

test('Leg and abdomen penalties combine, but walking with Shift down no longer drains stamina', () => {
  const leg=soldier({'left-shin':4}), both=soldier({'right-abdomen':4,'left-shin':4});
  close(jump(leg),.6);
  close(jump(both),.42);
  close(jump({...both,treatment:{time:3}}),.21);
  for (const g of [leg,both]) {
    g.moving=true;
    g.locomotion='walk';
    updateReserve(g,1);
  }
  close(stamina(leg),1);
  close(stamina(both),1);
  launch(both);
  close(stamina(both),.75);
  updateReserve(both,1);
  close(stamina(both),.75);
  both.airborne=false;
  updateReserve(both,1);
  close(stamina(both),.85);
});

test('Head symptoms fade across all four levels, pause with the simulation, and fade after treatment', () => {
  const g=soldier();
  symptomTick(g,1/60);
  for(let level=1;level<=4;level++) {
    const before=headWound(g);
    g.vitals.zones.head=level;
    close(headWound(g),before);
    symptomTick(g,1/60);
    const first=headWound(g);
    assert.ok(first>before && first<(level/4)**2);
    symptomTick(g,0);
    close(headWound(g),first);
    symptomTick(g,2);
    close(headWound(g),(level/4)**2);
  }
  delete g.vitals.zones.head;
  symptomTick(g,.1);
  assert.ok(headWound(g)>0 && headWound(g)<1);
  symptomTick(g,2);
  close(headWound(g),0);
});

test('Repeated hits blend without flashing and the low HP threshold does not snap the camera', () => {
  const sample = hz => {
    const g=soldier();
    symptomTick(g,1/hz);
    g.vitals.health=24;
    g.vitals.zones.head=2;
    g.vitals.zones['right-hand']=4;
    close(impairment(g),0);
    for(let i=0;i<hz/10;i++) symptomTick(g,1/hz);
    assert.ok(impairment(g)>0 && impairment(g)<.44);
    assert.ok(automaticRecoil(g)>1 && automaticRecoil(g)<4);
    const before=headWound(g);
    g.vitals.zones.head=4;
    symptomTick(g,1/hz);
    assert.ok(headWound(g)>before);
    for(let i=1;i<hz/10;i++) symptomTick(g,1/hz);
    return headWound(g);
  };
  close(sample(30),sample(120));
});

test('A jump charges 5–25 points on takeoff exactly once, including at the exact affordability boundary', () => {
  for(const [level,cost] of [[0,.05],[1,.10],[2,.15],[3,.20],[4,.25],[7,.25]]) {
    const g=soldier({'right-hand':level});
    close(jumpCost(g),cost);
    g.impactFatigue=1-cost+.001;
    launch(g);
    assert.ok(!g.airborne);
    close(stamina(g),cost-.001);
    updateReserve(g,.01);
    launch(g);
    assert.ok(g.airborne);
    close(stamina(g),0);
  }
  const g=soldier();
  g.vitals.health=10;
  launch(g);
  close(stamina(g),.75);
  launch(g);
  g.airborne=false;
  g.recovery=.3;
  launch(g);
  assert.ok(!g.airborne);
  close(stamina(g),.75);
  updateReserve(g,10);
  close(stamina(g),.75);
});

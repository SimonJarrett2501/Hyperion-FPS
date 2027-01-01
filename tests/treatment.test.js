import test from 'node:test';
import assert from 'node:assert/strict';
import { freshVitals, takeHit, setWound } from '../src/combat/damage.js';
import { launch, steer, speeds, GRAVITY } from '../src/physics/kinematics.js';
import { survivalTick } from '../src/levels/atmosphere.js';
import { contactTime } from '../src/player/injection.js';
import { beginInjection, treatmentTick, repair, stamina, sideEffect } from '../src/player/treatment.js';

function patient() {
  const vitals = { ...freshVitals(), health:20, armour:12 };
  setWound(vitals,'head',6);
  return {
    vitals,
    air: { exposure: 0, vision: 0 }, player: { vx: 0, vz: 0 },
    keys: { KeyW: true, ShiftLeft: true }, yaw: 0, recovery: 0,
  };
}

test('The needle starts one dose on contact. A pause and repeated presses cannot change its duration', () => {
  const g = patient(), sounds = [];
  const tick = dt => treatmentTick(g, dt, k => sounds.push(k));
  assert.ok(beginInjection(g));
  tick(contactTime - .25);
  assert.equal(beginInjection(g), false);
  assert.deepEqual(sounds, []);
  tick(.5);
  assert.equal(g.vitals.health, 21);
  tick(0);
  tick(9.75);
  assert.equal(g.vitals.health, 60);
  assert.equal(g.vitals.zones.head, 1);
  assert.equal(stamina(g), .5);
  tick(10);
  assert.equal(g.vitals.health, 100);
  assert.deepEqual(g.vitals.zones, {});
  assert.equal(g.vitals.armour, 12);
  assert.equal(stamina(g), 0);
  g.vitals.health = 50;
  tick(29.9);
  assert.equal(beginInjection(g), false);
  tick(.1);
  assert.equal(stamina(g), 1);
  assert.equal(sideEffect(g.treatment), 0);
  assert.deepEqual(sounds, ['heal']);
  assert.ok(beginInjection(g));
});

test('Only wounds present at contact heal. No injections at full health or after death', () => {
  const g = patient();
  beginInjection(g);
  const tick = () => treatmentTick(g, 1/60, () => {});
  for (let i=0; i<720; i++) tick();
  g.vitals.health -= 2;
  setWound(g.vitals,'head',g.vitals.loss.head+2);
  for (let i=0; i<2400; i++) tick();
  assert.ok(Math.abs(g.vitals.health-98)<1e-8);
  assert.deepEqual(g.vitals.zones, {head: 1});
  assert.equal(g.treatment, null);
  for (const hp of [0,100]) {
    g.vitals.health = hp;
    assert.equal(beginInjection(g), false);
  }
});

test('Treatment halves jump height and stops sprinting until the full 50 seconds have elapsed', () => {
  const g = patient();
  const height = () => {
    g.airborne = false;
    launch(g);
    g.airborne = false;
    return g.vertical**2 / (2*GRAVITY);
  };
  const normal = height();
  beginInjection(g);
  treatmentTick(g, contactTime+49, () => {});
  assert.ok(Math.abs(height()-normal/2)<1e-9);
  steer(g, 1, false, false);
  assert.equal(-g.player.vz, speeds.walk);
  treatmentTick(g, 1, () => {});
  assert.equal(height(), normal);
  steer(g, 1, false, false);
  assert.equal(-g.player.vz, speeds.run);
});

test('Mars depletes stamina at the sprint threshold. Sealing the visor preserves treatment fatigue', () => {
  const g = patient();
  const mars = (open, dt) => survivalTick(g.air,-11,-33,0,open,dt);
  mars(true,15);
  assert.equal(stamina(g), .5);
  steer(g,1,false,false);
  assert.equal(-g.player.vz, speeds.run);
  beginInjection(g);
  treatmentTick(g,contactTime+5,()=>{});
  assert.equal(stamina(g), .5);
  mars(true,15);
  assert.equal(stamina(g), 0);
  g.treatment = null;
  steer(g,1,false,false);
  assert.equal(-g.player.vz, speeds.walk);
  g.treatment = { time: 5 };
  mars(false,.1);
  assert.equal(stamina(g), .75);
});

test('The kit is reusable, restores only armour and stays silent at full armour', () => {
  const { vitals } = patient(), calls = [];
  const use = () => repair(vitals,k=>calls.push(k));
  assert.ok(use());
  assert.equal(vitals.armour,100);
  assert.equal(use(),false);
  vitals.armour=0;
  assert.ok(use());
  assert.equal(vitals.health,20);
  assert.deepEqual(calls,['repair','repair']);
});

test('A wound sustained at the maximum indicator colour is still present after healing', () => {
  const g = patient();
  g.vitals.armour = 94;
  setWound(g.vitals,'left-hand',16);
  assert.equal(g.vitals.zones['left-hand'],4);
  beginInjection(g);
  treatmentTick(g, contactTime, () => {});
  takeHit(g.vitals, 'left-hand', false);
  treatmentTick(g, 20, () => {});
  assert.equal(g.vitals.zones['left-hand'],1);
  assert.ok(g.vitals.health < 100);
});

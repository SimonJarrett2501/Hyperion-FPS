import test from 'node:test';
import assert from 'node:assert/strict';
import { freshVitals } from '../src/combat/damage.js';
import { I, tr } from '../src/core/math.js';
import { canSprint, speeds, steer } from '../src/physics/kinematics.js';
import { stampSuit, suitSurface } from '../src/physics/suit.js';
import { advanceFooting, spendStamina } from '../src/player/footing.js';
import { impairment, repairTick, sprintSeconds, stamina } from '../src/player/treatment.js';

function runner(health) {
  return {
    active: true, vitals: { ...freshVitals(), health }, air: { exposure: 0 },
    keys: { KeyW: true, ShiftLeft: true }, locomotion: 'run',
    player: { vx: 0, vz: -speeds.run }, yaw: 0, recovery: 0,
  };
}
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-6, a+' != '+b);

test('Injury starts at 25%, worsens through critical health and does not stack with the same dose effect', () => {
  const strengths = [25.01,25,17.5,10,3].map(h => impairment(runner(h)));
  assert.equal(strengths[0],0);
  for (let i=1; i<strengths.length; i++) assert.ok(strengths[i]>strengths[i-1]);
  assert.equal(impairment({...runner(25),treatment:{ time:4 }}),1);
  const g=runner(25.01);
  advanceFooting(g,31);
  assert.equal(stamina(g),1);
});

test('Full uninterrupted sprint budget scales from 30 to 5 seconds. Empty forces walk without flutter', () => {
  for (const [health,seconds] of [[25,30],[17.5,17.5],[10.01,5+1/60]]) {
    const g=runner(health);
    close(sprintSeconds(g),seconds);
    for (let i=0; i<Math.round(60*seconds)-1; i++) advanceFooting(g,1/60);
    assert.ok(canSprint(g));
    advanceFooting(g,1/60);
    assert.equal(stamina(g),0);
    steer(g,1/60,false,false);
    close(-g.player.vz,speeds.walk);
    g.locomotion='walk';
    advanceFooting(g,1);
    close(stamina(g),.1);
    assert.equal(canSprint(g),false);
    g.keys.ShiftLeft=false;
    advanceFooting(g,1/60);
    assert.equal(canSprint(g),true);
  }
});

test('Holding Shift while stationary or airborne does not consume sprint stamina', () => {
  const g=runner(14);
  g.airborne=true;
  advanceFooting(g,3);
  g.airborne=false;
  g.locomotion='stand';
  advanceFooting(g,4);
  assert.equal(stamina(g),1);
});

test('Critical health disables sprint and caps recovery even after resealing, until health rises', () => {
  const g=runner(10);
  g.air.exposure=12;
  spendStamina(g,'stumble');
  advanceFooting(g,1);
  close(stamina(g),.5);
  g.air.exposure=0;
  g.locomotion='walk';
  advanceFooting(g,20);
  close(stamina(g),.5);
  assert.equal(canSprint(g),false);
  g.vitals.health=8;
  spendStamina(g,'fall');
  advanceFooting(g,6);
  assert.equal(stamina(g),0);
  assert.equal(canSprint(g),false);
  g.vitals.health=11;
  advanceFooting(g,1);
  assert.ok(stamina(g)>0 && canSprint(g));
});

test('The repair ring needs three continuous seconds. Cancellation preserves marks, completion clears only suit damage', () => {
  const g=runner(20), calls=[];
  Object.assign(g.vitals,{armour:8,marks:[[1]],zones:{head:2}});
  const tick=(dt,focused=true)=>repairTick(g,dt,focused,s=>calls.push(s));
  for (const interrupt of ['release','focus','pause','fall','death']) {
    g.keys.KeyE=true;
    g.repairTime=0;
    tick(2.98);
    g.keys.KeyE=interrupt!=='release';
    g.active=interrupt!=='pause';
    g.footing=interrupt==='fall'?{kind:'fall'}:null;
    if (interrupt==='death') g.vitals.health=0;
    assert.equal(tick(.1,interrupt!=='focus'),false);
    assert.equal(g.repairTime,null);
    assert.equal(g.vitals.armour,8);
    assert.equal(g.vitals.marks.length,1);
    g.active=true;
    g.footing=null;
    g.vitals.health=20;
  }
  g.repairTime=0;
  for(let i=0;i<179;i++) assert.equal(tick(1/60),false);
  assert.equal(tick(1/60),true);
  assert.equal(tick(3),false);
  assert.deepEqual(calls,['repair']);
  assert.equal(g.vitals.armour,100);
  assert.deepEqual(g.vitals.marks,[]);
  assert.equal(g.vitals.health,20);
  assert.deepEqual(g.vitals.zones,{head:2});
});

test('Suit marks return to the same bind point across poses and never project through cover', () => {
  const suit=suitSurface(new Float32Array([0,0,0, 1,0,0, 0,1,0]),[0,1,2],
    [0,1,0,0, 0,1,0,0, 0,1,0,0],[.5,.5,0,0, .5,.5,0,0, .5,.5,0,0],['UpperArm.L','Forearm.L']);
  const v=freshVitals();
  const fire=(x,limit)=>stampSuit(v,suit,[...I,...tr(x,0,0)],tr(3,0,4),[3.2+x/2,.2,6],[0,0,-1],limit);
  fire(.4,1);
  assert.equal(v.marks?.length || 0,0);
  for(const [joint,kind] of [['UpperArm.L',1],['Shin.R',1],['Head',2],['Spine',0]]) {
    suit.names[0]=joint;
    fire(.4,4);
    fire(-.2,4);
    for(const mark of v.marks.slice(-2)) {
      mark.slice(0,7).forEach((value,i)=>close(value,[.2,.2,0,kind,0,0,1][i]));
    }
  }
  assert.equal(v.marks.length,8);
});

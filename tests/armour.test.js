import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { I } from '../src/core/math.js';
import { freshVitals, takeHit } from '../src/combat/damage.js';
import { stampSuit, suitMask, suitSurface } from '../src/physics/suit.js';
import { arrival } from '../src/core/reconstruction.js';
import { beginInjection, repair, treatmentTick } from '../src/player/treatment.js';
import { contactTime } from '../src/player/injection.js';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-7, a+' != '+b);
const empty = () => ({...freshVitals(),armour:0});
function strike(v,id,count=1,layer='suit') {
  for (let i=0;i<count;i++) takeHit(v,id,false,layer);
}

test('skin UV at the hit distinguishes brown and yellow inserts from steel and painted plates',()=>{
  const mask=suitMask({width:3,height:1,data:[
    75,45,35,255, 240,190,20,255, 50,50,65,255
  ]});
  const mesh=suitSurface(new Float32Array([0,0,0,1,0,0,0,1,0]),[0,1,2],
    Array(12).fill(0),[1,0,0,0,1,0,0,0,1,0,0,0],['Forearm.L'],[0,0,1,0,0,0],mask);
  const contact = x=>stampSuit(freshVitals(),mesh,I,I,[x,.05,2],[0,0,-1],3);
  assert.equal(contact(.1),'suit');
  assert.equal(contact(.5),'suit');
  assert.equal(contact(.8),'metal');
  mesh.names[0]='Chest';
  assert.equal(contact(.5),'plate');
  assert.equal(contact(.1),'suit');
  mesh.names[0]='Pauldron.L';
  assert.equal(contact(.5),'metal');
});

test('health follows the contact layer, and the hand costs less HP than the abdomen',()=>{
  const loss=(id,layer,armour)=>{
    const v={...freshVitals(),armour};
    strike(v,id,1,layer);
    return 100-v.health;
  };
  const id='right-abdomen', full=loss(id,'suit',0);
  assert.ok(loss('right-hand','suit',0)<full);
  for (const [layer,percent] of [['suit',[90,95,100]],['metal',[0,45,90]],['plate',[0,25,75]]]) {
    [100,50,0].forEach((a,i)=>close(loss(id,layer,a),full*percent[i]/100));
  }
});

test('all fifteen yellow segments together leave 10 HP, even after reconstruction',()=>{
  const v=empty();
  const svg=readFileSync(new URL('../assets/ui/helios.svg',import.meta.url),'utf8');
  const ids=Array.from(svg.matchAll(/<g id="([^"]+)"/g),m=>m[1]).filter(id=>id!=='left-side');
  assert.equal(ids.length,15);
  for (const id of ids) {
    strike(v,id,id==='head'||id.endsWith('chest') ? 1 : 2);
    assert.equal(v.zones[id],2);
    assert.ok(v.health>0);
  }
  close(v.health,10);
  const restored=arrival({...v,health:0}).vitals;
  close(restored.health,10);
  assert.deepEqual(restored.zones,v.zones);
  assert.deepEqual(restored.loss,v.loss);
});

test('two unabsorbed vital hits kill, four hand hits turn red without instant death',()=>{
  for (const id of ['head','left-chest','right-chest']) {
    const v=empty();
    strike(v,id);
    assert.ok(v.health>0);
    strike(v,id);
    assert.equal(v.zones[id],4);
    assert.equal(v.health,0);
  }
  const v=empty();
  for (let i=1;i<=4;i++) {
    strike(v,'left-hand');
    assert.equal(v.zones['left-hand'],i);
    assert.ok(v.health>0);
  }
  const chest=empty();
  strike(chest,'left-chest',2,'plate');
  assert.equal(chest.zones['left-chest'],3);
  assert.ok(chest.health>0);
  strike(chest,'left-chest',1,'plate');
  assert.equal(chest.health,0);
});

test('rebuilding removes orange and red losses only and subsequent hits add to old wounds',()=>{
  const v=empty();
  strike(v,'right-hand');
  strike(v,'left-abdomen',2);
  const light=structuredClone(v);
  strike(v,'left-thigh',3);
  strike(v,'left-foot',4);
  const recovered=arrival(v).vitals;
  close(recovered.health-v.health,v.loss['left-thigh']+v.loss['left-foot']);
  strike(v,'head',2);
  assert.equal(v.health,0);
  const next=arrival(v).vitals;
  assert.deepEqual(next.zones,light.zones);
  assert.deepEqual(next.loss,light.loss);
  close(next.health,light.health);
  strike(next,'left-abdomen');
  assert.equal(next.zones['left-abdomen'],3);
  assert.equal(v.zones['left-abdomen'],2);
  const again=arrival(next).vitals;
  close(again.health,100-light.loss['right-hand']);
});

test('repair cannot heal, and partial treatment keeps the new injury on the same segment',()=>{
  const g={vitals:empty()};
  strike(g.vitals,'right-hand',3);
  const loss=g.vitals.loss['right-hand'];
  assert.ok(beginInjection(g));
  const tick=t=>treatmentTick(g,t,()=>{});
  tick(contactTime+10);
  assert.equal(g.vitals.zones['right-hand'],2);
  close(arrival(g.vitals).vitals.health,100-loss/2);
  strike(g.vitals,'right-hand');
  tick(10);
  close(g.vitals.loss['right-hand'],loss/3);
  close(g.vitals.health,100-loss/3);
  const before=g.vitals.health;
  repair(g.vitals,()=>{});
  assert.equal(g.vitals.health,before);
  assert.equal(g.vitals.armour,100);
  close(arrival(g.vitals).vitals.health,before);
});

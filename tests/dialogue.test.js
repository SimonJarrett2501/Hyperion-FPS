import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../src/player/lines.js';
import { speak, gunfire, dialogueTick, silenceOnDeath, afterReconstruction } from '../src/player/dialogue.js';
import { initialAtmosphere, survivalTick } from '../src/levels/atmosphere.js';
import { freshVitals } from '../src/combat/damage.js';
import { samples } from '../src/core/samples.js';
import { game } from '../src/core/state.js';
import { syncSpeech, stopEffects, worldSpeed } from '../src/core/audio.js';

const soldier = () => ({ time: 0, air: initialAtmosphere(), vitals: freshVitals(), open: false });
function tick(g, seconds = .01, falling = false) {
  g.time += seconds;
  dialogueTick(g, falling);
  return g.dialogue.current?.key;
}

test('numbered bilingual takes have non-overlapping windows in both renders', () => {
  const takes = Object.values(lines).flat().filter(l => Number.isFinite(l.seconds)).sort((a,b) => a.offset-b.offset);
  assert.equal(takes.length, 71);
  assert.ok(takes.every((l,i) => /[а-яё]/i.test(l.ru) && /[a-z]/i.test(l.en) &&
    l.seconds > 0 && (!i || takes[i-1].offset + takes[i-1].seconds < l.offset)));
  assert.equal(lines.heal[4].ru, 'Мерзкое ощущение, будто песок по... венам.');
  assert.equal(lines.locked[4].en, 'Any chance it opens from the other side?');
  assert.ok(samples['infantryman/open'] && samples['infantryman/helmet'] && samples['infantryman/suffocate']);
});

test('open visor in thin air interrupts speech until the visor shuts or cabin pressure returns', () => {
  const g = soldier();
  const air = (open,z,dt) => {
    survivalTick(g.air,0,z,0,open,dt,g.vitals);
    return tick(g,dt);
  };
  speak(g,'locked');
  assert.equal(air(true,-24,1),'suffocate');
  const cue = g.dialogue.current;
  speak(g,'noammo');
  air(true,-24,28);
  assert.equal(g.dialogue.current,cue);
  assert.equal(air(false,-24,.01),'exhausted');
  const first = g.dialogue.current.line;
  assert.equal(air(false,-24,5),undefined);
  assert.equal(air(true,-24,.5),'suffocate');
  assert.equal(air(true,12,.01),'exhausted');
  assert.notEqual(g.dialogue.current.line,first);
});

test('one fall cry across the flight and impact, separate wall fall, death interrupts and rebuild uses cause', () => {
  const g = soldier();
  assert.equal(tick(g,.05,true),'fall');
  g.footing = {kind:'fall'};
  assert.equal(tick(g,3),undefined);
  g.footing=null;
  tick(g);
  g.footing={kind:'fall',wall:true};
  assert.equal(tick(g),'fall');
  for (const [cause,key] of [['fall','deathfall'],['shot','deathshot'],['explosion','deathexplode'],['hypoxia',undefined]]) {
    silenceOnDeath(g);
    afterReconstruction(g,cause);
    assert.equal(g.dialogue.current?.key,key);
  }
});

test('armour and stamina trigger once on the 10% crossing and re-arm after recovery', () => {
  const g = soldier();
  g.vitals.armour=10.1;
  g.impactFatigue=.899;
  assert.equal(tick(g),undefined);
  g.vitals.armour=10;
  assert.equal(tick(g),'deseal');
  g.vitals.armour=0;
  assert.equal(tick(g,4),undefined);
  g.impactFatigue=.90;
  assert.equal(tick(g),'exhausted');
  assert.equal(tick(g,5),undefined);
  g.vitals.armour=100;
  tick(g);
  g.vitals.armour=9;
  assert.equal(tick(g),'deseal');
});

test('healing requires contact, no repeated commentary during treatment or dry trigger spam', () => {
  const g = soldier();
  g.injection=.1;
  assert.equal(tick(g),undefined);
  g.treatment={time:0};
  assert.equal(tick(g),'heal');
  assert.equal(tick(g,5),undefined);
  speak(g,'noammo');
  const first = g.dialogue.current;
  speak(g,'noammo');
  assert.equal(g.dialogue.current,first);
  assert.equal(tick(g,3),undefined);
  speak(g,'noammo');
  assert.notEqual(g.dialogue.current.line,first.line);
});

test('thirty seconds of firefight plus five quiet seconds, never target practice alone', () => {
  const g = soldier();
  for (const hostile of [false,true]) {
    for (let t=0;t<=30;t+=3) {
      tick(g,3);
      gunfire(g,hostile);
    }
    assert.equal(tick(g,4.99),undefined);
    assert.equal(tick(g,.01),hostile ? 'afterlongfight' : undefined);
    assert.equal(tick(g,5),undefined);
  }
});

test('synchronised sources switch routes mid-take, respect stasis and stop the breathing loop', () => {
  const nodes=[];
  Object.assign(game,soldier(),{
    mix: {input:{}, master:{gain:{}}, setSpeed(){}}, ambient:{playbackRate:{}},
    audio: {
      currentTime:0,
      createBufferSource(){
        const node={ playbackRate:{}, connect(bus){this.bus=bus;return bus},
          start(...args){this.args=args}, stop(){this.stopped=true} };
        nodes.push(node);
        return node;
      },
      createGain(){return {gain:{setTargetAtTime(v){this.value=v}},connect(dest){this.dest=dest}}}
    }
  });
  for(const name of ['open','helmet','suffocate'])
    game.clips['infantryman/'+name]={length:100,sampleRate:100,numberOfChannels:1,getChannelData:()=>new Float32Array(100)};
  speak(game,'repair');
  syncSpeech();
  const [open,closed]=nodes;
  assert.deepEqual(open.args,closed.args);
  assert.equal(open.bus.dest,game.mix.input);
  assert.equal(closed.bus.dest,game.mix.master);
  assert.equal(open.bus.gain.value,0);
  assert.ok(closed.bus.gain.value>0);
  game.open=true;
  tick(game);
  syncSpeech();
  assert.equal(nodes.length,2);
  assert.ok(open.bus.gain.value>0);
  assert.equal(closed.bus.gain.value,0);
  worldSpeed(.4);
  assert.equal(closed.playbackRate.value,.4);
  game.air.exposure=1;
  tick(game);
  syncSpeech();
  assert.ok(nodes[2].loop && closed.stopped && open.stopped);
  assert.equal(nodes[2].bus.dest,game.mix.input);
  game.air.exposure=0;
  tick(game);
  syncSpeech();
  assert.ok(nodes[2].stopped && nodes.length===5);
  stopEffects();
});

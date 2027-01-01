import { balance } from '../combat/balance.js';
import { stamina } from './treatment.js';
import { lines } from './lines.js';

const quietSeconds = 5;
const longFightSeconds = 30;
const priority = {
  afterlongfight: 0, locked: 1, noammo: 1, newammo: 1,
  heal: 2, repair: 2, exhausted: 2, bigenemy: 2,
  deathfall: 3, deathshot: 3, deathexplode: 3, deseal: 3, fall: 4, suffocate: 5,
};
const speech = g => g.dialogue ??= { previous: {} };

function start(g, key) {
  const d = speech(g), bank = lines[key];
  const last = d.previous[key];
  // Uniform choice without replaying the previous take of this event.
  const skipLast = last != null && bank.length > 1;
  let index = Math.floor(Math.random() * (bank.length - (skipLast ? 1 : 0)));
  if (skipLast && index >= last) index++;
  d.previous[key] = index;
  const line = bank[index];
  const readable = Math.max(1.3, Math.max(line.ru.length, line.en.length) / 19);
  d.current = { key, line, started: g.time, until: g.time + Math.max(line.seconds, readable) };
}

// Events are independent of audio availability. A muted game still shows captions.
// Do not queue button presses. Keep at most one pending status behind an urgent cry.
export function speak(g, key) {
  if (g.reconstruction || !g.vitals.health) return;
  const d = speech(g);
  if (d.choking || g.air.exposure > 0) return;
  const busy = d.current && g.time < d.current.until;
  if (busy && priority[key] <= priority[d.current.key]) {
    if (key !== d.current.key && priority[key] >= 2 &&
        (!d.pending || priority[key] > priority[d.pending])) d.pending = key;
    return;
  }
  start(g, key);
}

export function silenceOnDeath(g) {
  const { previous, lowArmour } = speech(g);
  g.dialogue = { previous, lowArmour };
}

export function afterReconstruction(g, cause) {
  const key = { shot: 'deathshot', fall: 'deathfall', explosion: 'deathexplode' }[cause];
  if (key) speak(g, key);
}

// Count live gunfire, including pauses between bursts. Target practice alone
// cannot trigger the post-battle line, and the five quiet seconds don't count.
export function gunfire(g, hostile) {
  const d = speech(g);
  if (!d.fight || g.time - d.fight.last >= quietSeconds)
    d.fight = { start: g.time, hostile: false };
  d.fight.last = g.time;
  d.fight.hostile ||= hostile;
}

export function dialogueTick(g, fallingFromHeight) {
  const d = speech(g);
  const choking = g.air.exposure > 0;
  const lowArmour = g.vitals.armour <= balance.armour * .1 + 1e-8;
  const tired = stamina(g) <= .1 + 1e-8;
  const falling = fallingFromHeight || g.footing?.kind === 'fall';
  if (d.current && g.time >= d.current.until) d.current = null;
  if (choking !== !!d.choking) {
    d.choking = choking;
    d.pending = null;
    start(g, choking ? 'suffocate' : 'exhausted');
  }
  if (falling && !d.falling) speak(g, 'fall');
  if (lowArmour && !d.lowArmour) speak(g, 'deseal');
  if (g.treatment && !d.healing) speak(g, 'heal');
  if (tired && !d.tired) speak(g, 'exhausted');
  d.falling = falling;
  d.lowArmour = lowArmour;
  d.healing = !!g.treatment;
  d.tired = tired;

  if (d.fight && g.time - d.fight.last >= quietSeconds - 1e-8) {
    if (d.fight.hostile && d.fight.last - d.fight.start >= longFightSeconds - 1e-8)
      speak(g, 'afterlongfight');
    d.fight = null;
  }
  if (!d.current && d.pending) {
    const key = d.pending;
    d.pending = null;
    if (key !== 'deseal' || lowArmour) speak(g, key);
  }
}

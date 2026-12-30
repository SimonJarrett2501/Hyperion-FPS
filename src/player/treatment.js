import { abdomenWound, legWound } from './wounds.js';
import { balance } from '../combat/balance.js';
import { sprintLimit } from '../levels/atmosphere.js';
import { step, tr } from '../core/math.js';
import { contactTime, injectionLength } from './injection.js';

export const healSeconds = 20;
export const effectSeconds = healSeconds + 30;
export const repairSeconds = 3;
export const kitPosition = tr(-8.031, 1.470, 23.01);

export function beginInjection(g) {
  if (g.injection != null || g.treatment || g.vitals.health <= 0 ||
      g.vitals.health >= balance.health || g.reconstruction) return false;
  g.injection = 0;
  return true;
}

// Both the hand and the treatment run on simulation time. Only the part
// of a frame after the needle contacts the port counts toward the dose.
export function treatmentTick(g, dt, sound) {
  const v = g.vitals;
  if (dt <= 0 || g.reconstruction || v.health <= 0) return;
  if (g.injection != null) {
    const start = g.injection;
    g.injection += dt;
    if (start < contactTime && g.injection >= contactTime) {
      g.treatment = { time: 0, missing: balance.health - v.health, wounds: Object.entries(v.zones) };
      sound('heal');
      dt = g.injection - contactTime;
    }
    if (g.injection >= injectionLength) g.injection = null;
  }
  const dose = g.treatment;
  if (!dose) return;
  const before = dose.time;
  dose.time += dt;
  if (before < healSeconds) {
    // Do not erase damage taken after injection or set health blindly to full.
    if (dose.time > healSeconds - 1e-8) dose.time = Math.max(healSeconds, dose.time);
    const a = before / healSeconds, b = Math.min(1, dose.time / healSeconds);
    v.health += (b - a) * dose.missing;
    if (v.health >= balance.health - 1e-8) v.health = balance.health;
    for (const [id, level] of dose.wounds) {
      const healed = Math.floor(level*b) - Math.floor(level*a);
      if (healed && (v.zones[id] -= healed) <= 0) delete v.zones[id];
    }
  }
  if (dose.time >= effectSeconds - 1e-8) g.treatment = null;
}

export function sideEffect(dose) {
  if (!dose) return 0;
  return step(0, 2, dose.time) * (1 - step(effectSeconds - 3, effectSeconds, dose.time));
}

const healthFraction = g => (g.vitals?.health ?? balance.health)/balance.health;
export const wounded = g => healthFraction(g) <= .25;
export const critical = g => healthFraction(g) <= .10;

export const limitedSprint = g => wounded(g) || abdomenWound(g) > 0;
export const injuryStamina = g => limitedSprint(g) || legWound(g) > 0;

// Seconds of continuous running per full reserve, excluding impacts.
export function sprintSeconds(g) {
  const healthBudget = wounded(g) ? 5 + 25 * Math.max(0, (healthFraction(g)-.10)/.15) : Infinity;
  const abdomen = abdomenWound(g);
  return Math.min(healthBudget, abdomen ? 30 / abdomen : Infinity);
}

// A single strength drives helmet roll, double vision and the visible spine.
// Avoid abruptly losing the injury effect when an injection begins.
export function impairment(g) {
  const injury = wounded(g) ? .44 + 2.12*(1-healthFraction(g)/.25) : 0;
  return Math.max(injury, sideEffect(g.treatment));
}

function reserve(g) {
  const t = g.treatment?.time ?? 0;
  const injection = t < healSeconds ? 1 - t/healSeconds : (t-healSeconds)/(effectSeconds-healSeconds);
  return Math.max(0, Math.min(injection, 1 - (g.air?.exposure || 0)/sprintLimit));
}

export function stamina(g) {
  const available = critical(g) ? Math.min(reserve(g), g.criticalReserve ?? 1) : reserve(g);
  const remaining = available - (g.impactFatigue || 0);
  return remaining < 1e-8 ? 0 : remaining;
}

// Closing the visor or outlasting a dose must not refill a critical patient.
export function updateReserve(g,dt) {
  g.criticalReserve = critical(g) ? Math.min(g.criticalReserve ?? 1,reserve(g)) : null;
  const sprintHeld = g.keys?.ShiftLeft || g.keys?.ShiftRight;
  if (!sprintHeld || !limitedSprint(g) || stamina(g) === 1) g.exhausted = false;
  const legs = legWound(g);
  let cost = 0;
  if (!g.airborne && g.footing?.kind !== 'fall') {
    if (legs && g.moving) {
      // A wounded leg rules out sprinting. Abdominal strain adds to the cost of each stride.
      cost = (legs + abdomenWound(g)) / 30;
    } else if (sprintHeld && !critical(g) && g.locomotion === 'run') {
      cost = 1 / sprintSeconds(g);
    }
  }
  if (cost > 0) {
    g.impactFatigue = (g.impactFatigue || 0) + Math.min(stamina(g), dt * cost);
    if (!stamina(g)) g.exhausted = true;
  } else if (!critical(g) && !g.footing && g.impactFatigue) {
    g.impactFatigue -= dt * .1;
    if (g.impactFatigue < 1e-8) g.impactFatigue = 0;
  }
}

export function repairTick(g, dt, focused, sound) {
  if (g.repairTime == null) return false;
  if (!focused || !g.keys.KeyE || !g.active || g.reconstruction || g.injection != null ||
      g.footing?.kind === 'fall' || g.vitals.health <= 0) {
    g.repairTime = null;
    return false;
  }
  g.repairTime += dt;
  if (g.repairTime < repairSeconds - 1e-8) return false;
  g.repairTime = null;
  return repair(g.vitals, sound);
}

export function repair(vitals, sound) {
  if (vitals.armour >= balance.armour) return false;
  vitals.armour = balance.armour;
  vitals.marks = [];
  sound('repair');
  return true;
}

import { advanceWounds, abdomenWound, legWound, legsImpaired } from './wounds.js';
import { setWound } from '../combat/damage.js';
import { balance } from '../combat/balance.js';
import { sprintLimit } from '../levels/atmosphere.js';
import { step, tr } from '../core/math.js';
import { contactTime, injectionLength } from './injection.js';

const packHpPerSecond = 1 / 20;
export const healSeconds = 20;
export const effectSeconds = healSeconds + 30;
export const repairSeconds = 3;
export const kitPosition = tr(-8.031, 1.470, 23.01);

// The mounted life-support pack shares one healing budget across all
// injuries. Only the damage still scheduled for the injector is reserved.
export function lifeSupportTick(g, dt) {
  const v = g.vitals;
  if (dt <= 0 || g.reconstruction || v.health <= 0 || v.health >= balance.health) return;
  const dose = g.treatment;
  const pending = dose && dose.time < healSeconds ? 1 - dose.time / healSeconds : 0;
  const missing = balance.health - v.health - (pending ? pending * dose.missing : 0);
  if (missing <= 1e-8) return;
  const restored = Math.min(missing, dt * packHpPerSecond);
  const fraction = restored / missing;
  for (const id in v.loss) {
    const reserved = pending ? pending * (dose.wounds[id] || 0) : 0;
    const untreated = v.loss[id] - reserved;
    if (untreated > 0) setWound(v, id, v.loss[id] - untreated * fraction);
  }
  v.health += restored;
  if (v.health >= balance.health - 1e-8) v.health = balance.health;
}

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
      g.treatment = { time: 0, missing: balance.health - v.health, wounds: { ...v.loss } };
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
    for (const id in dose.wounds) {
      setWound(v,id,(v.loss[id] || 0) - dose.wounds[id]*(b-a));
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

const healthEffect = g => wounded(g) ? .44 + 2.12*(1-healthFraction(g)/.25) : 0;

export function symptomTick(g, dt) {
  advanceWounds(g.vitals, dt, healthEffect(g));
}

// Smooth the low-health contribution too, including shots crossing 25% HP.
export function impairment(g) {
  const injury = g.vitals?.effects?.health ?? healthEffect(g);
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

// A healthy jump costs five points. The worst local wound or overall
// health loss sets the surcharge, without double-counting the same hit.
export function jumpCost(g) {
  const zones = g.vitals?.zones;
  let severity = (1 - healthFraction(g)) / .9;
  for (const id in zones) severity = Math.max(severity, zones[id] / 4);
  return .05 + .20 * Math.min(1, Math.max(0, severity));
}

export function drainStamina(g, cost) {
  g.impactFatigue = (g.impactFatigue || 0) + Math.min(stamina(g),cost);
}

// Closing the visor or outlasting a dose must not refill a critical patient.
export function updateReserve(g,dt) {
  g.criticalReserve = critical(g) ? Math.min(g.criticalReserve ?? 1,reserve(g)) : null;
  const sprintHeld = g.keys?.ShiftLeft || g.keys?.ShiftRight;
  if (!sprintHeld || !limitedSprint(g) || stamina(g) === 1) g.exhausted = false;
  if (g.airborne || g.footing?.kind === 'fall' || critical(g)) return;
  if (sprintHeld && limitedSprint(g) && !legsImpaired(g) && g.locomotion === 'run') {
    drainStamina(g, dt / sprintSeconds(g));
    if (!stamina(g)) g.exhausted = true;
  } else if (!g.footing && g.impactFatigue) {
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

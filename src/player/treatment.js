import { balance } from '../combat/balance.js';
import { sprintLimit } from '../levels/atmosphere.js';
import { step, tr } from '../core/math.js';
import { contactTime, injectionLength } from './injection.js';

export const healSeconds = 20;
export const effectSeconds = healSeconds + 30;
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

export function stamina(g) {
  const t = g.treatment?.time ?? 0;
  const injection = t < healSeconds ? 1 - t/healSeconds : (t-healSeconds)/(effectSeconds-healSeconds);
  const reserve = Math.min(injection, 1 - g.air.exposure/sprintLimit);
  return Math.max(0, reserve - (g.impactFatigue || 0));
}

export function repair(vitals, sound) {
  if (vitals.armour >= balance.armour) return false;
  vitals.armour = balance.armour;
  sound('repair');
  return true;
}

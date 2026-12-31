import { inChamber, hasFloorPlan } from './layout.js';

export const cycleSeconds = 5;
export const sprintLimit = 30;
export const survivalLimit = 120;
export const foundationY = -20;

export function initialAtmosphere() {
  return { vacuum: false, cycling: false, call: null, remaining: 0, exposure: 0, vision: 0 };
}
export function syncLocks(air, doors) {
  for (const d of doors) {
    if (d.airlock) d.lock = air.cycling || (d.airlock === 'outer') !== air.vacuum;
  }
}
// External switches request their own side. Never reverse a running cycle
// or pump a chamber that already matches the caller's pressure.
export function beginCycle(air, doors, control = 'panel') {
  if (air.cycling || control === 'gate') return false;
  if (control !== 'panel' && (control === 'outer') === air.vacuum) return false;
  air.call = control === 'panel' ? null : control;
  air.cycling = true;
  air.remaining = cycleSeconds;
  syncLocks(air, doors);
  for (const d of doors) {
    if (!d.airlock || (!d.q && !d.busy)) continue;
    Object.assign(d, { busy: true, begin: d.q, goal: 0, t: 0, tryT: 0 });
  }
  return true;
}
export function cycleTick(air, doors, x, z, dt) {
  if (!air.cycling) return;
  if (air.call || inChamber(x, z)) {
    if (doors.some((d) => d.airlock && (d.q > 0 || d.goal))) return;
    air.remaining -= dt;
    if (air.remaining > 1e-8) return;
    air.vacuum = !air.vacuum;
  }
  // If the operator slips through a closing door, keep the previous pressure.
  air.call = null;
  air.cycling = false;
  air.remaining = 0;
  syncLocks(air, doors);
}

// The centre of the supplied dial is 1 atm. Its left stop is below
// the lowest printed graduation. The pointer waits for both door seals.
export function gaugeAngle(air) {
  const progress = air.cycling ? 1 - air.remaining / cycleSeconds : 0;
  const drop = air.vacuum ? 1 - progress : progress;
  // 22.5° per 0.2 atm through the last printed mark (0.4). Compress
  // the remaining travel to keep the tip above the lower bezel.
  const degrees = Math.min(drop,.6)*112.5 + Math.max(0,drop-.6)*42.5;
  return degrees * Math.PI / 180;
}

export function exposed(air, x, z) {
  return !hasFloorPlan(x, z) || z < -5.4 || (inChamber(x, z) && air.vacuum);
}

export function survivalTick(air, x, z, altitude, open, dt, vitals) {
  if (z < 219 && altitude <= foundationY) return 'fall';
  if (open && exposed(air, x, z)) {
    const before = air.exposure;
    air.exposure += dt;
    // Spread the remaining HP over the remaining breathable time, even if
    // a wound or injection changed HP since the last simulation tick.
    if (vitals && air.exposure > sprintLimit) {
      const left = survivalLimit - air.exposure;
      vitals.health = left <= 1e-8 ? 0 :
        vitals.health * (left / (survivalLimit - Math.max(before, sprintLimit)));
    }
    air.vision = Math.max(air.vision, Math.sqrt(air.exposure / survivalLimit));
  } else {
    air.exposure = 0;
    air.vision = Math.max(0, air.vision - dt);
  }
  if (air.exposure >= survivalLimit - 1e-8) return 'hypoxia';
}

import { inChamber, hasFloorPlan } from './layout.js';

export const cycleSeconds = 5;
export const sprintLimit = 30;
export const survivalLimit = 120;
export const foundationY = -20;

export function initialAtmosphere() {
  return { vacuum: false, cycling: false, remaining: 0, exposure: 0, vision: 0 };
}
export function syncLocks(air, doors) {
  for (const d of doors) {
    if (d.airlock) d.lock = air.cycling || (d.airlock === 'outer') !== air.vacuum;
  }
}
export function beginCycle(air, doors) {
  if (air.cycling) return;
  air.cycling = true;
  air.remaining = cycleSeconds;
  syncLocks(air, doors);
  for (const d of doors) {
    if (!d.airlock || (!d.q && !d.busy)) continue;
    Object.assign(d, { busy: true, begin: d.q, goal: 0, t: 0, tryT: 0 });
  }
}
export function cycleTick(air, doors, x, z, dt) {
  if (!air.cycling) return;
  if (inChamber(x, z)) {
    if (doors.some((d) => d.airlock && (d.q > 0 || d.goal))) return;
    air.remaining -= dt;
    if (air.remaining > 1e-8) return;
    air.vacuum = !air.vacuum;
  }
  // If the operator slips through a closing door, keep the previous pressure.
  air.cycling = false;
  air.remaining = 0;
  syncLocks(air, doors);
}

export function exposed(air, x, z) {
  return !hasFloorPlan(x, z) || z < -5.4 || (inChamber(x, z) && air.vacuum);
}

export function survivalTick(air, x, z, altitude, open, dt) {
  if (altitude <= foundationY) return 'fall';
  if (open && exposed(air, x, z)) {
    air.exposure += dt;
    air.vision = Math.max(air.vision, Math.sqrt(air.exposure / survivalLimit));
  } else {
    air.exposure = 0;
    air.vision = Math.max(0, air.vision - dt);
  }
  if (air.exposure >= survivalLimit - 1e-8) return 'hypoxia';
}

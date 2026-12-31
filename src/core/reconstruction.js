import { freshVitals } from '../combat/damage.js';
import { station } from '../levels/layout.js';
import { defaults } from '../station/motion.js';

// Simulation seconds, measured from the cut to the transfer tunnel. Negative
// times belong to the overhead shot. Only a fall into the exterior void skips impact.
export const collapse = 2.4;
export const dissolve = 1;
export const transit = 2.2;
export const build = 3;
export const deployEnd = transit + defaults.deploy;
const hold = .55;
export const finish = deployEnd + build + hold;

export function reconstruction(cause, impact = 0) {
  return { cause, impact, time: cause === 'fall' && !impact ? 0 : -collapse - dissolve };
}

export function stageAt(time) {
  if (time < -dissolve) return { phase: 'collapse', progress: 1 + (time + dissolve) / collapse };
  if (time < 0) return { phase: 'disperse', progress: 1 + time / dissolve };
  if (time < transit) return { phase: 'tunnel', progress: time / transit };
  if (time < deployEnd) return { phase: 'open', progress: (time - transit) / defaults.deploy };
  if (time < deployEnd + build) return { phase: 'build', progress: (time - deployEnd) / build };
  if (time < finish) return { phase: 'hold', progress: (time - deployEnd - build) / hold };
  return { phase: 'live', progress: 1 };
}

// Just clear of the plinth, between the station and the door into КД-МО.
export function arrival({ armour, marks }) {
  const { x, z, yaw, radius } = station;
  const distance = radius + .69;
  return {
    // Rebuild the soldier, keeping the suit as it was after the last hit.
    vitals: { ...freshVitals(), armour, marks },
    player: { x: x + distance * Math.sin(yaw), z: z + distance * Math.cos(yaw), vx: 0, vz: 0 },
    yaw: Math.PI - yaw, pitch: 0,
  };
}

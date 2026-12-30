import { step, rad } from '../core/math.js';
import { speeds, canSprint } from '../physics/kinematics.js';
import { stamina } from './treatment.js';

export const fallSeconds = .86;
export const riseSeconds = 5;
export const stumbleSeconds = .8;
export const lowStamina = g => stamina(g) < .5;

// Only the approach normal counts. Skimming a wall at sprint speed is safe.
export function wallReaction(g, approach, crouched, aiming, speed) {
  if (crouched || aiming || g.airborne) return;
  const maximum = canSprint(g) ? speeds.run : speeds.walk;
  if (speed >= maximum - 1e-6 && approach >= maximum * .8) return lowStamina(g) ? 'fall' : 'stumble';
}

// The bevel at the edge can catch a boot below the nominal lid height.
// Classify levels using the two support heights, never the apex of the jump.
export function landingReaction(from, to, height) {
  if (from == null) return;
  const levels = Math.round((from - to) / height);
  if (levels >= 2) return 'fall';
  if (levels === 1) return 'stumble';
}

export function advanceFooting(g, dt) {
  const f = g.footing;
  if (!f) return;
  f.time += dt;
  const end = f.kind === 'fall' ? fallSeconds + riseSeconds : stumbleSeconds;
  if (f.time >= end - 1e-8) g.footing = null;
}

// Count steps actually taken, so standing still, jumping and pushing against
// a wall cannot trigger another misstep. Use the current gait phase for the catching foot.
export function tiredStep(g, planted) {
  if (!lowStamina(g)) g.tiredSteps = 0;
  else if (planted && !g.footing && !g.ducked && !g.aimLock && g.injection == null &&
    (g.mode === 'Hip' || g.mode === 'Carry') && ++g.tiredSteps >= 8) {
    g.tiredSteps = 0;
    return 'stumble';
  }
}

// A short knee buckle, or a fall onto the pack followed by a seated
// recovery, feet tucked underneath, weight forward, then standing up.
export function footingPose(f) {
  const t = f.time, side = f.side;
  if (f.kind === 'stumble') {
    const dip = step(0,.21,t) * (1-step(.21,.65,t));
    const catchStep = step(.18,.4,t) * (1-step(.4,stumbleSeconds,t));
    const rock = dip - .43*catchStep;
    return {
      dip, catchStep, side, wall:f.wall, turn:0, weight:0,
      pitch:rad*((f.wall ? 12 : -19)*rock - 4*catchStep),
      roll:rad*side*(7*dip - 5*catchStep), drop:.22*dip + .06*catchStep,
    };
  }
  const up = t - fallSeconds;
  const weight = step(0,.34,t) * (1-step(3.9,riseSeconds,up));
  const hit = Math.sin(Math.PI*step(.62,fallSeconds,t));
  const sink = step(.04,.72,t) * (1-step(2.15,4.64,up));
  const recline = step(.12,.72,t) * (1-step(.34,2.02,up));
  const tuck = step(.65,2.45,up) * (1-step(2.85,4.48,up));
  const push = step(1.55,2.86,up) * (1-step(3.04,4.7,up));
  const brace = step(.05,.41,t) * (1-step(.44,.82,t));
  const roll = side * (9*brace - 6*hit + 13*tuck - 4*push);
  return {
    weight, sink, recline, hit, tuck, push, brace, side, wall:f.wall,
    turn:f.turn*weight, roll:rad*roll,
    pitch:rad*(54*recline - 14*brace - 32*push - 9*hit),
    drop: .72*sink + .72*recline + .05*hit,
  };
}

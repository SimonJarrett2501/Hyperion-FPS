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

// Use incoming horizontal momentum before the collision clears it. The
// orbit camera and the direction keys do not determine how the suit lands.
export function forwardFall({ player, yaw }, wall) {
  return !wall && player.vx*Math.sin(yaw) - player.vz*Math.cos(yaw) > 1e-6;
}

export function spendStamina(g, kind) {
  const cost = kind === 'fall' ? .5 : .1;
  g.impactFatigue = (g.impactFatigue || 0) + Math.min(stamina(g),cost);
}

export function advanceFooting(g, dt, sound) {
  const f = g.footing;
  if (f) {
    const before = f.time;
    f.time += dt;
    const fall = f.kind === 'fall';
    const end = fall ? fallSeconds + riseSeconds : stumbleSeconds;
    if (fall) {
      // The impact peaks about 0.2 s into the recording. The rising
      // clip starts with the soldier gathering himself on the ground.
      const cue = f.rag ? (f.wall ? .32 : .18) : .55;
      if (before < cue && f.time >= cue) sound?.('fall');
      if (before < fallSeconds && f.time >= fallSeconds) sound?.('gets-up');
    }
    if (f.time < end - 1e-8) return;
    g.footing = null;
    dt = Math.max(0, f.time-end);
  }
  if (g.impactFatigue) {
    g.impactFatigue -= dt * .1;
    if (g.impactFatigue < 1e-8) g.impactFatigue = 0;
  }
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
  // Lead the falling body with the brace targets. Meet the original
  // prone pose exactly at the start of the five-second rise.
  const t = f.rag && f.time < fallSeconds ? f.time + .17*Math.sin(Math.PI*f.time/fallSeconds) : f.time;
  const side = f.side;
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
  // Keep the eye and enemy sight checks on the descending helmet as
  // the suit compresses, then hand back to the recovery camera.
  const drop = nominal => {
    if (!f.rag) return nominal;
    const physical = f.rag.headHeight - f.rag.joints.Head.p[1];
    return physical + (nominal-physical)*step(.36,.76,f.time);
  };
  if (f.front) {
    // Absorb the impact on the forearms, push the chest up, draw a knee
    // under the pelvis, plant the opposite boot, then stand.
    const weight = step(0,.4,t) * (1-step(3.95,riseSeconds,up));
    const hit = Math.sin(Math.PI*step(.6,fallSeconds,t));
    const tip = step(.04,.73,t);
    const press = step(.35,1.84,up);
    const kneel = step(1.15,2.75,up);
    const plant = step(2.15,3.28,up);
    const stand = step(3.12,4.76,up);
    const flat = tip * (1-press);
    const tilt = 90*tip - 32*press - 38*kneel + 11*plant - 31*stand + 3*hit;
    const hip = 1.025 - .815*tip + .38*kneel + .435*stand - .015*hit;
    return {
      weight, side, hit, tip, press, kneel, plant, stand, flat, tilt, hip,
      turn:f.turn*weight, roll:rad*side*(6*tip - 10*hit - 12*kneel + 6*stand),
      pitch:rad*(-tilt + 20*flat + 11*(press-stand) - 6*hit),
      drop:drop(1.025 - hip + .68*(1-Math.cos(tilt*rad))),
    };
  }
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
    drop:drop(.72*sink + .72*recline + .05*hit),
  };
}

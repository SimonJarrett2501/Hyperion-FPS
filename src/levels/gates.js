import { rampHeight } from './layout.js';
import { step, tr } from '../core/math.js';

export const datum = rampHeight(88);
export const gateTop = datum + 4;
export const endStop = 5.81; // second impact in Gate.mp3, from the start of the clip
export const gates = [88.25,124,174,219.5].flatMap(z=>[-1,1].map(sign=>{
  const x = sign * (z < 174 ? 16.62 : 16.8);
  return {x,z,sign,post:x-sign*3.53,half:z===88.25 ? .45 : z===219.5 ? .54 : .31,center:[x,datum+2,z],bounds:[x-3.8,datum,z-.12,x+3.8,gateTop,z+.12]};
}));

// The original passage has a different floor datum and opposite button posts.
export const rampGate = {x:0,z:26.7,base:0,center:[0,2,26.7],bounds:[-3.8,0,26.59,3.8,4,26.81]};
const leaves=[...gates,rampGate];
function pose(g, q) {
  const floor=g.base ?? datum;
  g.lift = 4.04*q;
  // The leaf continues into its pocket. Only the exposed section is solid.
  g.bounds[1] = Math.min(floor+4, floor + g.lift);
  g.matrix = tr(g.x,floor + g.lift,g.z);
}
export function resetGates() {
  for (const gate of leaves) {
    gate.open = gate.moving = false;
    gate.elapsed = 0;
    gate.reversal=null;
    pose(gate,0);
  }
}
resetGates();

const occupied = (g,p)=>Math.abs(p.x-g.x)<4.06 && Math.abs(p.z-g.z)<.39;
export function switchGate(g,player,sound,blocked=false) {
  if (g.moving || (g.open && (blocked || occupied(g,player)))) return false;
  g.elapsed = 0;
  g.moving = true;
  sound('gate',1,g.center);
  return true;
}
export function advanceGates(dt,player,blocked) {
  for (const g of leaves) {
    if (!g.moving) continue;
    g.elapsed = Math.min(endStop,g.elapsed+dt);
    // Unlock, accelerate, brake at the first clunk, then seat the last centimetres.
    const t = g.elapsed;
    const travel = .978*step(.14,5.54,t)+.022*step(5.54,endStop,t);
    if (g.open && (occupied(g,player) || blocked?.(g))) {
      // Reopen if the player walks under the descending leaf.
      g.open=false;
      g.elapsed=0;
      g.reversal=g.lift/4.04;
    }
    const start = g.reversal ?? (g.open ? 1 : 0);
    pose(g,start+((g.open ? 0 : 1)-start)*(t===g.elapsed ? travel : 0));
    if (g.elapsed===endStop) {
      g.open=!g.open;
      g.moving=false;
      g.reversal=null;
    }
  }
}

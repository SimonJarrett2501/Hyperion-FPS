import { diff, dot, mul, norm, rot, tr, trans } from '../core/math.js';
import { gates, rampGate, datum } from './gates.js';
import { inChamber } from './layout.js';

// Local +Z points out of the mounting wall. A shared gate has one button
// on each accessible face, including the two different jambs of Bay 01.
function mount(type, x, y, z, yaw) {
  const matrix = mul(tr(x,y,z),rot(1,yaw));
  return {
    type, matrix, center:trans(matrix,[0,0,.108]),
    front:trans(matrix,[0,0,1],0), right:trans(matrix,[1,0,0],0),
  };
}
const half = Math.PI/2;
export const panel = mount('panel', -12.4375, 1.65, -2.8, half);
export const buttons = [
  mount('inner', -10.31, 1.45, 0, 0),
  mount('outer', -10.31, 1.45, -5.6, Math.PI),
  mount('gate', 4.55, 1.45, 0, 0),
  {...mount('gate', -4.55, 1.45, 26.5, Math.PI), gate:rampGate},
  {...mount('gate', 4.55, 1.45, 26.93, 0), gate:rampGate},
  mount('gate', -4.55, 1.45, -10.7, Math.PI),
  mount('gate', -5, 1.45, 15.69, half),
  mount('gate', -6.46, 1.45, 15.515, Math.PI),
  ...gates.flatMap(g=>[-1,1].map(side=>{
    const x=g.post;
    const z=g.z+side*g.half;
    return {...mount('gate',x,datum+1.45,z,side<0 ? Math.PI : 0),gate:g};
  })),
];
const controls = [panel,...buttons];

export function controlAt(eye, direction, trace) {
  for (const control of controls) {
    const {center, front, right} = control;
    const large = control === panel;
    if (large && !inChamber(eye[0],eye[2])) continue;
    const delta = diff(center,eye);
    const distance = Math.hypot(...delta);
    const depth = -dot(delta,front), facing = -dot(direction,front);
    if (distance > 1.86 || depth <= 0 || facing < .12) continue;
    const t = depth / facing;
    if (Math.abs(t*dot(direction,right)-dot(delta,right)) > (large ? .48 : .19) ||
        Math.abs(t*direction[1]-delta[1]) > (large ? .5 : .23)) continue;
    // A swinging door, vehicle or wall between us and the switch wins.
    const hit = trace(eye,norm(delta));
    if (hit.object?.control === control || hit.t >= distance-.015) return control;
  }
  return null;
}

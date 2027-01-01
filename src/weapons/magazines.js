import { diff, local, mul, norm, step, trans } from '../core/math.js';
import { GRAVITY } from '../physics/kinematics.js';

export const detach = .78;
const down = [0,-1,0];

// Keep the authored sideways toss and tumble. Only the height of the
// magazine at release determines where its free fall starts.
export function discard(body, origin, sample, vertical, ray) {
  const start = sample(detach), rest = sample(3.2);
  const offset = diff(origin,start.translation);
  const matrix = mul(body,local({...start,translation:origin}));
  // Keep the release on the player's side of a nearby door or wall.
  const hand = trans(body,[0,origin[1],0]);
  const reach = diff(matrix.subarray(12,15),hand);
  const wall = ray(hand,norm(reach),Math.hypot(...reach));
  if (wall.point) {
    matrix[12] = wall.point[0] + wall.n[0]*rest.translation[1];
    matrix[14] = wall.point[2] + wall.n[2]*rest.translation[1];
  }
  return {body, matrix, sample, offset, rest, vertical, blocked:!!wall.point, time:detach};
}

export function advanceDrop(drop, dt, ray, sound) {
  if (drop.landed || dt<=0) return;
  const {body,matrix,rest,offset} = drop;
  drop.time += dt;
  const pose = drop.sample(Math.min(drop.time,3.2));
  const weight = 1-step(1.02,1.61,drop.time);
  const next = mul(body,local(pose));
  next[12] += weight*(body[0]*offset[0]+body[8]*offset[2]);
  next[14] += weight*(body[2]*offset[0]+body[10]*offset[2]);
  next[13] = matrix[13] + dt*(drop.vertical - .5*GRAVITY*dt);
  drop.vertical -= GRAVITY*dt;
  const delta = diff(next.subarray(12,15),matrix.subarray(12,15));
  delta[1] = 0;
  const travel = Math.hypot(...delta);
  // The last frame places the sideways magazine one half-thickness above zero.
  const pad = rest.translation[1];
  if (!drop.blocked && travel>1e-6)
    drop.blocked = !!ray(matrix.subarray(12,15),norm(delta),travel+pad).point;
  if (drop.blocked) {
    next[12] = matrix[12];
    next[14] = matrix[14];
  }
  const from = [next[12],matrix[13],next[14]];
  if (next[13] > matrix[13]) {
    const ceiling = ray(from,[0,1,0],next[13]-matrix[13]+pad);
    if (ceiling.point) {
      next[13] = ceiling.point[1]-pad;
      drop.vertical = 0;
    }
  } else {
    const floor = ray(from,down,matrix[13]-next[13]+pad);
    if (floor.point) {
      const settled = mul(body,local(rest));
      settled.set(floor.point,12);
      settled[13] += pad;
      drop.matrix = settled;
      drop.landed = true;
      sound('magazine-drop',1,floor.point);
      return;
    }
  }
  drop.matrix = next;
}

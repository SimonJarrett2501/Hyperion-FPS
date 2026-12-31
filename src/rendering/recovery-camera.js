import { station } from '../levels/layout.js';
import { mul, tr, rot, step, trans, vadd, norm, diff, cross } from '../core/math.js';
import { finish, transit } from '../core/reconstruction.js';
import { clearLens } from '../physics/camera.js';
import { actorTransform, ray } from '../physics/movement.js';

function view(game, aspect, eye, focus, body, fov) {
  const dir = norm(diff(focus, eye));
  const right = norm(cross(dir, [0, 1, 0]));
  eye = clearLens(game.shotRay, focus, eye, right, cross(right, dir), aspect);
  return { eye, dir, right, body, fov };
}

export function recoveryCamera(game, stage, aspect = 16 / 9) {
  const { time, site, rag, startTurn } = game.reconstruction;
  const { x, z } = game.player;
  if (time >= transit) {
    // Dolly along the inside wall, keeping the lens bank clear of the pack.
    const travel = (time - transit) / (finish - transit);
    const eye = [station.x - 1.13 + .21 * travel, 1.43 - .45 * travel, z - 1.68 - .27 * travel];
    return view(game, aspect, eye, [x, .99, z + .55], actorTransform(), 64);
  }

  const t = stage.phase === 'collapse' ? stage.progress : 1;
  // The rig already pitches the skeleton into the fall. Rotate its frame
  // only around the vertical axis, keeping the overhead view steady.
  const yaw = game.yaw + startTurn + (site.turn-startTurn)*step(0,rag.fatal.arm ? .48 : .72,t);
  const drop = step(0,.9,t);
  const floor = game.altitude + (site.y - game.altitude) * step(0,.86,t*t);
  const body = mul(tr(x,floor,z),rot(1,Math.PI-yaw));
  const focus = trans(body,rag.joints.Pelvis.p);
  const above = ray(focus, [0, 1, 0]).t;
  const axis = game.yaw + startTurn;
  const forward = [Math.sin(axis), 0, -Math.cos(axis)];
  const clearance = ray(focus, forward).t;
  const eye = vadd(focus, forward, Math.max(.02, Math.min(clearance - .15, .69 - .49 * drop)));
  eye[1] += Math.min(above - .25, 3.26 - .35 * drop);
  return view(game, aspect, eye, focus, body, 61);
}

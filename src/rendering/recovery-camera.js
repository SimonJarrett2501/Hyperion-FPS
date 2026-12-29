import { station } from '../levels/layout.js';
import { mul, tr, rot, step, vadd, norm, diff, cross } from '../core/math.js';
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
  const { time, site } = game.reconstruction;
  const { x, z } = game.player;
  if (time >= transit) {
    // Dolly along the inside wall, keeping the lens bank clear of the pack.
    const travel = (time - transit) / (finish - transit);
    const eye = [station.x - 1.13 + .21 * travel, 1.43 - .45 * travel, z - 1.68 - .27 * travel];
    return view(game, aspect, eye, [x, .99, z + .55], actorTransform(), 64);
  }

  const t = stage.phase === 'collapse' ? stage.progress : 1;
  const yaw = game.yaw + site.turn * step(0, .7, t);
  const back = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const drop = step(0, .9, t * t);
  const bounce = .045 * Math.sin(Math.PI * step(.88, 1, t));
  const angle = -Math.PI * .5 * drop + bounce;
  const floor = game.altitude + (site.y - game.altitude) * step(0, .86, t * t);
  const foot = vadd([x, floor + .31 * drop + bounce, z], back, -.19 * drop);
  const body = mul(tr(...foot), mul(rot(1, Math.PI - yaw), rot(0, angle)));
  const focus = vadd([x, floor + 1 - .72 * drop, z], back, .83 * drop);
  const above = ray(focus, [0, 1, 0]).t;
  const axis = game.yaw + site.turn;
  const forward = [Math.sin(axis), 0, -Math.cos(axis)];
  const clearance = ray(focus, forward).t;
  const eye = vadd(focus, forward, Math.max(.02, Math.min(clearance - .15, .69 - .49 * drop)));
  eye[1] += Math.min(above - .25, 3.26 - .35 * drop);
  return view(game, aspect, eye, focus, body, 61);
}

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
  const { time, rag, startTurn, impact } = game.reconstruction;
  const { x, z } = game.player;
  if (time >= transit) {
    // Dolly along the inside wall, keeping the lens bank clear of the pack.
    const travel = (time - transit) / (finish - transit);
    const eye = [station.x - 1.13 + .21 * travel, 1.43 - .45 * travel, z - 1.68 - .27 * travel];
    return view(game, aspect, eye, [x, .99, z + .55], actorTransform(), 64);
  }

  const t = stage.phase === 'collapse' ? stage.progress : 1;
  const yaw = game.yaw + startTurn;
  const drop = step(0,.9,t);
  const body = mul(tr(x,game.altitude,z),rot(1,Math.PI-yaw));
  const focus = trans(body,rag.points.pelvis);
  if (impact) {
    // Keep the impact plane in frame as the hips drop. Pick the clearest
    // oblique angle at contact, then follow the body without changing sides.
    const r=game.reconstruction;
    if(!r.angle) {
      let best=-1;
      for(const offset of [1.15,-1.15,2.45,-2.45,0,Math.PI]) {
        const a=yaw+offset;
        const dir=norm([Math.sin(a),.8,-Math.cos(a)]);
        const room=game.shotRay(focus,dir,4.8).t;
        if(room>best) { best=room; r.angle=dir; }
      }
    }
    focus[1]=.48*focus[1]+.52*(r.site.y+.68);
    const eye=vadd(focus,r.angle,4.35-.48*drop);
    eye[1]+=.75*drop;
    return view(game,aspect,eye,focus,body,58);
  }
  const above = ray(focus, [0, 1, 0]).t;
  const forward = [Math.sin(yaw), 0, -Math.cos(yaw)];
  const clearance = ray(focus, forward).t;
  const eye = vadd(focus, forward, Math.max(.02, Math.min(clearance - .15, .69 - .49 * drop)));
  eye[1] += Math.min(above - .25, 3.26 - .35 * drop);
  return view(game, aspect, eye, focus, body, 61);
}

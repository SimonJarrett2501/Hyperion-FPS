import { combatants } from '../combat/roster.js';
import { clamp, diff, norm, rad, step } from '../core/math.js';
import { firstDeltaHit } from '../combat/damage.js';

export const lockRadius = 50; // CSS pixels, independent of WebGL render scale
export const slewSeconds = .20;

export function canTrack(g, visor) {
  return g.hybrid && !g.third && !g.open && visor === 0 && !g.reconstruction &&
    g.footing?.kind !== 'fall' && g.injection == null &&
    !['Carry','Draw','Stow','Reload'].includes(g.mode);
}

// Radial distance from the reticle in the perspective projection. Roll
// rotates screen coordinates around that same centre without changing radius.
export function headDistance(offset, yaw, pitch, focal) {
  const [x,y,z] = offset;
  const right = x*Math.cos(yaw) + z*Math.sin(yaw);
  const forward = x*Math.sin(yaw) - z*Math.cos(yaw);
  const up = y*Math.cos(pitch) - forward*Math.sin(pitch);
  const depth = forward*Math.cos(pitch) + y*Math.sin(pitch);
  return depth <= 0 ? Infinity : focal*Math.hypot(right,up)/depth;
}

// Use the RPK's surface and body tests. A nearer soldier or a raised arm
// can block a head even when some of the heat signature is still visible.
export function clearHead(g, eye, target) {
  if (!target || target.dead) return false;
  const offset = diff(target.points.skull,eye);
  const d = Math.hypot(...offset);
  if (d > 60 || d < .14) return false;
  const dir = norm(offset);
  if (g.shotRay(eye,dir,d).t < d) return false;
  const first = firstDeltaHit(combatants(g),eye,dir,d);
  return first?.target === target && first.hit.zone === 'head';
}

export function trackHead(g, view, height, dt, sound) {
  const { eye, fov, pitchOffset } = view;
  const focal = height / (2*Math.tan(fov*rad/2));
  let lock = g.targetLock;
  if (lock) {
    // Only manual look input can pull the reticle off a moving target.
    // Ignore head motion, recoil and zoom when measuring this displacement.
    const dx = g.yaw-lock.lastYaw, dy = g.pitch-lock.lastPitch;
    lock.pullX += dx;
    lock.pullY += dy;
    const away = (dx || dy) && headDistance(diff(lock.target.points.skull,eye),
      g.yaw,g.pitch+pitchOffset,focal) > lockRadius;
    if (away || !clearHead(g,eye,lock.target)) lock = g.targetLock = null;
  }
  if (!lock) {
    let nearest = lockRadius, target;
    for (const enemy of combatants(g)) {
      if (enemy.dead) continue;
      const distance = headDistance(diff(enemy.points.skull,eye),g.yaw,g.pitch+pitchOffset,focal);
      if (distance <= nearest && clearHead(g,eye,enemy)) {
        target = enemy;
        nearest = distance;
      }
    }
    if (!target) return;
    lock = g.targetLock = { target, time:0, pullX:0, pullY:0 };
    sound('target-locked');
  }
  const [x,y,z] = diff(lock.target.points.skull,eye);
  const yaw = Math.atan2(x,-z);
  const pitch = Math.atan2(y,Math.hypot(x,z)) - pitchOffset;
  // Ease away only the initial angular error. Once acquired, follow the
  // animated skull without a permanent lag behind a running target.
  if (!lock.time) {
    lock.yaw = Math.atan2(Math.sin(g.yaw-yaw),Math.cos(g.yaw-yaw));
    lock.pitch = g.pitch-pitch;
  }
  lock.time += dt;
  const remaining = 1-step(0,slewSeconds,lock.time);
  const settle = Math.exp(-8*dt);
  lock.pullX *= settle;
  lock.pullY *= settle;
  const delta = yaw + lock.yaw*remaining + lock.pullX - g.yaw;
  g.yaw += Math.atan2(Math.sin(delta),Math.cos(delta));
  g.pitch = clamp(pitch + lock.pitch*remaining + lock.pullY,-1.444,1.415);
  lock.lastYaw = g.yaw;
  lock.lastPitch = g.pitch;
}

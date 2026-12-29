import { diff, dot, vadd } from '../core/math.js';
import { balance } from './balance.js';

export function shotSpread(e) {
  const steady = e.mode === 'aim' && e.crouchAim ? e.duck : 0;
  return (balance.spread + (balance.crouchedSpread - balance.spread) * steady) *
    (1 + e.stride * 0.65);
}

export function impact(sound, metal, point) {
  const material = metal ? 'metal' : 'concrete';
  sound('bullet-' + material + '-' + (1 + Math.floor(Math.random() * 3)), 1, point);
}

// Only a miss that actually passes the listener before the first solid can whistle.
export function flyby(sound, eye, origin, direction, limit) {
  const t = dot(diff(eye, origin), direction);
  if (t <= 0 || t >= limit) return;
  const closest = vadd(origin, direction, t);
  const distance = Math.hypot(...diff(closest, eye));
  if (distance < balance.flybyRadius)
    sound('bullet-flyby', 1 - (distance / balance.flybyRadius) ** 2, closest);
}

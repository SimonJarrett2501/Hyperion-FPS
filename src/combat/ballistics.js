import { diff, dot, vadd } from '../core/math.js';
import { GRAVITY } from '../physics/kinematics.js';
import { stamp } from '../physics/decals.js';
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
  if (t <= 0 || t > limit) return false;
  const closest = vadd(origin, direction, t);
  const distance = Math.hypot(...diff(closest, eye));
  if (distance >= balance.flybyRadius) return false;
  sound('bullet-flyby', 1 - (distance / balance.flybyRadius) ** 2, closest);
  return true;
}

// A round owns its launch state. Subsequent recoil, aiming and movement of
// the shooter cannot steer it. Delay is the trigger offset within this tick.
export function launch(g, muzzle, direction, shooter=null, delay=0) {
  const speed=shooter ? balance.muzzleSpeed.ak : balance.muzzleSpeed.rpk;
  const round={shooter, p:Array.from(muzzle), v:Array.from(direction,x=>x*speed),
    distance:0, delay, whistled:false};
  g.bullets.push(round);
  g.tracers?.push(round);
  return round;
}

function strikeSurface(g, sound, wall, enemy) {
  stamp(g.marks,wall);
  impact(sound,wall.metal,wall.point);
  const jitter=()=>Math.random()*2-1;
  for(let i=0;i<(enemy?4:7);i++) {
    const v=enemy ? [jitter(),Math.random(),jitter()] : [jitter()*1.2,jitter()*1.2,jitter()*1.2];
    g.sparks.push({p:wall.point,v:vadd(v,wall.n,enemy?1.5:1.58),
      life:.09+Math.random()*(enemy ? .09 : .16)});
  }
}

// Integrate metres and seconds analytically. The swept chord at 120 Hz
// differs from the parabola by at most 0.033 mm, even on a slow frame.
export function advanceRounds(g,dt,io,contact) {
  if(!g.bullets.length || dt<=0) return;
  const ray=g.shotRay ?? io.ray;
  g.bullets=g.bullets.filter(round=>{
    let remaining=dt-round.delay;
    round.delay=Math.max(0,-remaining);
    while(remaining>1e-9) {
      const h=Math.min(remaining,1/120);
      remaining-=h;
      const {p,v}=round;
      const displacement=[v[0]*h,(v[1]-.5*GRAVITY*h)*h,v[2]*h];
      const length=Math.hypot(...displacement);
      const dir=displacement.map(x=>x/length);
      // Include the endpoint: the surface tracer ignores its first 0.1 mm
      // to avoid hitting the same face twice at the next segment boundary.
      const wall=ray(p,dir,length+.00011);
      const blocked=wall.point && wall.t<=length+.0001;
      const limit=blocked ? wall.t : length;
      // Capsule tests use a strict upper bound. Include the endpoint on
      // clear segments while keeping solid cover first in a tie.
      const body=contact(round,dir,blocked ? limit : length+1e-7);
      const travel=body ? body.t : limit;
      round.distance+=travel;
      round.p=body?.point ?? (blocked ? wall.point : vadd(p,displacement));
      v[1]-=GRAVITY*h*travel/length;
      if(body) return false;
      if(blocked) {
        strikeSurface(g,io.sound,wall,round.shooter);
        return false;
      }
      // Beyond the entire playable map (Z = -92 .. 469), retire sky misses.
      if(round.distance>1000) return false;
    }
    return true;
  });
}

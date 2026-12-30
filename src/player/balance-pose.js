import { axis, iq, qmul, invQ, mixv, mixq, rad, clamp, step } from '../core/math.js';
import { footingPose } from './footing.js';

// The suit's legs point down along each bone's local Y. Rotate the thigh
// and shin in pelvis space, then undo shin rotation at the planted boot.
function leg(bone, idle, side, hip, reach, lift, weight) {
  const name = k => k + '.' + side;
  const thigh = name('Thigh'), shin = name('Shin'), foot = name('Foot');
  const a = idle(thigh).rotation, b = idle(shin).rotation;
  const thighLength = Math.hypot(...idle(shin).translation);
  const shinLength = Math.hypot(...idle(foot).translation);
  const dy = hip - .12 - lift;
  const length = Math.min(.99*(thighLength+shinLength),Math.hypot(dy,reach));
  const centre = Math.atan2(reach,dy) / rad;
  const bend = Math.acos(clamp(length/(thighLength+shinLength),0,1))/rad;
  // Account for the slight bend already present in the standing clip.
  const pitch = ([x,y,z,w]) => Math.atan2(2*(y*z+x*w), 2*(x*x+z*z)-1) / rad;
  const knee = qmul(a,b);
  const upper = qmul(axis(0,pitch(a)-centre-bend),a);
  const lower = qmul(axis(0,pitch(knee)-centre+bend),knee);
  const ankle = qmul(invQ(lower),qmul(knee,idle(foot).rotation));
  for (const [joint,target] of [[thigh,upper],[shin,qmul(invQ(upper),lower)],[foot,ankle]]) {
    const n = bone(joint);
    n.rotation = mixq(n.rotation || iq,target,weight);
  }
}

export function balancePose(model,nodes,f,carry,rest) {
  const p = footingPose(f);
  const bone = name => nodes[model.ix[name]];
  const turn = (name,i,deg) => {
    const n = bone(name);
    n.rotation = qmul(axis(i,deg),n.rotation || iq);
  };
  const hips = bone('Pelvis');
  const idle = name => rest[model.ix[name]];
  if (f.kind === 'stumble') {
    const {dip,catchStep,side} = p;
    const rock = dip - .4*catchStep;
    hips.translation = hips.translation.slice();
    hips.translation[1] -= p.drop;
    hips.translation[2] -= (f.wall ? .21 : .08)*dip;
    turn('Spine',0,(f.wall ? -13 : 21)*rock);
    turn('Spine',2,8*side*rock);
    turn('Head',0,9*dip-6*catchStep);
    for (const s of ['L','R']) {
      const lead = (s === 'L' ? 1 : -1) === side;
      const plant = Math.min(1,dip + .7*catchStep);
      const forward = (lead ? .18 : -.13)*catchStep + (f.wall ? .14 : .06)*dip;
      leg(bone,idle,s,hips.translation[1],forward,lead ? .09*dip : 0,plant);
      if (carry) turn('UpperArm.'+s,2,(lead ? 42 : -34)*rock);
    }
    return;
  }

  const {weight,sink,recline,tuck,push,hit,brace,side} = p;
  const hip = 1.025 - .71*sink - .025*hit - .09*brace;
  const back = (.84*sink - .47*tuck + .11*brace) + (f.wall ? .26*weight : 0);
  hips.translation = mixv(hips.translation, [side*.055*tuck,hip,-back], weight);
  hips.rotation = mixq(hips.rotation || iq,iq,weight);
  for (const s of ['L','R']) {
    const lead = (s === 'L' ? 1 : -1) === side;
    const reach = back - (f.wall ? .26*weight : 0) + (lead ? -.12*tuck : .055*tuck);
    leg(bone,idle,s,hip,reach,lead ? 0 : .075*hit,weight);
    if (carry) {
      // Splay the elbows on impact and bring the palms behind the hips
      // during the seated push, then reach forward for balance.
      const clav = bone('Clavicle.'+s).rotation;
      const arm = bone('UpperArm.'+s);
      const swing = qmul(axis(2,(s==='L'?1:-1)*(30*brace+19*recline+12*tuck)),
        axis(0,22*tuck-45*push-29*brace));
      arm.rotation = qmul(invQ(clav),qmul(swing,qmul(clav,arm.rotation)));
    }
  }
  // The pack mount pivots the long barrel out of the way as the
  // soldier sits up. Keep the muzzle clear of the floor.
  if (carry) {
    const seated = step(1,2.1,f.time)*(1-step(3.15,4.54,f.time));
    turn('RPK-29',2,-weight*(70 - 6*seated));
  }
  turn('Spine',1,side*(12*tuck-7*brace) + (f.wall && !carry ? -64*weight : 0));
  turn('Spine',2,p.roll/rad*.63);
  turn('Spine',0,-88*recline+27*push+14*brace+6*hit);
  turn('Head',0,22*recline+8*tuck-10*push);
  turn('Head',1,-14*side*tuck);
}

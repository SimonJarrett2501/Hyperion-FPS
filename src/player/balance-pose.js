import { cross, dot, diff, norm, vadd, trans, mul, local, axis, iq, qmul, invQ, mixv, mixq, rad, clamp, step } from '../core/math.js';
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

// Solve a bracing arm from shoulder to wrist in the player's local frame.
// The elbow pole stays outside the vest as the chest leaves the floor.
function braceArm(bone, chest, side, target, weight) {
  const s = side === 'L' ? 1 : -1;
  const clav = bone('Clavicle.'+side), upper = bone('UpperArm.'+side);
  const fore = bone('Forearm.'+side), hand = bone('Hand.'+side);
  const shoulder = trans(mul(local(chest),local(clav)),upper.translation);
  const delta = diff(target,shoulder), dir = norm(delta);
  const a = Math.hypot(...fore.translation), b = Math.hypot(...hand.translation);
  const d = clamp(Math.hypot(...delta),.1,a+b-.001);
  const along = (a*a-b*b+d*d)/(2*d);
  const pole = [s,-.25,-.8];
  const bend = norm(vadd(pole,dir,-dot(pole,dir)));
  const elbow = vadd(dir.map(v=>v*along),bend,Math.sqrt(Math.max(0,a*a-along*along)));
  let parent = qmul(chest.rotation,clav.rotation);
  for (const [part,aim] of [[upper,elbow],[fore,diff(dir.map(v=>v*d),elbow)]]) {
    const initial = part.rotation || iq;
    const world = qmul(parent,initial);
    const u = trans(local({rotation:world}),[0,1,0],0), v = norm(aim);
    const goal = qmul(norm([...cross(u,v),1+dot(u,v)]),world);
    part.rotation = mixq(initial,qmul(invQ(parent),goal),weight);
    parent = goal;
  }
}

function rifleWrist(bone) {
  return trans(mul(mul(local(bone('Clavicle.R')),local(bone('UpperArm.R'))),
    local(bone('Forearm.R'))),bone('Hand.R').translation);
}

function faceDown(bone,idle,p,carry,fatal) {
  const {weight,tip,hit,hip,tilt,flat,press,kneel,plant,stand,side} = p;
  const hips = bone('Pelvis');
  const advance = .9*tip - .52*kneel - .38*stand;
  hips.translation = mixv(hips.translation,[side*.062*(kneel-stand),hip,advance],weight);
  hips.rotation = mixq(hips.rotation || iq,iq,weight);
  const spine = bone('Spine'), chest = bone('Chest'), head = bone('Head');
  spine.rotation = mixq(spine.rotation,qmul(axis(0,tilt),axis(2,side*4*(kneel-stand))),weight);
  chest.rotation = mixq(chest.rotation,iq,weight);
  head.rotation = qmul(axis(0,-21*flat-14*(press-stand)),qmul(axis(1,side*24*flat),head.rotation));
  const torso = {
    rotation:qmul(hips.rotation,qmul(spine.rotation,chest.rotation)),
    translation:trans(mul(local(hips),local(spine)),chest.translation),
  };
  const brace = step(.04,.52,tip)*(1-step(.05,.94,stand));
  const wrist = () => rifleWrist(bone);
  const start = !carry && wrist();
  for (const s of ['L','R']) {
    const lead = s === 'L';
    const toe = lead ? tip-plant : tip-stand;
    const lift = .11*toe + (lead ? .10*Math.sin(Math.PI*plant) : 0);
    // Slide the boot back when the unconstrained knee would sink into the floor.
    const thigh = Math.hypot(...idle('Shin.'+s).translation);
    const shin = Math.hypot(...idle('Foot.'+s).translation);
    const onKnee = Math.sqrt(Math.max(0,thigh*thigh-(hip-.11)**2)) +
      Math.sqrt(shin*shin-(lift+.01)**2);
    const slide = step(.63,.54,hip) * (lead ? 1-plant : 1);
    const trail = .93*tip - .45*kneel - .48*stand;
    const reach = -trail - slide*Math.max(0,onKnee-trail) + (lead ? .82*(plant-stand) : 0);
    leg(bone,idle,s,hip,reach,lift,weight);
    const foot = bone('Foot.'+s);
    foot.rotation = qmul(axis(0,76*toe),foot.rotation);
    const gripping = !carry && !lead;
    const target = [(lead ? .39 : -.39),.105 + .05*hit,advance+.63-.25*press-.19*kneel];
    if (gripping) target[1] += .4*kneel;
    braceArm(bone,torso,s,target,brace);
  }
  if (!carry) {
    // Keep the rifle along the right arm, parallel to the floor on impact.
    const gun = bone('RPK-29'), pack = bone('Pack');
    const parent = qmul(torso.rotation,pack.rotation);
    // Follow the actual wrist even while the arm is only partly extended.
    const toPack = local({rotation:invQ(pack.rotation)});
    const grip = diff(gun.translation,trans(toPack,diff(start,pack.translation),0));
    const flatGrip = trans(local({rotation:invQ(parent)}),[-.045,.035,.03],0);
    gun.translation = vadd(trans(toPack,diff(wrist(),pack.translation),0),mixv(grip,flatGrip,brace));
    const flat = fatal ? qmul(axis(1,-39),axis(2,76)) : axis(2,76);
    gun.rotation = mixq(gun.rotation,qmul(invQ(parent),flat),brace);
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

  if (f.front) return faceDown(bone,idle,p,carry,f.fatal);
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
  turn('Spine',1,side*(12*tuck-7*brace) + (f.wall && !carry ? -64*weight : 0));
  const roll = p.roll/rad*.63;
  turn('Spine',2,roll);
  turn('Spine',0,-88*recline+27*push+14*brace+6*hit);
  // Roll onto the free side of the pack as the knees come underneath.
  if (carry) {
    const rollOff = step(1.12,2.32,f.time) * (1-step(2.56,3.98,f.time));
    turn('Spine',2,(-36-roll)*rollOff);
  }
  turn('Head',0,22*recline+8*tuck-10*push);
  turn('Head',1,-14*side*tuck);
}

// On the way into and out of the seated pose, brace on the boots so
// the rigidly mounted barrel clears the floor without rotating on Pack.
export function supportPack(model, nodes, center, rest) {
  const bone = name => nodes[model.ix[name]];
  const idle = name => rest[model.ix[name]];
  const lift = .035 - center('Muzzle')[1];
  if (lift <= 0) return false;
  const pelvis = bone('Pelvis');
  pelvis.translation = vadd(pelvis.translation, [0,1,0], lift);
  for (const side of ['L','R']) {
    const foot = center('Foot.' + side);
    const reach = foot[2] - pelvis.translation[2];
    leg(bone, idle, side, pelvis.translation[1], reach, foot[1] - .12, step(0,.04,lift));
  }
  return true;
}

// Convert simulated segments to rotations of the existing skeleton. Preserve
// bone lengths and axial twist, including the boot and hand orientations.
export function ragdollPose(model,nodes,center,r,carry) {
  const bone = name => nodes[model.ix[name]];
  const weight = r.fatal ? 1 : 1-step(.48,.84,r.elapsed);
  const pos = name => r.joints[name].p;
  function swing(a,b) {
    const u = norm(diff(center(b),center(a))), v = norm(diff(pos(b),pos(a)));
    const w = 1+dot(u,v);
    return mixq(iq,w<1e-6 ? axis(0,180) : norm([...cross(u,v),w]),weight);
  }
  const hips = bone('Pelvis'), spine = bone('Spine');
  const torso = swing('Pelvis','Neck');
  const hipQ = hips.rotation || iq;
  const chestQ = qmul(qmul(hipQ,spine.rotation),bone('Chest').rotation);
  hips.translation = mixv(hips.translation,pos('Pelvis'),weight);
  spine.rotation = qmul(invQ(hipQ),qmul(torso,qmul(hipQ,spine.rotation)));
  const neckQ = qmul(chestQ,bone('Neck').rotation);
  bone('Neck').rotation = qmul(invQ(qmul(torso,chestQ)),qmul(swing('Neck','Head'),neckQ));

  function bend(a,b,c,parent,shift) {
    const upper = qmul(parent,bone(a).rotation), lower = qmul(upper,bone(b).rotation);
    const u = qmul(swing(a,b),upper), l = qmul(swing(b,c),lower);
    bone(a).rotation = qmul(invQ(qmul(shift,parent)),u);
    bone(b).rotation = qmul(invQ(u),l);
    bone(c).rotation = qmul(invQ(l),qmul(lower,bone(c).rotation));
  }
  // A loose rifle settles on the chest when the hands drop to either side.
  const start = !carry && (!r.fatal || r.front) && rifleWrist(bone);
  for (const s of ['.L','.R']) {
    bend('Thigh'+s,'Shin'+s,'Foot'+s,hipQ,iq);
    bend('UpperArm'+s,'Forearm'+s,'Hand'+s,qmul(chestQ,bone('Clavicle'+s).rotation),torso);
  }
  if (start) {
    const gun = bone('RPK-29'), pack = bone('Pack');
    const offset = trans(local({rotation:invQ(pack.rotation)}),diff(rifleWrist(bone),start),0);
    gun.translation = vadd(gun.translation,offset);
  }
}

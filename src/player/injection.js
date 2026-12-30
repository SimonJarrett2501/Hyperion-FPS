import { axis, cross, diff, dot, invQ, iq, local, mixq, mul, norm, qmul, step, tr, trans, vadd } from '../core/math.js';

// Time in seconds. The reverse motion stows the empty injector in the feed bay.
export const contactTime = 1.68;
export const injectionLength = 3.94;
export const stroke = t => Math.min(t, injectionLength - t);
export const glance = t => step(.45,1.42,stroke(t));
const grip = [-.055,.082,0];
// Centre and normal of the original red valve's outer face in Spine space.
const port = [.181715,.040499,.082122];
const rotate = (q,p) => trans(local({rotation:q}),p,0);
const align = (a,b) => norm([...cross(a,b),1+dot(a,b)]);
const outward = align([0,0,1], norm([.894,-.027,.446]));
const palm = qmul(outward,axis(2,96));
const tipDistance = .147;

export function injectorMatrices(av,ix,t) {
  const valve=trans(av.world[ix.Spine],port);
  if (stroke(t)<.62) return {valve};
  const syringe=mul(av.world[ix['Hand.L']],tr(grip[0],grip[1],-tipDistance));
  const plunger=mul(syringe,tr(0,0,.224-.033*step(contactTime,2.18,t)));
  return {valve,syringe,plunger};
}

// Keep the reload shoulder, fingers and hatch through the pickup. Then solve
// the arm in the torso frame so the tip stays seated during crouch and stride.
export function injectPose(model,nodes,t,clipPose,blend) {
  const u=stroke(t), at=name=>nodes[model.ix[name]];
  const pickup=clipPose(model,'RPK_Reload',.91+Math.min(1.22,u));
  const reach=step(0,.48,u);
  for(const [name,i] of Object.entries(model.ix)) {
    if (name.endsWith('.L') && (/^(Clavicle|UpperArm|Pauldron|Forearm|Hand|Tip_|Thumb|Index|Middle|Ring|Little|Hatch)/).test(name))
      blend(nodes[i],pickup[i],reach);
  }
  const seat=step(1.02,1.49,u);
  if (!seat) return;
  const chest=at('Chest'), clavicle=at('Clavicle.L');
  const upper=at('UpperArm.L'), forearm=at('Forearm.L'), hand=at('Hand.L');
  const shoulder=trans(mul(local(chest),local(clavicle)),upper.translation);
  const wrist=diff(vadd(port,rotate(outward,[0,0,1]),
    tipDistance+.09*(1-step(1.52,contactTime,u))),rotate(palm,grip));
  const axisToHand=norm(diff(wrist,shoulder)), d=Math.hypot(...diff(wrist,shoulder));
  const a=Math.hypot(...forearm.translation), b=Math.hypot(...hand.translation);
  const along=(a*a-b*b+d*d)/(2*d);
  const pole=[1,-.4,-.64];
  const bend=norm(vadd(pole,axisToHand,-dot(pole,axisToHand)));
  const elbow=vadd(vadd(shoulder,axisToHand,along),bend,Math.sqrt(Math.max(0,a*a-along*along)));
  let parent=qmul(chest.rotation || iq,clavicle.rotation || iq);
  for (const [bone,segment,target] of [[upper,forearm,diff(elbow,shoulder)],[forearm,hand,diff(wrist,elbow)]]) {
    const rotation=bone.rotation || iq;
    const current=qmul(parent,rotation);
    const world=qmul(align(norm(rotate(current,segment.translation)),norm(target)),current);
    bone.rotation=mixq(rotation,qmul(invQ(parent),world),seat);
    parent=world;
  }
  hand.rotation=mixq(hand.rotation || iq,qmul(invQ(parent),palm),seat);
}

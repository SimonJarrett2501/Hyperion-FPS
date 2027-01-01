// Solve on the animated soldier skeleton before skinning. Work in soldier
// coordinates so both the rim and the two grips follow the sprung cab.
import { clamp,cross,diff,dot,iq,local,mixq,mixv,mul,norm,rot,step,tr,trans,vadd } from '../core/math.js';
import { around,doorFrame,steeringFrame } from './drive.js';

function align(a,b,weight) {
  const u=norm(a), v=norm(b);
  const q=norm([...cross(u,v),1+dot(u,v)]);
  return local({rotation:mixq(iq,q,weight)});
}
export function driverPose(t,model,world) {
  const r=t.ride,u=r.time,s=r.side;
  const at=k=>Array.from(world[model.ix[k]].slice(12,15));
  const rel=p=>{
    const m=r.local, d=diff(p,[m[12],m[13],m[14]]);
    return [0,4,8].map(i=>m[i]*d[0]+m[i+1]*d[1]+m[i+2]*d[2]);
  };
  function apply(id,m) {
    world[id]=mul(m,world[id]);
    for(const c of model.g.nodes[id].children||[])apply(c,m);
  }
  function turn(k,m) { apply(model.ix[k],around(at(k),m)); }
  function limb(a,b,c,target,pole,weight,foot=false) {
    if(weight<=0)return;
    const p=at(a), q=at(b), e=at(c);
    const upper=Math.hypot(...diff(q,p)), lower=Math.hypot(...diff(e,q));
    const dir=norm(diff(target,p));
    const length=clamp(Math.hypot(...diff(target,p)),Math.abs(upper-lower)+.001,upper+lower-.001);
    const along=(upper*upper-lower*lower+length*length)/(2*length);
    const bend=norm(vadd(pole,dir,-dot(pole,dir)));
    const mid=vadd(vadd(p,dir,along),bend,Math.sqrt(Math.max(0,upper*upper-along*along)));
    const old=world[model.ix[c]];
    turn(a,align(diff(q,p),diff(mid,p),weight));
    turn(b,align(diff(at(c),at(b)),diff(target,at(b)),weight));
    if(foot) {
      const footMatrix=world[model.ix[c]];
      footMatrix.set(old.slice(0,12));
      for(const id of model.g.nodes[model.ix[c]].children||[]) {
        const node=model.g.nodes[id];
        world[id]=mul(footMatrix,local(node));
      }
    }
  }
  const lean=r.dip+.08*r.fitted;
  turn('Spine',rot(0,lean));
  turn('Neck',mul(rot(1,-r.look*.84),rot(0,-lean*.7-r.pitch*.75)));
  if(u<.72)return;
  // Pull the carried rifle toward the aisle, preserving its attachment to Pack.
  apply(model.ix['RPK-29'],tr(-.14*r.fitted,0,0));
  for(const leg of [-1,1]) {
    const suffix=leg<0?'.L':'.R';
    const stepTime=leg===s?1.55:1.15;
    const foot=step(stepTime,stepTime+.65,u);
    const tuck=step(stepTime+.65,2.96,u);
    const boot=rel([.89+.23*leg,.81,1.31*s]);
    const floor=rel([1.29,1.012,.47*s-.94*r.cross+.19*leg]);
    const target=mixv(boot,floor,tuck);
    target[1]+=.4*Math.sin(Math.PI*tuck)+.105*Math.sin(Math.PI*foot);
    limb('Thigh'+suffix,'Shin'+suffix,'Foot'+suffix,target,[-leg*.27,.22,1],foot,true);

    const a='UpperArm'+suffix,b='Forearm'+suffix,c='Hand'+suffix;
    const pull=leg===s ? step(.72,1.05,u)*(1-step(1.55,1.83,u))+
      step(2.55,2.87,u)*(1-step(3.29,3.57,u)) : 0;
    const grab=step(1.25,1.86,u)*(1-step(2.48,2.96,u));
    const handle=trans(doorFrame(t,s),[.74,1.75,s*(u<2?1.15:1.02)]);
    const brace=[leg===s ? .53:1.47,1.98,s*.92];
    const rim=trans(steeringFrame(t),[0,.042,leg*.213]);
    const load=Math.max(pull,grab,step(2.62,3.06,u));
    const reach=mixv(rel([1.15,1.67,r.local[14]+leg*.21]),rel(brace),grab);
    const grip=mixv(mixv(reach,rel(handle),pull),rel(rim),r.grip);
    const wrist=vadd(grip,norm(diff(at(a),grip)),.071);
    limb(a,b,c,wrist,[-leg*.87,-1,-.25],load);
    if(load)turn(c,align(diff(at('Grip'+suffix),at(c)),diff(grip,at(c)),load));
  }
}

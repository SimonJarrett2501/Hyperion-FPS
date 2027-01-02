// Solve on the animated soldier skeleton before skinning. Work in soldier
// coordinates so both the rim and the two grips follow the sprung cab.
import { clamp,cross,diff,dot,iq,local,mixq,mixv,mul,norm,rot,step,tr,trans,vadd } from '../core/math.js';
import { around,doorFrame,steeringFrame } from './drive.js';

function align(a,b,weight) {
  const u=norm(a), v=norm(b);
  const q=norm([...cross(u,v),1+dot(u,v)]);
  return local({rotation:mixq(iq,q,weight)});
}

// Ankle tracks in metres, measured outwards from the centre of the truck.
// Both boots withdraw past the 1.355 m lip before rising through its height.
// The inside leg goes over first, the other still supports the body.
const inside=[
  [1.22,.24,.125,2.04],[1.49,.812,.748,1.748],[1.65,.927,.682,1.536],
  [1.91,.927,.682,1.536],[2.12,1.052,1.197,1.652],[2.29,1.127,1.708,1.6],
  [2.61,1.055,1.672,.754],[2.724,1.158,1.376,.65],[2.864,1.16,1.08,.58],[3.32,1.256,1.024,.301]
];
const outside=[
  [1.44,.668,.125,1.991],[1.789,1.147,1.013,1.675],[1.941,1.204,.956,1.452],
  [2.505,1.204,.956,1.452],[2.747,1.207,1.222,1.614],[2.93,1.107,1.71,1.531],
  [3.161,1.098,1.686,.761],[3.369,1.261,1.029,.639]
];
function ankle(track,u) {
  for(let i=1;i<track.length;i++) {
    const a=track[i-1], b=track[i];
    if(u<=b[0])return mixv(a.slice(1),b.slice(1),step(a[0],b[0],u));
  }
  return track.at(-1).slice(1);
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

  // Solve all the way to the grip so a distant handle cannot flip a wrist.
  // Clamp the target before solving either bone. A forward knee and a low,
  // outboard elbow keep the bend on the same side throughout the turn.
  function limb(a,b,c,target,side,weight,foot=false) {
    if(weight<=0)return;
    const p=at(a), q=at(b), e=at(c);
    const upper=Math.hypot(...diff(q,p)), lower=Math.hypot(...diff(e,q));
    const dir=norm(diff(target,p));
    const minReach=Math.sqrt(upper**2+lower**2+2*upper*lower*Math.cos(foot?2.31:2.42));
    const length=clamp(Math.hypot(...diff(target,p)),minReach,upper+lower-.003);
    const along=(upper*upper-lower*lower+length*length)/(2*length);
    const pole=foot ? [0,Math.max(0,dir[2]),1] : [-side*.61,-.92,-.64];
    if(foot) {
      // Steer the knee towards the front of the truck, outside the wing.
      const swivel=step(1.453,1.736,u)*(1-step(1.966,2.2,u));
      pole[0]-=s*.86*swivel;
      pole[2]-=.29*swivel;
    }
    if(foot && side!==s) {
      // The first knee passes the dash laterally before extending forward.
      pole[0]+=s*.96*step(2.35,2.623,u)*(1-step(2.85,3.162,u));
    }
    const bend=norm(vadd(pole,dir,-dot(pole,dir)));
    const mid=vadd(vadd(p,dir,along),bend,Math.sqrt(Math.max(0,upper*upper-along*along)));
    const end=vadd(p,dir,length);
    const old=world[model.ix[c]];
    turn(a,align(diff(q,p),diff(mid,p),weight));
    turn(b,align(diff(at(c),at(b)),diff(end,mid),weight));
    if(foot) {
      const boot=world[model.ix[c]];
      boot.set(old.subarray(0,12));
      for(const id of model.g.nodes[model.ix[c]].children||[])world[id]=mul(boot,local(model.g.nodes[id]));
    }
  }

  turn('Spine',mul(rot(2,r.roll),rot(0,r.dip)));
  turn('Neck',mul(rot(2,-r.roll*.59),mul(rot(1,-r.look*.84),rot(0,-r.dip*.68-r.pitch*.75))));
  if(u<.79)return;
  // Fold the flexible antenna along the top of the pack below the roof.
  turn('Aerial',rot(2,-1.56*step(1.38,2.03,u)));
  // Lift the slung weapon across the back to clear the high sill, then
  // lower it into the centre aisle after crossing the passenger seat.
  const tuck=step(1.313,1.925,u)*(1-step(r.duration-.7,r.duration-.105,u));
  const fitted=step(r.duration-.78,r.duration-.16,u);
  const gun=at('RPK-29');
  // Lead with the short stock, keeping the barrel outboard while the
  // shoulders turn. Compensate for the spine before rotating the sling.
  const settle=step(3.21,3.69,u);
  const target=rel([.737-.399*settle+.085*(1-step(1.772,2.02,u)),r.local[13]+1.337,clamp(r.local[14]*s-.544,-.437,1.34)*s]);
  const shift=vadd(diff(target,gun).map(v=>v*tuck),[-.14*fitted,0,0]);
  const level=mul(rot(0,-r.dip*tuck),rot(2,-r.roll*tuck));
  const swing=mul(rot(1,r.turn*tuck),rot(2,-s*1.56*tuck));
  apply(model.ix['RPK-29'],mul(tr(...shift),around(gun,mul(swing,level))));
  for(const leg of [-1,1]) {
    const suffix=leg<0?'.L':'.R', outer=leg===s;
    const track=outer?outside:inside;
    const boot=ankle(track,u);
    boot[2]*=s;
    if(s>0) {
      // Step around the lever one boot at a time while changing seats.
      const across=step(outer?4.177:3.695,outer?5.198:4.838,u);
      boot[0]+=.068*Math.sin(Math.PI*across);
      boot[1]+=.072*Math.sin(Math.PI*across);
      boot[2]-=.94*across;
    }
    limb('Thigh'+suffix,'Shin'+suffix,'Foot'+suffix,rel(boot),leg,step(track[0][0]-.16,track[0][0]+.06,u),true);

    const pull=outer?step(.79,.928,u)*(1-step(1.22,1.552,u)):0;
    const brace=step(1.208,1.695,u)*(1-step(2.081,2.681,u));
    const close=outer?step(2.86,3.247,u)*(1-step(3.66,3.925,u)):0;
    const reach=[1.066,1.758,r.local[14]+leg*.238];
    const rail=outer?[1.411,2.037,1.187*s]:[.481,1.966,1.194*s];
    const handle=trans(doorFrame(t,s),u<2?[.738,1.746,1.15*s]:[1.026,1.81,.895*s]);
    const rim=trans(steeringFrame(t),[0,.042,leg*.213]);
    const grip=mixv(mixv(mixv(reach,rail,brace),handle,pull+close),rim,r.grip);
    grip[1]+=.24*Math.sin(Math.PI*pull)*(1-step(.94,1.12,u));
    const load=Math.max(pull,brace,step(1.813,2.34,u));
    limb('UpperArm'+suffix,'Forearm'+suffix,'Grip'+suffix,rel(grip),leg,load);
  }
}

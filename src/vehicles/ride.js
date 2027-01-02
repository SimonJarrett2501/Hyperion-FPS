import { clamp, diff, mul, rot, step, tr, trans } from '../core/math.js';
import { resetZoom } from '../player/optics.js';
import { speak } from '../player/dialogue.js';
import { drive, localXZ, setMotor, updateFrames } from './drive.js';
import { obstacle, doorClear } from './road.js';

const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function doorSide(g) {
  const t=g.truck;
  if(!t || t.ride || g.airborne || g.footing || g.injection!=null || Math.abs(t.speed)>.1 ||
     Math.abs(g.altitude-t.base[13])>.25) return 0;
  const [x,z]=localXZ(t,g.player.x,g.player.z);
  if(Math.abs(x-.95)>1.4 || Math.abs(z)>2.98 || Math.abs(z)<1.44) return 0;
  const side=Math.sign(z);
  const delta=diff(trans(t.base,[.95,1.6,1.15*side]),[g.player.x,1.6,g.player.z]);
  if((delta[0]*Math.sin(g.yaw)-delta[2]*Math.cos(g.yaw))<.32*Math.hypot(delta[0],delta[2])) return 0;
  return side;
}
export function board(g,side) {
  const t=g.truck;
  if(!doorClear(t,side))return 'Дверь заблокирована';
  if(g.mode==='Reload' || g.mode==='Draw' || g.cmd)return 'Руки заняты';
  const [x,z]=localXZ(t,g.player.x,g.player.z);
  t.ride={phase:'enter',side,time:0,duration:side<0?4:5.5,x,z,face:wrap(g.yaw-t.yaw),
    stow:g.mode!=='Carry',look:0,third:g.third,body:null};
  g.request=g.down=g.rightOn=g.aimOn=g.aimLock=g.ducked=g.moving=false;
  g.player.vx=g.player.vz=0;
  g.lastBody=g.targetLock=g.repairTime=null;
  g.kick=g.flashTimer=g.impact=g.recovery=g.remain=g.orbit=0;
  g.cmd='';
  g.locomotion='stand';
  resetZoom(g);
  g.mode=t.ride.stow?'Stow':'Carry';
  g.clock=0;
  g.third=true;
  poseRide(g);
}
export function operate(g,k,sound) {
  const t=g.truck, r=t.ride;
  if(r.phase!=='drive') return;
  if(k==='KeyI')setMotor(t,sound);
  if(k==='KeyK')t.high=!t.high;
  if(k==='KeyL')t.low=!t.low;
  if(k!=='KeyE')return;
  if(Math.abs(t.speed)>.12)return 'Сначала остановись';
  const side=doorClear(t,-1)?-1:doorClear(t,1)?1:0;
  if(!side)return 'Дверь заблокирована';
  t.speed=0;
  const duration=side<0?4:5.5;
  Object.assign(r,{phase:'exit',duration,time:duration,third:g.third,side,stow:false,
    look:0,x:.65,z:2.33*side,face:-side*Math.PI/2});
  g.orbit=0; g.third=true;
}
export function leaveTruck(g) {
  const t=g.truck;
  if(!t?.ride)return;
  t.doors[1]=t.doors[-1]=0;
  t.ride=null;
  t.speed=t.load=0;
  updateFrames(t);
}
// A common path runs backwards for egress. The passenger closes the door
// while still in reach, then crosses the transmission tunnel to the left.
function poseRide(g) {
  const t=g.truck,r=t.ride,s=r.side,u=r.time;
  const approach=step(0,.84,u), clear=step(.85,1.34,u);
  const climb=step(1.27,1.98,u), rise=step(1.56,2.22,u);
  const pivot=step(1.47,2.12,u), slide=step(2.27,3.31,u);
  const sit=step(2.87,3.39,u);
  const duck=step(2.25,2.565,u)*(1-step(2.925,3.28,u));
  const cross=s>0?step(3.62,5.24,u):0;
  const arch=Math.sin(Math.PI*cross);
  // Turn alongside the open door before traversing the wing. The hips
  // remain outboard while the first boot clears the lip, then slide across.
  const x=r.x*(1-approach)+.57*approach-.288*clear+.57*climb-.137*sit+.028*arch;
  const w=r.z*(1-approach)+s*(1.798*approach+.204*clear-.361*climb-1.171*slide)-.94*cross;
  const h=-.058*Math.sin(Math.PI*clear)+.644*rise-.194*sit+.096*arch-.057*duck;
  const turn=-s*Math.PI/2;
  r.turn=turn+(1-approach)*wrap(r.face-turn)-turn*pivot;
  r.dip=.185*Math.sin(Math.PI*step(.74,1.41,u))+.31*step(1.26,1.83,u)
    +.355*pivot-.565*sit+.5*arch+.113*duck;
  r.roll=-s*(.52+.266*duck)*pivot*(1-step(2.77,3.325,u));
  r.pitch=g.pitch;
  r.grip=step(r.duration-.61,r.duration-.045,u);
  if(r.phase!=='drive') {
    t.doors[s]=step(.91,1.53,u)*(1-step(3.21,3.77,u));
    updateFrames(t);
  }
  r.local=mul(tr(x,h,w),rot(1,Math.PI/2-r.turn));
  r.body=mul(t.body,r.local);
  g.player.x=r.body[12];g.player.z=r.body[14];g.altitude=r.body[13];
  g.yaw=t.yaw+r.turn+r.look;
}
export function vehicleTick(g,dt,sound) {
  const t=g.truck,r=t.ride;
  if(!r)return;
  const old=t.speed;
  drive(t,g.keys,dt,obstacle,sound);
  if(t.gasCut && Math.abs(old)>=20/3.6) speak(g,'fall');
  if(r.phase==='drive') {
    poseRide(g);
    return;
  }
  const entry=r.phase==='enter', prev=r.time;
  r.time=clamp(prev+(entry?dt:-dt),0,r.duration);
  const crossed=a=>entry ? prev<a && r.time>=a : prev>a && r.time<=a;
  if(r.stow && r.time<.8) {
    g.clock=r.time*2.25;
    if(crossed(.455))sound('stow');
  } else {g.mode='Carry'; g.clock=0;}
  if(crossed(entry ? .79:3.87))sound('door-open');
  if(crossed(entry?2.35:3.27))sound('seat-rustling');
  if(crossed(entry?3.67:1.02))sound('door-close');
  g.pitch=-.205;
  poseRide(g);
  if(entry && r.time===r.duration) {
    r.phase='drive';
    g.third=r.third;
    g.orbit=0;
  } else if(!entry && !r.time) {
    g.third=r.third;
    leaveTruck(g);
  }
}

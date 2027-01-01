// SG-1 local +X is forward, +Z is the passenger side. SI units except the speedometer.
import { clamp, mul, rad, rot, step, tr } from '../core/math.js';
import { truckStart,rampHeight } from '../levels/layout.js';

export const axles = [2.274, .224, -1.476, -3.176];
export const radii = [.538, .553, .568, .538];
const wheelbase = axles[0]-axles[3], pivot = (axles[0]+axles[3])/2;
const maxSpeed = 40/3.6, reverseLimit = 12/3.6;
export const halfLength=4.09, halfWidth=1.555;
export const steerLimit = speed => (31-25*step(0,maxSpeed,Math.abs(speed)))*rad;
export const stallRisk = speed => .8*step(8,40,Math.abs(speed)*3.6);
export const wheelCenter = [1.204,1.88,-.47];
export const around = (p,m) => mul(tr(...p),mul(m,tr(-p[0],-p[1],-p[2])));
export const steeringFrame = t => mul(tr(...wheelCenter),mul(rot(2,-.36),rot(0,t.steer*2.12)));
export const doorFrame = (t,side) => around([1.52,0,side*1.075],rot(1,side*t.doors[side]*1.42));
export function localXZ(t,x,z) {
  const dx=x-t.x,dz=z-t.z, s=Math.sin(t.yaw),c=Math.cos(t.yaw);
  return [dx*s-dz*c,dx*c+dz*s];
}
export function createTruck() {
  const t={...truckStart, yaw:0, speed:0, steer:0, load:0, gasCut:false,
    running:true, ignition:0, low:false, high:false, doors:{'-1':0,1:0}, ride:null,
    roll:0,pitch:0,bounce:0,rollV:0,pitchV:0,bounceV:0,odometer:0,clunk:0,
    wheels:Array.from({length:8},()=>({spin:0,deflection:0,velocity:0}))};
  updateFrames(t);
  return t;
}
export function updateFrames(t) {
  // Sample both ends of the wheelbase and both sides on the 4° approach.
  const reach=wheelbase*.5*Math.cos(t.yaw), side=1.24*Math.sin(t.yaw);
  const front=rampHeight(t.z-reach), rear=rampHeight(t.z+reach);
  const grade=Math.atan((front-rear)/wheelbase);
  const bank=Math.atan((rampHeight(t.z-side)-rampHeight(t.z+side))/2.48);
  const level=mul(rot(1,Math.PI/2-t.yaw),mul(rot(0,bank),rot(2,grade)));
  t.base=mul(tr(t.x,(front+rear)*.5,t.z),level);
  t.body=mul(t.base,mul(tr(0,t.bounce,0),around([0,.85,0],mul(rot(0,t.roll),rot(2,t.pitch)))));
  t.rim=mul(t.body,steeringFrame(t));
  t.leaves=[-1,1].map(s=>mul(t.body,doorFrame(t,s)));
  t.wheels.forEach((w,i)=>{
    const side=i%2 ? 1:-1, axle=i>>1;
    const u=axles[axle], r=radii[axle];
    const steer=axle===0 ? t.steer : axle===3 ? -t.steer : 0;
    const hub=[u,.559,side*(1.247-(axle===0?0:axle===2?.01:.008))];
    const roll=mul(rot(1,-steer),rot(2,-w.spin));
    w.matrix=mul(t.base,mul(tr(0,r-.559+w.deflection,0),around(hub,roll)));
  });
}
export function setMotor(t,sound) {
  if(t.ignition>0) return;
  if(t.running) {
    t.running=false;
    t.load=0;
    sound('stall');
  } else {
    t.ignition=1.65;
    sound('ignite');
  }
}
function spring(obj,key,velocity,to,omega,damping,dt) {
  obj[velocity]+=(omega*omega*(to-obj[key])-damping*obj[velocity])*dt;
  obj[key]+=dt*obj[velocity];
}
const approach=(x,y,d)=>x+clamp(y-x,-d,d);
export function drive(t,keys,dt,obstacle,sound,random=Math.random) {
  const driving=t.ride?.phase==='drive';
  if(t.ignition>0) {
    t.ignition=Math.max(0,t.ignition-dt);
    if(!t.ignition)t.running=true;
  }
  if(t.gasCut && !keys[t.cutKey]) t.gasCut=false;
  const demand=driving ? Number(!!keys.KeyW)-Number(!!keys.KeyS) : 0;
  const turning=driving ? Number(!!keys.KeyD)-Number(!!keys.KeyA) : 0;
  const speed=t.speed, v=Math.abs(speed);
  const braking=speed*demand<0 || !driving || (keys.KeyW && keys.KeyS);
  const throttle=t.running && !braking && !t.gasCut ? demand : 0;
  t.steer=approach(t.steer,turning*steerLimit(speed),dt*(turning ? 1.6:2.1));
  t.load=approach(t.load,Math.abs(throttle),dt*3.4);
  // Torque is applied at the contact patches. Cutting power leaves wheel
  // momentum intact. Opposite input must dissipate it before reversing.
  const drag=.16+.0025*speed*speed;
  const torque=throttle*(throttle>0 ? 1.74:1.25);
  const next=braking ? approach(speed,0,3.65*dt) :
    clamp(approach(speed+torque*dt,0,drag*dt),-reverseLimit,maxSpeed);
  const travel=(speed+next)*.5*dt;
  const angle=2*Math.tan(t.steer)*travel/wheelbase;
  const yaw=t.yaw+angle, mid=t.yaw+angle/2;
  const x=t.x+Math.sin(mid)*travel+pivot*(Math.sin(t.yaw)-Math.sin(yaw));
  const z=t.z-Math.cos(mid)*travel+pivot*(Math.cos(yaw)-Math.cos(t.yaw));
  const hit=travel && obstacle(x,z,yaw);
  t.clunk=Math.max(0,t.clunk-dt);
  if(hit) {
    t.speed=0;
    t.load=0;
    t.gasCut=true;
    t.cutKey=speed>=0?'KeyW':'KeyS';
    if(v>.35) {
      t.pitchV-=Math.sign(speed)*Math.min(.58,v*.081);
      t.bounceV-=.25;
      sound(hit.metal?'collides-metal':'collides-concrete',Math.min(1,.16+v/11));
      if(t.running && random()<stallRisk(speed)) setMotor(t,sound);
    }
  } else {
    t.x=x; t.z=z; t.yaw=yaw; t.speed=next;
    t.odometer+=travel;
  }
  const lateral=hit || !dt ? 0 : angle*next/dt;
  const accel=hit || !dt ? 0 : (next-speed)/dt;
  let lift=0;
  t.wheels.forEach((w,i)=>{
    const side=i%2 ? 1:-1, axle=i>>1;
    if(!hit) w.spin=(w.spin+(travel-angle*side*1.24)/radii[axle])%(Math.PI*2);
    const s=t.odometer+axles[axle];
    const ripple=(.007*Math.sin(4*s+side)+.005*Math.sin(9.7*s))*Math.min(1,v/3);
    const compression=clamp(.0024*side*lateral+.0015*axles[axle]*accel,-.019,.019);
    spring(w,'deflection','velocity',ripple+compression,22,26,dt);
    lift+=w.deflection/8;
  });
  spring(t,'roll','rollV',clamp(-.011*lateral,-.062,.062),7.2,7.8,dt);
  spring(t,'pitch','pitchV',.009*accel,8.6,9.4,dt);
  spring(t,'bounce','bounceV',lift,10,9,dt);
  if(!t.clunk && (Math.abs(t.rollV)>.14 || Math.abs(t.pitchV)>.14 || Math.abs(t.bounceV)>.11)) {
    t.clunk=1.65; sound('suspension',.78);
  }
  updateFrames(t);
}

// Push occupants of a moving footprint to the nearest outside edge. Even
// at point-blank range a soldier cannot tunnel through the chassis.
export function repel(t,p,r) {
  const [u,w]=localXZ(t,p.x,p.z);
  const a=halfLength+r-Math.abs(u), b=halfWidth+r-Math.abs(w);
  if(a<=0 || b<=0)return;
  const dx=a<b ? a*(Math.sign(u)||1):0, dz=a<b ? 0:b*(Math.sign(w)||1);
  p.x+=dx*Math.sin(t.yaw)+dz*Math.cos(t.yaw);
  p.z+=-dx*Math.cos(t.yaw)+dz*Math.sin(t.yaw);
  return true;
}

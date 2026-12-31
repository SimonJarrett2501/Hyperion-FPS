import { clamp, diff, step, mixv } from '../core/math.js';
import { GRAVITY } from '../physics/kinematics.js';
import { dampNeck, limitJoints } from '../physics/joints.js';
import { fallSeconds } from './footing.js';

export const suitJoints = {pelvis:'Pelvis',neck:'Neck',skull:'Head'};
const sides = ['left','right'];
for (const side of sides) {
  const suffix = side === 'left' ? '.L' : '.R';
  for (const [joint,bone] of Object.entries({Hip:'Thigh', Knee:'Shin', Foot:'Foot',
    Shoulder:'UpperArm', Elbow:'Forearm', Hand:'Hand'})) suitJoints[side+joint] = bone+suffix;
}

// Active ragdoll in the sliding suit frame. Each joint carries its own
// velocity in m/s. The pose supplies muscle targets, never position keys.
const h = 1/120;
const parts = [
  ['Pelvis', .21, 9], ['Neck', .23, 6], ['Head', .25, 4],
];
const bones = [['Pelvis','Neck'],['Neck','Head'],['Pelvis','Head']];
for (const s of ['.L','.R']) {
  const hip = 'Thigh'+s, shoulder = 'UpperArm'+s;
  parts.push([hip,.16,4],['Shin'+s,.113,3],['Foot'+s,.12,2],
    [shoulder,.16,4],['Forearm'+s,.097,2],['Hand'+s,.096,1]);
  bones.push(['Pelvis',hip],[hip,'Shin'+s],['Shin'+s,'Foot'+s],
    ['Neck',shoulder],['Pelvis',shoulder],[shoulder,'Forearm'+s],['Forearm'+s,'Hand'+s]);
}
bones.push(['Thigh.L','Thigh.R'],['UpperArm.L','UpperArm.R']);

export function sampleJoints(av) {
  return Object.fromEntries(parts.map(([name]) => [name, Array.from(av.center(name))]));
}

export function beginFall(av, {previous, impact, player, yaw, front, wall, clearance}) {
  const pose = sampleJoints(av);
  const joints = {};
  for (const [name,radius,mass] of parts) {
    const p = pose[name];
    const v = previous ? diff(p,previous.pose[name]).map(x=>clamp(x/previous.dt,-2,2)) : [0,0,0];
    v[1] -= impact;
    if (wall && (name === 'Neck' || name === 'Head')) v[2] -= 1.6;
    joints[name] = {name,p,v, floor:name === 'Pelvis' && !front ? .31 : radius, inv:1/mass};
  }
  const links = bones.map(([a,b])=>[joints[a],joints[b],Math.hypot(...diff(pose[a],pose[b]))]);
  // Limit maximum flexion to about 135 degrees, scaled to each limb.
  const spans = [];
  for (const suffix of ['.L','.R']) {
    for (const chain of [['Thigh','Shin','Foot'],['UpperArm','Forearm','Hand']]) {
      const [a,b,c] = chain.map(name=>joints[name+suffix]);
      const reach = Math.hypot(...diff(b.p,a.p)) + Math.hypot(...diff(c.p,b.p));
      spans.push([a,c,.38*reach]);
    }
  }
  const speed = wall ? 0 : Math.hypot(player.vx,player.vz);
  const x = speed ? player.vx/speed : 0, z = speed ? player.vz/speed : 0;
  const side = -x*Math.cos(yaw)-z*Math.sin(yaw), forward = x*Math.sin(yaw)-z*Math.cos(yaw);
  const body = Object.fromEntries(Object.entries(suitJoints).map(([k,id])=>[k,pose[id]]));
  const neckLength = Math.hypot(...diff(body.skull,body.neck));
  return {body,neckLength,spans,joints, points:Object.values(joints),links,front,speed,x,z,side,forward,
    headHeight:pose.Head[1],
    clearance,elapsed:0, contacts:0, distance:0};
}

function project([a,b,length],minimum) {
  const d = diff(b.p,a.p);
  const distance = Math.hypot(...d);
  if (!distance || (minimum && distance>=length)) return;
  const k = (1-length/distance)/(a.inv+b.inv);
  for (let i=0;i<3;i++) {
    a.p[i] += d[i]*k*a.inv;
    b.p[i] -= d[i]*k*b.inv;
  }
}

function constrain(r) {
  for (let pass=0;pass<7;pass++) {
    for (const link of r.links) project(link,false);
    for (const span of r.spans) project(span,true);
    limitJoints(r.body,r.neckLength);
    for (const j of r.points) j.p[1] = Math.max(j.floor,j.p[1]);
  }
}

function simulate(r,goal) {
  // Boot friction starts the slide. As knees, forearms and armour touch,
  // the deceleration increases. Free joints retain their world momentum.
  dampNeck(r.joints.Head.v, r.joints.Neck.v);
  const t = r.elapsed;
  const braking = (1.5 + .6*r.contacts)*r.speed + 1.25 + 6*step(.42,.74,t);
  const speed = Math.max(0, r.speed-braking*h);
  const travel = Math.min(r.clearance, (r.speed+speed)*.5*h);
  r.clearance -= travel;
  r.distance += travel;
  const lost = r.speed - speed;
  r.speed = r.clearance > 0 && t < fallSeconds-h ? speed : 0;
  const catchUp = step(.025,.23,t);
  for (const j of r.points) {
    const {name,p,v,floor} = j;
    j.last = p.slice();
    const onFloor = p[1] <= floor+.001;
    const impulse = onFloor ? -r.speed*.12 : lost;
    v[0] += impulse*r.side;
    v[2] += impulse*r.forward;
    v[1] -= GRAVITY*h;
    // Yield under load before the suit resists compression. Drive the
    // wrists ahead of the chest and bias the hinge towards bent knees.
    const arm = r.front && /^(Hand|Forearm)/.test(name);
    const muscle = arm ? 23 : 12 + 9*catchUp;
    const target = goal[name];
    // Motors may slow the arriving mass, but should not haul the body
    // back up to a standing keyframe after the legs have buckled.
    if (/^(Pelvis|Neck|Head|Thigh|UpperArm)/.test(name) && t < .37)
      target[1] = Math.min(p[1],target[1]);
    if (arm) {
      const reach = step(0,.13,t)*(1-step(.19,.4,t));
      target[2] += .44*reach;
      target[1] -= .24*reach;
    }
    if (name.startsWith('Shin')) target[2] += .17*step(0,.1,t)*(1-step(.12,.35,t));
    for (let i=0;i<3;i++) {
      const k = i===1 && !arm ? .3+.7*catchUp : 1;
      v[i] += h*k*(muscle*muscle*(target[i]-p[i])-1.65*muscle*v[i]);
      p[i] += h*v[i];
    }
  }
  constrain(r);
  r.contacts = 0;
  for (const j of r.points) {
    j.v = diff(j.p,j.last).map(x=>clamp(x/h,-10,10));
    if (j.p[1] <= j.floor+.001) {
      j.v[1] = Math.max(0,j.v[1]);
      r.contacts++;
    }
  }
}

// Called once per simulation tick. Rendering and hit queries only read the rig.
export function advanceFall(r,time,av) {
  const until = Math.min(time,fallSeconds);
  const from = r.elapsed;
  if (from+h > until+1e-8) return [0,0];
  const goal = sampleJoints(av), start = r.distance;
  const previous = r.goal || Object.fromEntries(r.points.map(j=>[j.name,j.p.slice()]));
  while (r.elapsed+h <= until+1e-8) {
    r.elapsed += h;
    const k = (r.elapsed-from)/(until-from);
    const targets = {};
    for (const j of r.points) targets[j.name] = mixv(previous[j.name],goal[j.name],k);
    simulate(r,targets);
  }
  r.goal = goal;
  const d = r.distance-start;
  return [d*r.x,d*r.z];
}

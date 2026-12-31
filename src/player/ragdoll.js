import { clamp, diff, dot, step, mixv, vadd, rot, trans } from '../core/math.js';
import { GRAVITY } from '../physics/kinematics.js';
import { fallSeconds } from './footing.js';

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
  const speed = wall ? 0 : Math.hypot(player.vx,player.vz);
  const x = speed ? player.vx/speed : 0, z = speed ? player.vz/speed : 0;
  const side = -x*Math.cos(yaw)-z*Math.sin(yaw), forward = x*Math.sin(yaw)-z*Math.cos(yaw);
  return {joints, points:Object.values(joints),links,front,speed,x,z,side,forward,
    headHeight:pose.Head[1],
    clearance,elapsed:0, contacts:0, distance:0};
}

// Convert the last ray to the soldier's frame (+Z forward, +X left).
// The capsule selects the joint. A hit off the torso axis adds angular momentum.
export function fatalFall(av, player, yaw, shot, down, altitude = 0) {
  const zone = shot?.zone ?? '';
  const side = zone.startsWith('left-') ? 1 : -1;
  const arm = /upper-arm|hand/.test(zone);
  const leg = /thigh|shin|foot/.test(zone);
  const head = zone === 'head' || zone === 'face';
  const abdomen = zone.endsWith('abdomen');
  const front = down ? down.front : arm || leg;
  const r = beginFall(av, {player,yaw,front,impact:0,clearance:0});
  r.fatal = {side,arm,leg,head,abdomen,down:!!down,turn:0};
  // Keep a share of the incoming stride in the joints, even on a missed step.
  const local = rot(1,yaw-Math.PI);
  const drift = trans(local,[player.vx,0,player.vz],0);
  for (const j of r.points) j.v = drift.map(x=>x*.32);
  r.speed = 0;
  if (!shot) return r;
  const dir = trans(local,shot.dir,0);
  const point = trans(local,diff(shot.point,[player.x,altitude,player.z]),0);
  const suffix = side > 0 ? '.L' : '.R';
  const link = {
    'upper-arm':['UpperArm','Forearm'], hand:['Forearm','Hand'], palm:['Hand'],
    thigh:['Thigh','Shin'], shin:['Shin','Foot'], foot:['Foot'],
  }[shot.bone ?? zone.slice(zone.indexOf('-')+1)];
  const [a,b] = link ? link.map(id=>r.joints[id+suffix]) :
    head ? [r.joints.Head] : [r.joints.Pelvis,r.joints.Neck];
  // Split the impulse between the ends of the struck segment by leverage.
  const axis = b && diff(b.p,a.p);
  const u = b ? clamp(dot(diff(point,a.p),axis)/(dot(axis,axis)||1),0,1) : 0;
  a.v = vadd(a.v,dir,Math.min(5,18*a.inv*(1-u)));
  if (b) b.v = vadd(b.v,dir,Math.min(5,18*b.inv*u));
  const torque = point[0]*dir[2] - point[2]*dir[0];
  if (arm) {
    const sign = Math.abs(torque) > .04 ? Math.sign(torque) : -side;
    r.fatal.turn = sign * (.33 + Math.min(.35,Math.abs(torque)));
    const shoulder = r.joints['UpperArm'+suffix];
    shoulder.v = vadd(shoulder.v,dir,2);
  } else if (leg) {
    r.joints['Shin'+suffix].v[1] -= 2;
    r.joints.Neck.v[2] += 1.45;
  } else if (head) {
    r.joints.Neck.v[2] -= 2.6;
    r.joints.Pelvis.v[2] -= 1.1;
  } else if (abdomen) {
    r.joints.Pelvis.v[2] -= 2.2;
    r.joints.Neck.v[2] += 1.5;
  }
  return r;
}

function constrain(r) {
  for (let pass=0;pass<7;pass++) {
    for (const [a,b,length] of r.links) {
      const d = diff(b.p,a.p);
      const k = (1-length/(Math.hypot(...d)||1))/(a.inv+b.inv);
      for (let i=0;i<3;i++) {
        a.p[i] += d[i]*k*a.inv;
        b.p[i] -= d[i]*k*b.inv;
      }
    }
    for (const j of r.points) j.p[1] = Math.max(j.floor,j.p[1]);
  }
}

function settle(r,goal) {
  const f = r.fatal;
  const relax = step(.48,.88,r.elapsed);
  for (const sign of [1,-1]) {
    const s = sign > 0 ? '.L' : '.R';
    const near = sign === f.side;
    const foot = goal['Foot'+s], knee = goal['Shin'+s];
    const bent = near && (f.leg || f.abdomen);
    knee[0] += sign*relax*(bent ? .24 : .06);
    foot[0] += sign*relax*(near ? .17 : .08);
    foot[2] += (r.front ? 1 : -1)*relax*(bent ? .18 : .04);
    const elbow = goal['Forearm'+s], wrist = goal['Hand'+s];
    const reach = f.arm && near;
    elbow[0] += sign*relax*(reach ? .22 : .09);
    wrist[0] += sign*relax*(reach ? .32 : .12);
    wrist[2] += relax*(reach ? .14 : -.06);
    if (!r.front) {
      elbow[1] += (.12-elbow[1])*relax;
      wrist[1] += (.10-wrist[1])*relax;
    }
  }
}

function simulate(r,goal) {
  // Boot friction starts the slide. As knees, forearms and armour touch,
  // the deceleration increases. Free joints retain their world momentum.
  const t = r.elapsed;
  if (r.fatal) settle(r,goal);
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
    const arm = !r.fatal && r.front && /^(Hand|Forearm)/.test(name);
    const muscle = r.fatal ? 5 + 14*step(.04,.32,t) : arm ? 23 : 12 + 9*catchUp;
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
    if (!r.fatal && name.startsWith('Shin')) target[2] += .17*step(0,.1,t)*(1-step(.12,.35,t));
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
  const until = r.fatal ? time : Math.min(time,fallSeconds);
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

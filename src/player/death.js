import { clamp, cross, diff, dot, local, mul, norm, rot, tr, trans, vadd } from '../core/math.js';
import { island, simulatePhysics } from '../combat/ragdoll.js';
import { suitJoints as names } from './ragdoll.js';

const sides = ['left','right'];

export function sampleBody(av) {
  return Object.fromEntries(Object.entries(names).map(([k,id])=>[k,Array.from(av.center(id))]));
}

// Apply the ray at its actual lever arm. Positive local Z points out of the
// breastplate, so rounds arriving through the pack carry the torso forward.
export function impulse(p,v,shot) {
  if (!shot) {
    v.neck[2] -= .8;
    v.skull[2] -= .9;
    return;
  }
  const {zone,point,dir} = shot;
  const side = zone.startsWith('left') ? 'left' : 'right';
  const pair = {
    'upper-arm':['Shoulder','Elbow'], hand:['Elbow','Hand'], palm:['Hand'],
    thigh:['Hip','Knee'],shin:['Knee','Foot'],foot:['Foot'],
  }[shot.bone];
  const head = zone==='head' || zone==='face';
  const arm = /hand|arm/.test(zone);
  const facing = norm(cross(diff(p.leftShoulder,p.rightShoulder),diff(p.neck,p.pelvis)));
  const back = dot(dir,facing) > 0;
  const [a,b] = pair ? pair.map(k=>side+k) : head ? ['skull'] : ['pelvis','neck'];
  const axis = b && diff(p[b],p[a]);
  const u = b ? clamp(dot(diff(point,p[a]),axis)/(dot(axis,axis)||1),0,1) : 0;
  v[a] = vadd(v[a],dir,3.8*(1-u));
  if (b) v[b] = vadd(v[b],dir,3.8*u);
  const forward = back || !!pair;
  const push = forward ? 2.65 : head ? -3.2 : -2.35;
  const torque = cross(diff(point,p.neck),dir)[1];
  for (const k of ['neck','skull','leftShoulder','rightShoulder']) {
    v[k][2] += push;
    v[k][0] += dir[0]*.85;
    if (arm) v[k][2] -= clamp(9*torque,-5,5)*(p[k][0]-p.neck[0]);
  }
  if (zone.endsWith('abdomen') && !back) {
    for (const k of ['pelvis','leftHip','rightHip']) v[k][2] -= 2.6;
    v.skull[2] += 3.6;
    v.neck[1] -= 2;
  }
  if (pair && !arm) v[side+'Knee'][1] -= 2.8;
}

const gunKeys = ['gun','tip','sight','stock'];
export function startDeath(game,av,shot,yaw,previous,impact=0) {
  const {player,altitude,model} = game;
  const p = sampleBody(av);
  const inverse = rot(1,yaw-Math.PI);
  // integrateHeight already grounded the boots and zeroed the vertical speed.
  // Restore the incoming velocity so the knees take load before the torso.
  const vertical = impact ? -impact : game.airborne ? game.vertical : 0;
  const drift = trans(inverse,[player.vx,vertical,player.vz],0);
  const v = {};
  for (const k in p) {
    v[k] = drift.map((speed,i)=> {
      const last = previous?.pose[impact ? names[k] : k];
      const gait = last ? (p[k][i]-last[i])/previous.dt : 0;
      if (impact) return speed + clamp(gait,-2.4,2.4);
      return clamp(speed*.56,-4,4) + clamp(gait,-2.4,2.4);
    });
  }
  const radii = {neck:.23,pelvis:.215,skull:.225,pack:.17,barrel:.045};
  const upper = vadd(p.pelvis,diff(p.neck,p.pelvis),.72);
  const lateral = diff(p.leftShoulder,p.rightShoulder);
  p.pack = vadd(upper,norm(cross(lateral,diff(p.neck,p.pelvis))),-.275);
  v.pack = v.neck.slice();
  const mounts = ['pack'];
  const carry = game.mode==='Carry';
  if (carry) {
    p.barrel = Array.from(av.center('Muzzle'));
    v.barrel = v.pelvis.slice();
    mounts.push('barrel');
  }
  const islands = [island(p,Object.keys(p),false,mounts)];
  if (!carry) {
    p.gun = Array.from(av.center('RPK.Grip.R'));
    p.tip = Array.from(av.center('Muzzle'));
    p.sight = Array.from(av.center('Optic'));
    p.stock = vadd(p.gun,norm(diff(p.tip,p.gun)),-.32);
    for (const k of gunKeys) v[k] = v.rightHand.slice();
    islands.push(island(p,gunKeys,true));
  }
  if (impact) {
    // The boot contacts arrest the fall. Bias flexion in the knee plane,
    // without imposing a scripted direction on the sliding upper body.
    for(const side of sides) v[side+'Knee'][2]+=Math.min(2.5,.12*impact);
    v.pelvis[2]-=.05*impact;
  } else impulse(p,v,shot && {...shot,dir:trans(inverse,shot.dir,0),
    point:trans(inverse,diff(shot.point,[player.x,altitude,player.z]),0)});
  const world = av.world.slice();
  const avatar = {world,pose:av.pose.slice(),center:id=>world[model.ix[id]].subarray(12,15)};
  return {points:p,original:structuredClone(p),avatar,av,carry,radii,
    physics:{islands,velocity:v,age:0,remainder:0,asleep:false}};
}

// Rigid change of basis between two three-point frames.
function frame(o,a,b) {
  const x = norm(diff(a,o)), z = norm(cross(x,diff(b,o))), y = cross(z,x);
  return [...x,0,...y,0,...z,0,...o,1];
}
function shift(a,b) {
  const rt = [a[0],a[4],a[8],0,a[1],a[5],a[9],0,a[2],a[6],a[10],0,0,0,0,1];
  return mul(b,mul(rt,tr(-a[12],-a[13],-a[14])));
}

export function advanceDeath(r,model,arena,dt) {
  simulatePhysics(r,arena,dt);
  const {original:o,points:p,avatar,av} = r;
  const torso = q=>frame(q.pelvis,q.neck,q.leftShoulder);
  const trunk = shift(torso(o),torso(p));
  function swing(a,b,parent) {
    const u = norm(trans(parent,diff(o[b],o[a]),0)), w = norm(diff(p[b],p[a]));
    const q = norm([...cross(u,w),1+dot(u,w)]);
    const start = trans(parent,o[a]);
    return mul(tr(...p[a]),mul(local({rotation:q}),mul(tr(...start.map(x=>-x)),parent)));
  }
  const overrides = new Map([[model.ix.Neck,swing('neck','skull',trunk)]]);
  for (const s of sides) {
    for (const [a,b,c] of [['Hip','Knee','Foot'],['Shoulder','Elbow','Hand']]) {
      const upper = swing(s+a,s+b,trunk);
      overrides.set(model.ix[names[s+a]],upper);
      overrides.set(model.ix[names[s+b]],swing(s+b,s+c,upper));
    }
  }
  if (!r.carry) {
    const gun = q=>frame(q.gun,q.tip,q.sight);
    overrides.set(model.ix['RPK-29'],shift(gun(o),gun(p)));
  }
  function visit(i,parent) {
    const m = overrides.get(i) ?? parent;
    avatar.world[i] = mul(m,av.world[i]);
    for (const j of model.g.nodes[i].children || []) visit(j,m);
  }
  for (const root of model.g.scenes[0].nodes) visit(root,trunk);
  model.g.skins[0].joints.forEach((id,i)=>
    avatar.pose.set(mul(avatar.world[id],model.ib.subarray(16*i,16*i+16)),16*i));
}

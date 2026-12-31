import {
  I,
  Z,
  iq,
  rad,
  mul,
  local,
  sat,
  step,
  qmul,
  invQ,
  axis,
  mixv,
  vadd,
  mixq,
  clamp,
} from '../core/math.js';
import { $ } from '../rendering/webgl.js';
import { game } from '../core/state.js';
import { balancePose, ragdollPose, supportPack } from './balance-pose.js';
import { fallSeconds, footingPose } from './footing.js';
import { injectPose, glance } from './injection.js';
import { impairment } from './treatment.js';
import { advanceGait, restingGait, turnPelvis } from './stride.js';
import { wantAim } from '../weapons/rpk29.js';

function sample(nodes, clip, t) {
  if (!clip) return;
  for (let c of clip.list) {
    let k = 0,
      h = c.t.length - 1;
    while (h > k + 1) {
      let mid = (h + k) >> 1;
      if (c.t[mid] < t) k = mid;
      else h = mid;
    }
    let u = Math.min(1, Math.max(0, (t - c.t[k]) / (c.t[k + 1] - c.t[k] || 1))),
      n = c.path == 'rotation' ? 4 : 3;
    let a = c.v.subarray(k * n, (k + 1) * n),
      b = c.v.subarray((k + 1) * n, (k + 2) * n),
      v = [];
    if (b.length == 0) b = a;
    let inv = n == 4 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    for (let j = 0; j < n; j++) v.push((1 - u) * a[j] + u * b[j] * inv);
    if (n == 4) {
      let d = Math.hypot(...v);
      v = v.map((x) => x / d);
    }
    nodes[c.node][c.path] = v;
  }
}

function blend(dst, src, k) {
  if (k <= 0) return;
  dst.rotation = mixq(dst.rotation || iq, src.rotation || iq, k);
  dst.translation = mixv(dst.translation || Z, src.translation || Z, k);
}
function copyPose(m) {
  return m.g.nodes.map((x) => ({ ...x }));
}
function clipPose(m, clip, t) {
  let n = copyPose(m);
  sample(n, m.acts[clip], t);
  return n;
}
function globals(m, nodes) {
  let world = [];
  function run(i, mat) {
    let n = nodes[i],
      a = mul(mat, local(n));
    world[i] = a;
    for (let j of n.children || []) run(j, a);
  }
  for (let j of m.g.scenes[0].nodes) run(j, I);
  return world;
}
function demoPose(t) {
  let move = step(2.03, 2.75, t) * (1 - step(6.27, 6.89, t)),
    run = 1 - step(3.94, 4.25, t);
  return {
    move,
    run,
    crouch: step(10.27, 11.01, t) * (1 - step(11.97, 12.67, t)),
    phase: (t * 1.5 - 0.5625 * Math.max(0, t - 4.08)) % 1,
    visor: step(0.09, 1.18, t) * (1 - step(12.8, 13.97, t)),
    face: 'auto',
    life: t,
    blink: 1,
    pain: 0,
    jump: 0,
    clench: 0,
  };
}
function resetGait() {
  Object.assign(live, restingGait());
}
const live = {
  ...restingGait(),
  visor: 0,
  face: 'auto',
  life: 0,
  blink: 1,
  pain: 0,
  jump: 0,
  clench: 0,
};
function compose(m, k, t, s) {
  const ix = m.ix,
    src = m.g.nodes,
    n = clipPose(m, 'RPK_' + k, t),
    bone = (name) => n[ix[name]];
  let { move, run, crouch, phase, life } = s;
  let high =
    crouch *
    ({
      Hip: 1,
      Auto: 1,
      Draw: step(1.42, 1.8, t),
      Stow: 1 - step(0, 0.38, t),
      Aim: 1 - step(0, 0.51, t),
      Lower: step(0.04, 0.55, t),
      Reload: 1 - step(0, 0.33, t) + step(2.86, 3.2, t),
    }[k] || 0);
  if (high > 0) {
    let top = clipPose(m, k === 'Auto' ? 'RPK_HighShot' : 'RPK_High', t);
    for (let i = 0; i < n.length; i++) if (i !== ix.Spent) blend(n[i], top[i], high);
  }
  let free =
    k === 'Carry' ? 1 : k === 'Draw' ? 1 - step(0, 0.34, t) : k === 'Stow' ? step(1.46, 1.8, t) : 0;
  let legs = clipPose(m, 'Idle', life % 3);
  function over(key, t, w) {
    if (w <= 0) return;
    let layer = clipPose(m, key, t);
    for (let i of m.g.skins[0].joints) blend(legs[i], layer[i], w);
  }
  // Directional clips contain only the pelvis and leg tracks. Use the base
  // stride for arm swing with a stowed rifle, and preserve the weapon layers.
  const joints = m.g.skins[0].joints;
  const lower = m.lowerJoints;
  const mixBones = (a, b, ids, w) => {
    if (w > 0) for (const i of ids) blend(a[i], b[i], w);
  };
  const cycle = (key) => clipPose(m, key, phase * m.acts[key].duration);
  function stride(key) {
    const side = Math.abs(s.strafe || 0),
      back = s.back || 0;
    const result = cycle(key === 'Crouch' ? 'CrouchForward' : key);
    if (key !== 'Crouch' && free > 0) {
      if (back > 0)
        mixBones(
          result,
          clipPose(m, key, ((phase + 0.5) % 1) * m.acts[key].duration),
          m.upperJoints,
          back,
        );
      mixBones(result, legs, m.upperJoints, side * 0.82);
    }
    if (back && side < 1) mixBones(result, cycle(key + 'Back'), lower, back);
    if (side) mixBones(result, cycle(key + (s.strafe > 0 ? 'Left' : 'Right')), lower, side);
    return result;
  }
  let jump = s.air || 0,
    hit = s.pain || 0;
  if (move > 0 && jump < 1) {
    const walking = stride(run === 1 ? 'Run' : 'Walk');
    if (run > 0 && run < 1) mixBones(walking, stride('Run'), joints, run);
    mixBones(legs, walking, joints, move);
  }
  const compression = (s.compression || 0) * 0.15;
  over('Crouch', m.acts.Crouch.duration, crouch + (1 - crouch) * compression);
  if (crouch * move > 0) mixBones(legs, stride('Crouch'), lower, crouch * move);
  if (jump > 0) {
    // Physics carries the whole character vertically. Strip root lift and
    // avoid feeding the frozen running stride's hip bounce back into the arc.
    const flight = clipPose(m, 'Jump', m.acts.Jump.duration * s.jump);
    flight[ix.Pelvis].translation = m.idlePosition;
    mixBones(legs, flight, joints, jump);
  }
  let strength = Math.max(move, crouch, jump, s.compression || 0);
  let hips = bone('Pelvis'),
    old = hips.rotation || iq,
    spine = bone('Spine');
  mixBones(n, legs, lower, strength);
  spine.rotation = qmul(invQ(hips.rotation || iq), qmul(old, spine.rotation || iq));
  if (move > 0)
    spine.rotation = qmul(
      axis(2, move * (1 - jump) * (1 + run) * Math.sin(phase * 2 * Math.PI)),
      spine.rotation,
    );
  if (crouch > 0) spine.rotation = qmul(axis(0, 1.0 * crouch), spine.rotation);
  if (free > 0) for (let i of m.g.skins[0].joints) blend(n[i], legs[i], free);
  if (hit > 0) {
    let h = Math.sin(Math.PI * hit);
    spine.rotation = qmul(axis(0, -9 * h), spine.rotation);
    bone('Head').rotation = qmul(axis(0, 13 * h), bone('Head').rotation);
    if (free > 0) {
      let H = clipPose(m, 'Hit', hit * m.acts.Hit.duration);
      for (let i of m.g.skins[0].joints)
        blend(n[i], H[i], free * step(0, 0.07, hit) * (1 - step(0.89, 1, hit)));
    }
  }
  sample(n, m.acts.VisorOpen, s.visor * m.acts.VisorOpen.duration);
  let fire = k === 'Auto' || k === 'Single',
    reloading = k === 'Reload';
  let tension = Math.max(s.clench || 0, fire ? 0.78 + 0.22 * Math.sin(Math.PI * sat(t / 0.1)) : 0);
  let engaged = fire || tension > 0.06 || k === 'Aimed' || k === 'Aim';
  let scan = s.face === 'auto' || s.face === 'talk' || s.face === 'frown';
  if (!engaged && !reloading) {
    if (scan) sample(n, m.acts.LookAround, life % 4);
    if (s.face === 'talk') sample(n, m.acts.Talk, life % 3);
    if (s.face === 'frown') sample(n, m.acts.Frown, life % 2);
    if (s.face === 'manual' && s.manual) {
      let [lx, ly, rx, ry, b, j] = s.manual;
      for (let [side, x, y] of [
        ['L', lx, ly],
        ['R', rx, ry],
      ])
        bone('Eye.' + side).rotation = qmul(axis(1, x), axis(0, -y));
      sample(n, m.acts.Frown, (b * 0.11) / 30);
      sample(n, m.acts.Talk, (j * 0.09) / 30);
    }
    if (scan)
      for (let v of [0.94, 3.81, 5.74])
        if (life % 7.3 >= v && life % 7.3 < v + 0.23) sample(n, m.acts.Blink, (life % 7.3) - v);
  }
  if (engaged || reloading) {
    let world = globals(m, n),
      loc = (name) => Array.from(world[ix[name]].slice(12, 15));
    let pivot = world[ix.Head];
    let gaze = loc('Muzzle'),
      turn = 1;
    if (reloading) {
      // Follow the release, anticipate the catch, then return to the magwell.
      let hand = loc('Hand.L'),
        mag = loc('Magazine'),
        spent = loc('Spent');
      let offset = step(0.75, 0.83, t) * (1 - step(1.12, 1.46, t));
      let point = t < 0.78 ? mag : t < 1.15 ? hand : mag;
      if (t >= 0.78 && t < 1.02) point = mixv(hand, spent, 1 - step(0.78, 1.02, t));
      gaze = mixv(point, hand, 0.15 + 0.72 * offset);
      turn = step(0.01, 0.23, t) * (1 - step(2.7, 3.16, t));
    }
    for (let side of ['L', 'R']) {
      let v = loc('Eye.' + side).map((x, i) => gaze[i] - x);
      let [x, y, z] = [0, 4, 8].map((a) => v.reduce((p, b, i) => p + pivot[a + i] * b, 0));
      let yaw = Math.atan2(x, z) / rad,
        pitch = Math.atan2(-y, Math.hypot(x, z)) / rad;
      if (reloading && z < 0) yaw = 32;
      if (!reloading) {
        yaw = 0;
        pitch = -3 - high * 3;
      }
      bone('Eye.' + side).rotation = qmul(
        axis(1, Math.max(-28, Math.min(28, yaw)) * turn),
        axis(0, Math.max(-15, Math.min(24, pitch)) * turn),
      );
    }
  }
  if (tension > 0.001) {
    let power = step(0, 0.9, tension);
    sample(n, m.acts.Frown, 0.37 * power);
    function push(name, x, y, z) {
      bone(name).translation = mixv(
        src[ix[name]].translation || Z,
        (src[ix[name]].translation || Z).map((a, i) => a + [x, y, z][i]),
        power,
      );
    }
    push('Jaw', 0, 0.00144, 0.00095);
    push('UpperLip', 0, 0.0058, 0.0008);
    for (let side of ['L', 'R']) {
      push('Corner.' + side, side === 'L' ? 0.003 : -0.003, -0.0011, 0);
      push('Lid.' + side, 0, -0.00165, 0.0001);
      push('LidLower.' + side, 0, 0.0009, 0.00015);
    }
  }
  if (s.blink < 0.2334) sample(n, m.acts.Blink, s.blink);
  if (reloading && t >= 0.78 && s.release) {
    const f = 1 - step(1.02, 1.61, t);
    bone('Spent').translation = bone('Spent').translation.map((v, i) => v + f * s.release[i]);
  }
  return n;
}

// The motors guide a dying suit towards the floor. The joints, including
// the one struck by the round, keep their own velocities until disassembly.
function collapsePose(model, nodes, t, carry, rig, rest) {
  const {side,arm,leg,head,abdomen,down} = rig.fatal;
  const relax = down ? 1 : step(.02,.65,t);
  const bend = step(0,.22,t) * (1-step(.23,.58,t));
  const delay = abdomen ? .24 : arm ? .14 : head ? 0 : .06;
  const progress = down ? 1 : step(delay,.81,t);
  const turn = (name, i, degrees) => {
    const bone = nodes[model.ix[name]];
    bone.rotation = qmul(axis(i, degrees), bone.rotation || iq);
  };
  for (const i of model.g.skins[0].joints) {
    if (i !== model.ix.Sensor && i !== model.ix.Respirator) blend(nodes[i],rest[i],relax);
  }
  if (!carry && !rig.front) {
    const rifle = nodes[model.ix['RPK-29']];
    rifle.rotation = mixq(rifle.rotation,qmul(axis(2,-14),axis(1,90)),relax);
    rifle.translation = mixv(rifle.translation,[-.26,-.22,.47],relax);
  }
  balancePose(model,nodes,{kind:'fall',fatal:true,front:rig.front,side,turn:0,time:fallSeconds*progress},carry,rest);
  if (down) return;
  if (leg) {
    const suffix = side > 0 ? '.L' : '.R';
    turn('Thigh'+suffix,0,-32*bend);
    turn('Shin'+suffix,0,57*bend);
  }
  if (abdomen) {
    nodes[model.ix.Pelvis].translation = vadd(nodes[model.ix.Pelvis].translation,[0,-.18,-.14],bend);
    turn('Spine',0,46*bend);
    turn('Head',0,18*bend);
  }
  if (head) {
    turn('Head',0,-21*bend);
    turn('Spine',0,-14*bend);
    nodes[model.ix.Pelvis].translation = vadd(nodes[model.ix.Pelvis].translation,[0,0,-.19],step(0,.51,t));
  }
  if (!rig.front) {
    turn('Head',1,side*26*relax);
    if (!carry) {
      turn('UpperArm.L',2,36*relax);
      turn('UpperArm.R',2,-24*relax);
    }
  }
}

function poseAt(model, state, t, fall, targetsOnly = false) {
  let { g, ib, acts } = model,
    nodes;
  const death = fall != null ? game.reconstruction : null;
  let rest;
  if (death) {
    nodes = death.start.map(n => ({...n}));
    rest = clipPose(model,'Idle',0);
    collapsePose(model,nodes,fall,state === 'Carry',death.rag,rest);
    // A fatal hit during an existing fall must not apply the prone or
    // supine rotation twice. Ease from the captured pose to the resting rig.
    if (death.rag.fatal.down) {
      const start = 1-step(0,.46,fall);
      for (const i of g.skins[0].joints) blend(nodes[i],death.start[i],start);
      const gun = model.ix['RPK-29'];
      if (state !== 'Carry') blend(nodes[gun],death.start[gun],start);
    }
  } else if (state === 'Cycle') {
    let [k, u] = segment(t),
      s = demoPose(t);
    for (let fire of [3.8, 5.16, 5.64, 11.82])
      if (t > fire && t < fire + 0.32) s.clench = 1 - step(0.08, 0.32, t - fire);
    nodes = compose(model, k, u, s);
    if (t >= 10.2) nodes[model.ix.Spent] = clipPose(model, 'RPK_Reload', 3.2)[model.ix.Spent];
  } else nodes = compose(model, state, t, live);
  if (!death && game.third && state !== 'Cycle') {
    const spine = nodes[model.ix.Spine];
    spine.rotation = qmul(
      axis(0, (-clamp(game.pitch, -0.82, 0.75) * 0.87 * (1 - (game.footing ? footingPose(game.footing).weight : 0))) / rad),
      spine.rotation || iq,
    );
  }
  if (state !== 'Cycle' && fall == null)
    turnPelvis(
      nodes[model.ix.Pelvis],
      nodes[model.ix.Spine],
      live.turn * live.move * (1 - live.air),
    );
  if (state !== 'Cycle' && !game.reconstruction) {
    const spine = nodes[model.ix.Spine];
    const sway = impairment(game);
    if (sway)
      spine.rotation = qmul(axis(2, 2.6 * sway * Math.sin(live.life*2.23)), spine.rotation || iq);
    if (game.footing) {
      rest = clipPose(model,'Idle',0);
      balancePose(model,nodes,game.footing,state === 'Carry',rest);
    }
    if (game.injection != null) {
      const head = nodes[model.ix.Head], look = glance(game.injection);
      head.rotation = qmul(qmul(axis(1, 26*look),axis(0, 32*look)), head.rotation || iq);
      injectPose(model, nodes, game.injection, clipPose, blend);
    }
  }
  let world = globals(model, nodes);
  const center = n => world[model.ix[n]].subarray(12,15);
  if (targetsOnly) return {center};
  const rig = death?.rag ?? game.footing?.rag;
  if (rig && state !== 'Cycle' && (death || !game.reconstruction)) {
    ragdollPose(model,nodes,center,rig,state === 'Carry');
    world = globals(model,nodes);
  }
  // Resolve the rigid mount after the ragdoll has moved the torso.
  const onBack = death ? !rig.front : game.footing?.kind === 'fall' && !game.footing.front;
  if (rest && state === 'Carry' && onBack && supportPack(model, nodes, center, rest)) {
    world = globals(model, nodes);
  }
  let pose = new Float32Array(16 * 64);
  g.skins[0].joints.forEach((n, i) =>
    pose.set(mul(world[n], ib.subarray(i * 16, i * 16 + 16)), 16 * i),
  );
  return { pose, world, center, nodes };
}
const seq = [
  [0, 'Carry'],
  [0.7, 'Draw'],
  [2.5, 'Hip'],
  [3.1, 'Auto'],
  [3.9, 'Hip'],
  [4.25, 'Aim'],
  [4.8, 'Aimed'],
  [5.16, 'Single'],
  [5.26, 'Aimed'],
  [5.64, 'Single'],
  [5.74, 'Aimed'],
  [6.15, 'Lower'],
  [6.7, 'Hip'],
  [7, 'Reload'],
  [10.2, 'Hip'],
  [11.12, 'Auto'],
  [11.92, 'Hip'],
  [12.8, 'Stow'],
  [14.6, 'Carry'],
];
function segment(t) {
  let [start, k] = seq.filter((x) => x[0] <= t).pop();
  return [k, k === 'Auto' ? (t - start + 1e-6) % 0.1 : t - start];
}
function flare(k, t) {
  return k === 'Single' || k === 'Auto' ? Math.max(0, 1 - t / 0.056) ** 0.68 : 0;
}
function lerp(A, B, z) {
  z = Math.min(1, Math.max(0, z));
  z = z * z * (3 - 2 * z);
  return A.map((a, i) => a + (B[i] - a) * z);
}
const panels = ['lx', 'ly', 'rx', 'ry', 'brow', 'jaw'];
function moveTick(dt) {
  game.aimLock = wantAim() || ['Aim', 'Aimed', 'Single', 'Lower'].includes(game.mode);
  let slide = (v, y, r) => v + Math.sign(y - v) * Math.min(Math.abs(y - v), dt * r);
  advanceGait(live, game, dt);
  live.visor = slide(live.visor, +game.open, 1.18);
  live.life += dt;
  live.blink += dt;

  for (let [key, name] of [['pain', 'Hit']])
    if (live[key] > 0) {
      live[key] += dt / game.model.acts[name].duration;
      if (live[key] >= 1) live[key] = 0;
    }
  live.clench = Math.max(0, live.clench - dt * 4.3);
  live.manual = panels.map((id) => Number($(id).value));
}

export { clipPose, live, poseAt, flare, moveTick, resetGait };

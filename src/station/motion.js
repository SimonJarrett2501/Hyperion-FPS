// Metres, degrees and simulation seconds. The game can supply distance and
// death events without depending on the editor, its clock or its renderer.
import { axis, clamp, local, mul, step, vadd } from '../core/math.js';

export const defaults = Object.freeze({
  body: 0.4,
  antenna: 0.5,
  shroud: 0.2,
  red: 90,
  lid: 110,
  hatch: 140,
  wing: 60,
  emitter: 90,
  wake: 1.8,
  deploy: 1.2,
});
export function target(distance, reconstructing) {
  return reconstructing ? 2 : distance <= 10 ? 1 : 0;
}
export function advance(t, goal, dt, cfg = defaults) {
  const dest = [0, cfg.wake, cfg.wake + cfg.deploy][goal];
  return t + clamp(dest - t, -dt, dt);
}
export function poseAt(t, clock = t, cfg = defaults) {
  const a = clamp(t / cfg.wake, 0, 1);
  const b = clamp((t - cfg.wake) / cfg.deploy, 0, 1);
  // A single reversible track also enforces clearance during an interrupted close.
  const move = step(0, 0.72, a),
    open = step(0.32, 1, a);
  const wing = step(0, 0.74, b),
    emitter = step(0.35, 1, b);
  const pose = {
    Body: { shift: cfg.body * move },
    Antenna: { shift: cfg.antenna * step(0.04, 0.85, a) },
    Shroud: { shift: cfg.shroud * step(0.09, 0.75, a) },
    Lid: { rotation: axis(0, -cfg.lid * open) },
    Hatch: { rotation: axis(0, cfg.hatch * step(0.43, 1, a)) },
  };
  for (const [key, s] of [
    ['L', 1],
    ['R', -1],
  ]) {
    pose['Red' + key] = { rotation: axis(0, cfg.red * step(0.15, 0.91, a)) };
    pose['Wing' + key] = { rotation: axis(1, s * cfg.wing * wing) };
    pose['Emitter' + key] = { rotation: axis(1, s * cfg.emitter * emitter) };
  }
  const light = {
    beacon: a > 0 ? [0.05, 1, 0.14] : (clock * 1000) % 1000 < 50 ? [1, 0.04, 0.012] : [0, 0, 0],
    eye: [0.09, 0.87, 1].map((x) => x * step(0.65, 0.95, a)),
    emitter: [0.14, 0.64, 1].map((x) => x * step(0.79, 1, b)),
  };
  return { pose, light };
}

export function channel(node, frame) {
  const motion = frame.pose[node.name];
  if (!motion) return {};
  if (motion.rotation) return motion;
  return { translation: vadd(node.translation, [0, motion.shift, 0]) };
}

export function matrices(model, frame, base) {
  const world = [];
  function visit(id, parent) {
    const node = model.nodes[id];
    const m = local({ ...node, ...channel(node, frame) });
    world[id] = parent ? mul(parent, m) : m;
    for (const i of node.children || []) visit(i, world[id]);
  }
  for (const i of model.scenes[model.scene].nodes) visit(i, base);
  return world;
}
